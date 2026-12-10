import { createHash } from "node:crypto";
import { z } from "zod";
import { aiProviderConfig } from "./config.server";
import { assistantRate } from "./assistant-http.server";
import { reserveUsage, usageConfigured } from "./usage.server";
import { podcastSpeechPart, podcastAudioSegments, mergePodcastWav } from "@/lib/core/podcast";
import type { Material } from "@/lib/core/types";
import type { Repo } from "@/lib/repo/types";

export function podcastAudioConfig() {
  const ai = aiProviderConfig();
  const key =
    process.env["GEMINI_API_KEY"]?.trim() ||
    (ai && new URL(ai.baseURL).origin === "https://generativelanguage.googleapis.com"
      ? ai.apiKey
      : "");
  const model = process.env["PODCAST_TTS_MODEL"]?.trim() || "gemini-3.8-flash-lite-tts";
  return key && /^[a-zA-Z0-9_.-]+$/.test(model) && usageConfigured() ? { key, model } : null;
}
export class PodcastAudioError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
const pending = new Map<string, Promise<Blob>>();
const flashcardCache = new Map<string, Blob>();
export async function podcastAudio(raw: unknown, owner: string, repo: Repo, _signal: AbortSignal) {
  const isFlashcard =
    !!raw && typeof raw === "object" && "action" in raw && raw.action === "flashcard_audio";
  const isMaterial =
    !!raw && typeof raw === "object" && "action" in raw && raw.action === "material_audio";
  // Open tabs from the previous version keep their original part boundaries.
  const version =
    raw && typeof raw === "object" && "audio_version" in raw ? raw.audio_version : undefined;
  const maxCharacters = version === 4 ? 120 : version === 3 ? 380 : 660;
  let material: Material | undefined;
  let sourceId: string;
  let content: string;
  let part: { text: string; dialogue: boolean; voice?: "Kore" | "Puck" } | undefined;
  if (isFlashcard) {
    const body = z
      .object({ flashcard_id: z.string().uuid(), part: z.number().int().min(0).max(200) })
      .parse(raw);
    const card = await repo.get("flashcards", body.flashcard_id);
    if (!card) throw new Error("Cartão não encontrado nesta conta.");
    sourceId = card.id;
    content = card.back;
    const text = podcastAudioSegments(content, maxCharacters)[body.part];
    part = text ? { text, dialogue: false } : undefined;
  } else {
    const body = z
      .object({ material_id: z.string().uuid(), part: z.number().int().min(0).max(1000) })
      .parse(raw);
    material = (await repo.get("materials", body.material_id)) ?? undefined;
    if (!material || (!isMaterial && material.folder !== "Podcasts"))
      throw new Error("Podcast não encontrado nesta conta.");
    sourceId = material.id;
    content = material.content;
    part = podcastSpeechPart(content, body.part, maxCharacters) ?? undefined;
  }
  const text = part?.text;
  if (!text || text.length > 675)
    throw new Error("Trecho de áudio inválido ou longo demais para a narração.");
  const config = podcastAudioConfig();
  if (!config) throw new Error("A geração de áudio não está configurada no servidor.");
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        text,
        model: config.model,
        voices: part?.dialogue ? ["Kore", "Puck"] : [part?.voice ?? "Kore"],
        version: 2,
      }),
    )
    .digest("hex");
  const name = `podcast-${hash}.wav`;
  const cacheKey = `${owner}:${isFlashcard ? "card" : "podcast"}:${sourceId}:${hash}`;
  const cachedCard = isFlashcard ? flashcardCache.get(cacheKey) : undefined;
  if (cachedCard) return cachedCard;
  const files = material
    ? await repo.list("material_files", { field: "material_id", values: [sourceId] })
    : [];
  const cached = files.find((file) => file.material_id === sourceId && file.original_name === name);
  if (cached) return repo.downloadMaterialFile(cached.id);
  const existing = pending.get(cacheKey);
  if (existing) return existing;
  if (!assistantRate(owner, "chat"))
    throw new Error("Muitas solicitações de áudio. Aguarde um minuto.");
  const work = (async () => {
    const episodeKey = createHash("sha256")
      .update(JSON.stringify([sourceId, content, config.model]))
      .digest("hex");
    const finalize = await reserveUsage(
      owner,
      `${isFlashcard ? "flashcard" : "podcast"}-audio:${episodeKey}`,
    );
    try {
      const interactions = /^gemini-3\.8-.*tts$/.test(config.model);
      const turns = isFlashcard
        ? []
        : [
            ...text.matchAll(
              /(?:^|\s)(Apresentador|Tutor):\s*([\s\S]*?)(?=\s(?:Apresentador|Tutor):|$)/gi,
            ),
          ];
      const style = "Português brasileiro, voz clara e natural de podcast educacional.";
      const input = turns.length
        ? turns.map((turn) => ({
            type: "text",
            text: turn[2]!.trim(),
            annotations: [
              {
                type: "speech_metadata",
                style,
                ...(part?.dialogue
                  ? { speaker: turn[1]!.toLowerCase() === "tutor" ? "Tutor" : "Apresentador" }
                  : {}),
              },
            ],
          }))
        : [{ type: "text", text, annotations: [{ type: "speech_metadata", style }] }];
      const response = await fetch(
        interactions
          ? "https://generativelanguage.googleapis.com/v1beta/interactions"
          : `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`,
        {
          method: "POST",
          redirect: "error",
          // A dispatched speech request is still billable after a browser cancellation.
          // Finish and privately cache that one part so the next listener can reuse it.
          signal: AbortSignal.timeout(120000),
          headers: { "Content-Type": "application/json", "x-goog-api-key": config.key },
          body: JSON.stringify(
            interactions
              ? {
                  model: config.model,
                  store: false,
                  input: [{ type: "user_input", content: input }],
                  response_format: { type: "audio" },
                  generation_config: {
                    speech_config: part?.dialogue
                      ? {
                          speakers: [
                            { speaker: "Apresentador", voice: "Kore" },
                            { speaker: "Tutor", voice: "Puck" },
                          ],
                        }
                      : [{ voice: part?.voice ?? "Kore" }],
                  },
                }
              : {
                  contents: [
                    {
                      parts: [
                        {
                          text: `Leia exatamente o texto abaixo em português brasileiro, com clareza e tom de podcast educacional. Não acrescente falas nem leia os nomes dos apresentadores nem esta instrução. ${part?.dialogue ? "Apresentador e Tutor têm vozes distintas e conversam naturalmente." : "Use apenas uma voz."}\n\n${text}`,
                        },
                      ],
                    },
                  ],
                  generationConfig: {
                    responseModalities: ["AUDIO"],
                    speechConfig: part?.dialogue
                      ? {
                          multiSpeakerVoiceConfig: {
                            speakerVoiceConfigs: [
                              {
                                speaker: "Apresentador",
                                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
                              },
                              {
                                speaker: "Tutor",
                                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } },
                              },
                            ],
                          },
                        }
                      : {
                          voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: part?.voice ?? "Kore" },
                          },
                        },
                  },
                },
          ),
        },
      );
      if (!response.ok) {
        if (response.status === 429) {
          const detail = (await response.json().catch(() => ({}))) as {
            error?: { details?: { retryDelay?: string }[] };
          };
          const delay = detail.error?.details?.find((item) =>
            /^\d+(\.\d+)?s$/.test(item.retryDelay || ""),
          )?.retryDelay;
          const seconds = Math.ceil(
            Number(response.headers.get("Retry-After")) || Number(delay?.replace(/s$/, "")) || 0,
          );
          const retry = Math.max(0, Math.min(86400, seconds));
          throw new PodcastAudioError(
            `O provedor de áudio atingiu o limite de solicitações. ${retry ? `Tente novamente em ${retry} segundos.` : "Aguarde a liberação da cota para tentar novamente."}`,
            429,
            retry,
          );
        }
        throw new PodcastAudioError(
          "Não foi possível gerar o áudio agora. Tente ouvir novamente.",
          502,
        );
      }
      const payload = (await response.json()) as {
        status?: string;
        steps?: {
          type?: string;
          content?: { type?: string; data?: string; mime_type?: string }[];
        }[];
        candidates?: {
          finishReason?: string;
          content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
        }[];
      };
      if (interactions) {
        const audio = payload.steps
          ?.filter((step) => step.type === "model_output")
          .flatMap((step) => step.content ?? [])
          .find((item) => item.type === "audio");
        if (payload.status !== "completed" || audio?.mime_type !== "audio/wav" || !audio.data)
          throw new Error("O provedor não retornou áudio completo. Tente ouvir novamente.");
        const bytes = Buffer.from(audio.data, "base64");
        if (bytes.length < 4844 || bytes.length > 3_500_044)
          throw new Error("O áudio retornado é inválido ou excede o limite do trecho.");
        mergePodcastWav([bytes]); // Validate the PCM layout; preserve the original metadata in storage.
        const file = new File([bytes], name, { type: "audio/wav" });
        if (material) await repo.uploadMaterialFile(material.id, file);
        else {
          if (flashcardCache.size >= 64) flashcardCache.delete(flashcardCache.keys().next().value!);
          flashcardCache.set(cacheKey, file);
        }
        return file;
      }
      const candidate = payload.candidates?.[0];
      const audio = candidate?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (
        candidate?.finishReason !== "STOP" ||
        !audio?.data ||
        !/^audio\/L16;codec=pcm;rate=24000$/i.test(audio.mimeType || "")
      )
        throw new Error("O provedor não retornou áudio completo. Tente ouvir novamente.");
      const pcm = Buffer.from(audio.data, "base64");
      if (pcm.length < 4800 || pcm.length > 3_500_000 || pcm.length % 2)
        throw new Error("O áudio retornado é inválido ou excede o limite do trecho.");
      const header = Buffer.alloc(44);
      header.write("RIFF", 0);
      header.writeUInt32LE(pcm.length + 36, 4);
      header.write("WAVEfmt ", 8);
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20);
      header.writeUInt16LE(1, 22);
      header.writeUInt32LE(24000, 24);
      header.writeUInt32LE(48000, 28);
      header.writeUInt16LE(2, 32);
      header.writeUInt16LE(16, 34);
      header.write("data", 36);
      header.writeUInt32LE(pcm.length, 40);
      const file = new File([header, pcm], name, { type: "audio/wav" });
      if (material) await repo.uploadMaterialFile(material.id, file);
      else {
        if (flashcardCache.size >= 64) flashcardCache.delete(flashcardCache.keys().next().value!);
        flashcardCache.set(cacheKey, file);
      }
      return file;
    } catch (cause) {
      if (cause instanceof Error && ["TimeoutError", "AbortError"].includes(cause.name))
        throw new PodcastAudioError(
          "O provedor de áudio demorou para responder. Aguarde alguns segundos e tente ouvir novamente; seu episódio continua salvo.",
          503,
          10,
        );
      throw cause;
    } finally {
      await finalize();
    }
  })();
  pending.set(cacheKey, work);
  try {
    return await work;
  } finally {
    pending.delete(cacheKey);
  }
}
