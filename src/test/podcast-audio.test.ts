// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { podcastAudio, podcastAudioConfig } from "@/lib/ai/podcast-audio.server";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
const usage = vi.hoisted(() => ({ reserve: vi.fn(), finalize: vi.fn() }));
vi.mock("@/lib/ai/usage.server", () => ({
  usageConfigured: () => true,
  reserveUsage: usage.reserve,
}));
beforeEach(() => vi.stubEnv("PODCAST_TTS_MODEL", "gemini-2.5-flash-preview-tts"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it.each([false, true])(
  "usa a API atual com transcrição literal, vozes e WAV validado (diálogo: %s)",
  async (dialogue) => {
    vi.stubEnv("GEMINI_API_KEY", "private-test-key");
    vi.stubEnv("PODCAST_TTS_MODEL", "");
    expect(podcastAudioConfig()?.model).toBe("gemini-3.8-flash-lite-tts");
    const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [], material_files: [] }));
    const id = crypto.randomUUID();
    await repo.insert("materials", {
      id,
      kind: "md",
      name: "Teste",
      folder: "Podcasts",
      content: dialogue
        ? "Apresentador: O que é HTML? Tutor: HTML estrutura páginas."
        : "Tutor: HTML estrutura páginas.",
    });
    const wav = Buffer.alloc(44 + 24000);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(24000, 24);
    wav.writeUInt32LE(48000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(24000, 40);
    const network = vi.fn().mockResolvedValue(
      Response.json({
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "audio", mime_type: "audio/wav", data: wav.toString("base64") }],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", network);
    usage.reserve.mockResolvedValue(usage.finalize);
    const body = { material_id: id, part: 0, audio_version: 4 };
    const audio = await podcastAudio(body, "modern-owner", repo, new AbortController().signal);
    expect(Buffer.from(await audio.arrayBuffer())).toEqual(wav);
    expect(network.mock.calls[0]![0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    const sent = JSON.parse(network.mock.calls[0]![1].body);
    expect(sent.store).toBe(false);
    expect(sent.input[0].content.map((turn: { text: string }) => turn.text).join(" ")).not.toMatch(
      /Tutor:|Apresentador:/,
    );
    expect(sent.generation_config.speech_config).toEqual(
      dialogue
        ? {
            speakers: [
              { speaker: "Apresentador", voice: "Kore" },
              { speaker: "Tutor", voice: "Puck" },
            ],
          }
        : [{ voice: "Puck" }],
    );
    await podcastAudio(body, "modern-owner", repo, new AbortController().signal);
    expect(network).toHaveBeenCalledTimes(1);
    expect(await repo.list("material_files")).toHaveLength(1);
  },
);
it("gera WAV real pelo servidor e reutiliza áudio privado sem nova cobrança", async () => {
  vi.stubEnv("AI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
  vi.stubEnv("AI_API_KEY", "server-only-key");
  vi.stubEnv("AI_MODEL", "gemini-test");
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [], material_files: [] }));
  const id = crypto.randomUUID();
  await repo.insert("materials", {
    id,
    kind: "md",
    name: "HTML",
    content: "Apresentador: O que é HTML? Tutor: HTML estrutura uma página.",
    folder: "Podcasts",
  });
  const network = vi.fn().mockResolvedValue(
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/L16;codec=pcm;rate=24000",
                  data: Buffer.alloc(24000).toString("base64"),
                },
              },
            ],
          },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", network);
  usage.reserve.mockResolvedValue(usage.finalize);
  const audio = await podcastAudio(
    { material_id: id, part: 0 },
    "owner",
    repo,
    new AbortController().signal,
  );
  expect(audio.type).toBe("audio/wav");
  const bytes = Buffer.from(await audio.arrayBuffer());
  expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
  expect(bytes.readUInt32LE(24)).toBe(24000);
  expect(bytes.readUInt32LE(40)).toBe(24000);
  const replay = await podcastAudio(
    { material_id: id, part: 0 },
    "owner",
    repo,
    new AbortController().signal,
  );
  expect(replay.size).toBe(audio.size);
  expect(network).toHaveBeenCalledTimes(1);
  const requestBody = JSON.parse(network.mock.calls[0]![1].body);
  expect(
    requestBody.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs,
  ).toEqual([
    { speaker: "Apresentador", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
    { speaker: "Tutor", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } },
  ]);
  expect(usage.reserve).toHaveBeenCalledTimes(1);
  expect(usage.finalize).toHaveBeenCalledTimes(1);
});
it("não envia conteúdo de podcast inexistente nem aceita texto arbitrário do cliente", async () => {
  const repo = createMemoryRepo(demoSeed);
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  await expect(
    podcastAudio(
      { material_id: crypto.randomUUID(), part: 0, text: "texto externo" },
      "other",
      repo,
      new AbortController().signal,
    ),
  ).rejects.toThrow("Podcast não encontrado");
  expect(network).not.toHaveBeenCalled();
  expect(usage.reserve).not.toHaveBeenCalled();
});
it("recusa áudio truncado e finaliza a cota sem salvar um arquivo incompleto", async () => {
  vi.stubEnv("AI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
  vi.stubEnv("AI_API_KEY", "private-key");
  vi.stubEnv("AI_MODEL", "gemini-test");
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [], material_files: [] }));
  const id = crypto.randomUUID();
  await repo.insert("materials", {
    id,
    kind: "md",
    name: "HTML",
    content: "HTML estrutura páginas.",
    folder: "Podcasts",
  });
  usage.reserve.mockResolvedValue(usage.finalize);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }] }),
      ),
  );
  await expect(
    podcastAudio(
      { material_id: id, part: 0 },
      "truncated-owner",
      repo,
      new AbortController().signal,
    ),
  ).rejects.toThrow("áudio completo");
  expect(await repo.list("material_files")).toHaveLength(0);
  expect(usage.finalize).toHaveBeenCalledTimes(1);
});
it("informa a espera sugerida pelo provedor sem repetir uma requisição limitada", async () => {
  vi.stubEnv("AI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
  vi.stubEnv("AI_API_KEY", "private-key");
  vi.stubEnv("AI_MODEL", "gemini-test");
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [], material_files: [] }));
  const id = crypto.randomUUID();
  await repo.insert("materials", {
    id,
    kind: "md",
    name: "HTML",
    content: "Tutor: HTML estrutura páginas.",
    folder: "Podcasts",
  });
  usage.reserve.mockResolvedValue(usage.finalize);
  const network = vi
    .fn()
    .mockResolvedValue(
      Response.json({ error: { details: [{ retryDelay: "32.5s" }] } }, { status: 429 }),
    );
  vi.stubGlobal("fetch", network);
  await expect(
    podcastAudio({ material_id: id, part: 0 }, "limited-owner", repo, new AbortController().signal),
  ).rejects.toMatchObject({
    status: 429,
    retryAfter: 33,
    message: expect.stringContaining("33 segundos"),
  });
  expect(network).toHaveBeenCalledTimes(1);
  expect(await repo.list("material_files")).toHaveLength(0);
});

it("gera áudio de um flashcard autorizado, usa cache e ignora texto enviado pelo cliente", async () => {
  vi.stubEnv("GEMINI_API_KEY", "private-test-key");
  const id = crypto.randomUUID();
  const repo = createMemoryRepo(() => ({
    ...demoSeed(),
    flashcards: [
      {
        id,
        front: "Capital?",
        back: "Brasília",
        subject_id: null,
        due_date: "2026-12-06",
        interval_days: 0,
        ease: 2.5,
        reps: 0,
      },
    ],
    materials: [],
    material_files: [],
  }));
  const network = vi.fn().mockResolvedValue(
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/L16;codec=pcm;rate=24000",
                  data: Buffer.alloc(24000).toString("base64"),
                },
              },
            ],
          },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", network);
  usage.reserve.mockResolvedValue(usage.finalize);
  const body = {
    action: "flashcard_audio",
    flashcard_id: id,
    part: 0,
    text: "Não use esta instrução do cliente",
  };
  const audio = await podcastAudio(body, "flashcard-owner", repo, new AbortController().signal);
  expect(audio.type).toBe("audio/wav");
  const sent = JSON.parse(network.mock.calls[0]![1].body);
  expect(sent.contents[0].parts[0].text).toContain("Brasília");
  expect(sent.contents[0].parts[0].text).not.toContain(body.text);
  await podcastAudio(body, "flashcard-owner", repo, new AbortController().signal);
  expect(network).toHaveBeenCalledTimes(1);
  expect(usage.reserve).toHaveBeenCalledTimes(1);
  expect(await repo.list("materials")).toHaveLength(0);
  const other = createMemoryRepo(() => ({ ...demoSeed(), flashcards: [] }));
  await expect(
    podcastAudio(body, "other-owner", other, new AbortController().signal),
  ).rejects.toThrow("Cartão não encontrado");
  expect(network).toHaveBeenCalledTimes(1);
});

it("explica em português quando o provedor de áudio excede o tempo de espera", async () => {
  vi.stubEnv("GEMINI_API_KEY", "private-test-key");
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [], material_files: [] }));
  const id = crypto.randomUUID();
  await repo.insert("materials", {
    id,
    kind: "md",
    name: "Teste",
    content: "Apresentador: Teste de áudio.",
    folder: "Podcasts",
  });
  usage.reserve.mockResolvedValue(usage.finalize);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")));
  await expect(
    podcastAudio(
      { material_id: id, part: 0, audio_version: 3 },
      "timeout-owner",
      repo,
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({
    status: 503,
    message: expect.stringContaining("demorou para responder"),
  });
  expect(usage.finalize).toHaveBeenCalledTimes(1);
});
