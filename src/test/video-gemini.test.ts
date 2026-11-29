// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  geminiVideoAction,
  geminiVideoChunk,
  geminiVideoSelected,
} from "@/lib/ai/video-gemini.server";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
const usage = vi.hoisted(() => ({ reserve: vi.fn(), finalize: vi.fn() }));
vi.mock("@/lib/ai/usage.server", () => ({
  reserveUsage: usage.reserve,
  usageConfigured: () => true,
}));
const origin = "https://generativelanguage.googleapis.com";
const upload = origin + "/upload/v1beta/files?upload_id=private-session";
let network: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
beforeEach(() => {
  vi.stubEnv("AI_BASE_URL", origin + "/v1beta/openai");
  vi.stubEnv("AI_API_KEY", "test-video-provider-key");
  vi.stubEnv("AI_MODEL", "gemini-test");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_VIDEO_MODEL", "");
  vi.stubEnv("VIDEO_TRANSCRIPTION_PROVIDER", "auto");
  usage.reserve.mockResolvedValue(usage.finalize);
  network = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === origin + "/upload/v1beta/files")
      return new Response("", { headers: { "x-goog-upload-url": upload } });
    if (url === upload) return new Response(JSON.stringify({ file: { name: "files/test-video" } }));
    if (url === origin + "/v1beta/files/test-video")
      return init?.method === "DELETE"
        ? new Response("")
        : Response.json({ state: "ACTIVE", videoMetadata: { videoDuration: "11s" } });
    if (url.includes(":generateContent"))
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: "Esta é a fala reconhecida da aula de teste." }] },
          },
        ],
      });
    throw new Error("Unexpected URL");
  });
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
const repo = () => createMemoryRepo(demoSeed);
async function start(owner = crypto.randomUUID()) {
  const repository = repo();
  const job = (await geminiVideoAction(
    { action: "video_upload_start", name: "Aula.mp4", size: 4 },
    owner,
    repository,
    new AbortController().signal,
  )) as { id: string };
  return { owner, repository, job };
}
function part(id: string, offset = 0, bytes = "data") {
  const form = new FormData();
  form.set("id", id);
  form.set("offset", String(offset));
  form.set("chunk", new Blob([bytes]), "chunk.bin");
  return new Request("http://localhost/api/assistant?media=gemini", { method: "POST", body: form });
}
it("habilita o processamento automático com o Gemini existente, sem Whisper", () => {
  vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "");
  expect(geminiVideoSelected()).toBe(true);
  vi.stubEnv("VIDEO_TRANSCRIPTION_PROVIDER", "local");
  expect(geminiVideoSelected()).toBe(false);
});
it("não usa chave de outro provedor para enviar arquivos ao Google", () => {
  vi.stubEnv("AI_BASE_URL", "https://example.test/v1");
  expect(geminiVideoSelected()).toBe(false);
});
it("envia o vídeo, transcreve, salva no Repo privado e apaga o original sem usar disco", async () => {
  const { owner, repository, job } = await start();
  expect(job.id).toMatch(/^gvideo\./);
  expect(job.id).not.toContain("private-session");
  expect(job.id).not.toContain("test-video-provider-key");
  const uploaded = await geminiVideoChunk(part(job.id), owner);
  expect(uploaded.received).toBe(4);
  expect(uploaded.id).not.toBe(job.id);
  const done = (await geminiVideoAction(
    { action: "video_upload_process", id: uploaded.id },
    owner,
    repository,
    new AbortController().signal,
  )) as { status: string; transcript: string; material_id: string; id: string };
  expect(done.status).toBe("done");
  expect(done.transcript).toContain("fala reconhecida");
  expect(await repository.get("materials", done.material_id)).toMatchObject({
    source_type: "transcript",
    content: done.transcript,
    folder: "Vídeos e aulas",
  });
  expect(
    network.mock.calls.some(
      ([url, init]) => url.endsWith("/files/test-video") && init?.method === "DELETE",
    ),
  ).toBe(true);
  const calls = network.mock.calls.length;
  await geminiVideoAction(
    { action: "video_upload_status", id: done.id },
    owner,
    repository,
    new AbortController().signal,
  );
  expect(network).toHaveBeenCalledTimes(calls);
  expect(usage.reserve).toHaveBeenCalledOnce();
});
it("recusa tokens de outra conta, alterados ou expirados antes da rede", async () => {
  const { owner, job } = await start();
  const calls = network.mock.calls.length;
  await expect(geminiVideoChunk(part(job.id), crypto.randomUUID())).rejects.toThrow(/nesta conta/);
  const at = 40;
  const tampered = job.id.slice(0, at) + (job.id[at] === "a" ? "b" : "a") + job.id.slice(at + 1);
  await expect(geminiVideoChunk(part(tampered), owner)).rejects.toThrow(/expirado/);
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now + 5 * 3600000);
  await expect(geminiVideoChunk(part(job.id), owner)).rejects.toThrow(/expirado/);
  expect(network).toHaveBeenCalledTimes(calls);
});
it("bloqueia endereço de upload não pertencente ao provedor", async () => {
  network.mockResolvedValueOnce(
    new Response("", { headers: { "x-goog-upload-url": "https://evil.example/upload" } }),
  );
  await expect(start()).rejects.toThrow(/endereço/);
  expect(network).toHaveBeenCalledTimes(1);
});
it("recusa offsets inválidos e partes maiores do que o restante", async () => {
  const { owner, job } = await start();
  const calls = network.mock.calls.length;
  await expect(geminiVideoChunk(part(job.id, 1), owner)).rejects.toThrow(/Parte inválida/);
  await expect(geminiVideoChunk(part(job.id, 0, "too-long"), owner)).rejects.toThrow(
    /Parte inválida/,
  );
  expect(network).toHaveBeenCalledTimes(calls);
});
it("aguarda o provedor terminar de ler o vídeo antes de gerar texto", async () => {
  const { owner, job, repository } = await start();
  const uploaded = await geminiVideoChunk(part(job.id), owner);
  network.mockResolvedValueOnce(Response.json({ state: "PROCESSING" }));
  expect(
    await geminiVideoAction(
      { action: "video_upload_process", id: uploaded.id },
      owner,
      repository,
      new AbortController().signal,
    ),
  ).toMatchObject({ status: "processing" });
  expect(usage.reserve).not.toHaveBeenCalled();
});
it.each(["MAX_TOKENS", "SAFETY"])("não salva uma saída incompleta (%s)", async (reason) => {
  const { owner, job, repository } = await start();
  const uploaded = await geminiVideoChunk(part(job.id), owner);
  network.mockImplementation(async (url: string) =>
    url.includes(":generateContent")
      ? Response.json({
          candidates: [{ finishReason: reason, content: { parts: [{ text: "Texto parcial" }] } }],
        })
      : Response.json({ state: "ACTIVE" }),
  );
  await expect(
    geminiVideoAction(
      { action: "video_upload_process", id: uploaded.id },
      owner,
      repository,
      new AbortController().signal,
    ),
  ).rejects.toThrow(/integralmente/);
  expect((await repository.list("materials")).some((m) => m.content === "Texto parcial")).toBe(
    false,
  );
  expect(usage.finalize).toHaveBeenCalledOnce();
});
it("explica cota esgotada sem tentativas repetidas nem ativação de faturamento", async () => {
  network.mockResolvedValueOnce(new Response("", { status: 429 }));
  await expect(start()).rejects.toThrow(/limite do provedor/);
  expect(network).toHaveBeenCalledTimes(1);
});
it("cancela o arquivo sem expor a sessão do provedor", async () => {
  const { owner, job, repository } = await start();
  const uploaded = await geminiVideoChunk(part(job.id), owner);
  expect(
    await geminiVideoAction(
      { action: "video_upload_cancel", id: uploaded.id },
      owner,
      repository,
      new AbortController().signal,
    ),
  ).toEqual({ cancelled: true });
  expect(usage.reserve).not.toHaveBeenCalled();
});

it("repete uma indisponibilidade temporária uma única vez, sem trocar modelo", async () => {
  const { owner, job, repository } = await start();
  const uploaded = await geminiVideoChunk(part(job.id), owner);
  const original = network.getMockImplementation()!;
  let failed = false;
  network.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes(":generateContent") && !failed) {
      failed = true;
      return new Response("", { status: 503 });
    }
    return original(url, init);
  });
  expect(
    await geminiVideoAction(
      { action: "video_upload_process", id: uploaded.id },
      owner,
      repository,
      new AbortController().signal,
    ),
  ).toMatchObject({ status: "done" });
  expect(network.mock.calls.filter(([url]) => url.includes(":generateContent"))).toHaveLength(2);
  expect(usage.reserve).toHaveBeenCalledOnce();
});
it("negocia partes de 8 MB e confirma o arquivo pela sessão do dono", async () => {
  const { owner, repository, job } = await start();
  const initial = job as { id: string; uploadUrl?: string; chunkSize?: number };
  expect(initial.uploadUrl).toBeUndefined();
  expect(initial.chunkSize).toBeUndefined();
  network.mockImplementationOnce(async () =>
    Response.json(
      { file: { name: "files/test-video", sizeBytes: "4" } },
      { headers: { "x-goog-upload-status": "final" } },
    ),
  );
  const done = await geminiVideoAction(
    { action: "video_upload_status", id: job.id },
    owner,
    repository,
    new AbortController().signal,
  );
  expect(done).toMatchObject({ status: "done", received: 4 });
  expect(done).not.toHaveProperty("uploadUrl");
  expect(
    await repository.get("materials", (done as { material_id: string }).material_id),
  ).toBeTruthy();
});
it("agrupa quatro partes privadas de 2 MB antes de enviar 8 MB ao Gemini", async () => {
  const owner = crypto.randomUUID();
  const repository = repo();
  const staged = new Map<number, Uint8Array>();
  repository.videoParts = {
    put: async (_job, offset, bytes) => {
      staged.set(offset, bytes);
    },
    get: async (_job, offset) => staged.get(offset)!,
    remove: async (_job, offsets) => {
      offsets.forEach((offset) => staged.delete(offset));
    },
  };
  let job = await geminiVideoAction(
    { action: "video_upload_start", name: "grande.mp4", size: 9 * 1024 * 1024 },
    owner,
    repository,
    new AbortController().signal,
  );
  expect(job).not.toHaveProperty("uploadUrl");
  for (let offset = 0; offset < 9 * 1024 * 1024; offset += 2 * 1024 * 1024) {
    const form = new FormData();
    form.set("id", (job as { id: string }).id);
    form.set("offset", String(offset));
    form.set(
      "chunk",
      new Blob([new Uint8Array(Math.min(2 * 1024 * 1024, 9 * 1024 * 1024 - offset))]),
      "chunk.bin",
    );
    job = await geminiVideoChunk(
      new Request("http://localhost/api/assistant?media=gemini", { method: "POST", body: form }),
      owner,
      repository,
    );
  }
  const sent = network.mock.calls.filter(
    ([url, init]) => url === upload && init?.body instanceof Uint8Array,
  );
  expect(sent.map(([, init]) => (init!.body as Uint8Array).length)).toEqual([8388608, 1048576]);
  expect(
    sent.map(([, init]) => (init!.headers as Record<string, string>)["X-Goog-Upload-Offset"]),
  ).toEqual(["0", "8388608"]);
  expect(staged.size).toBe(0);
});
