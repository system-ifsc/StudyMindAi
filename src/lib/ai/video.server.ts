import { z } from "zod";
import { MAX_MEDIA_BYTES, parseTranscript, transcriptText } from "@/lib/core/video";
import { reserveUsage } from "./usage.server";

const mediaSchema = z.object({
  action: z.literal("video_transcribe"),
  name: z
    .string()
    .min(1)
    .max(150)
    .regex(/\.(mp3|mp4|m4a|wav|webm|ogg)$/i),
  base64: z
    .string()
    .max(Math.ceil(MAX_MEDIA_BYTES / 3) * 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

/** Only an explicitly configured local transcription service is contacted.
 * No user URL is fetched, and media is never sent to a paid hosted service. */
export function transcriptionConfigured() {
  try {
    const url = new URL(process.env["LOCAL_TRANSCRIPTION_URL"] || "");
    return (
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

export async function transcribeMedia(raw: unknown, userId: string, signal: AbortSignal) {
  if (!transcriptionConfigured())
    throw new Error(
      "Transcrição local não configurada. Importe legendas SRT/VTT ou cole a transcrição autorizada.",
    );
  const body = mediaSchema.parse(raw);
  const bytes = Buffer.from(body.base64, "base64");
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES)
    throw new Error("O arquivo deve ter entre 1 byte e 8 MB. Divida mídias maiores.");
  const finalize = await reserveUsage(userId);
  try {
    const text = await requestTimedTranscript(bytes, body.name, signal);
    return { transcript: transcriptText(parseTranscript(text)), timed: true };
  } finally {
    await finalize();
  }
}

/** Shared provider transport. Callers reserve request/minute budgets before dispatch. */
export async function requestTimedTranscript(bytes: Uint8Array, name: string, signal: AbortSignal) {
  if (!transcriptionConfigured())
    throw new Error("Transcrição local não configurada. Importe SRT/VTT ou cole a transcrição.");
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)]), name);
  form.set("model", process.env["LOCAL_TRANSCRIPTION_MODEL"] || "whisper-1");
  form.set("response_format", "vtt");
  let response: Response;
  try {
    response = await fetch(process.env["LOCAL_TRANSCRIPTION_URL"]!, {
      method: "POST",
      body: form,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(
      "O serviço de transcrição local não respondeu. Tente novamente quando estiver disponível ou importe as legendas SRT/VTT.",
    );
  }
  if (response.status === 422)
    throw new Error(
      "Nenhuma fala foi reconhecida. Confira se a aula tem áudio ou importe as legendas.",
    );
  if (response.status === 429)
    throw new Error("O transcritor está ocupado com outra aula. Aguarde e tente novamente.");
  if (!response.ok)
    throw new Error(
      "O transcritor local não conseguiu processar a mídia. Use legendas ou uma transcrição.",
    );
  const reader = response.body?.getReader();
  if (!reader) throw new Error("O transcritor não retornou conteúdo.");
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > 60000) {
        await reader.cancel();
        throw new Error("Transcrição longa demais. Divida a mídia em trechos menores.");
      }
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  if (!text.includes("-->"))
    throw new Error(
      "O serviço deve retornar legendas VTT/SRT com tempos. Importe uma transcrição manualmente.",
    );
  return text;
}
