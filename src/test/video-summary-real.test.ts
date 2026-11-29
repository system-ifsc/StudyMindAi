// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
import { handleLocalApi } from "@/lib/local/api.server";
import { closeLocalDatabase } from "@/lib/local/database.server";
import { createLocalRepo } from "@/lib/repo/local.server";
import { handleAssistant } from "@/lib/ai/assistant.server";
it.skipIf(process.env["VIDEO_SUMMARY_REAL_TEST"] !== "1")(
  "gera resumo real de transcrição com Bearer válido e provedor configurado",
  async () => {
    await mkdir("test-results/video-fix", { recursive: true });
    const dir = await mkdtemp(resolve("test-results/video-summary-real-"));
    vi.stubEnv("VITE_BACKEND", "local");
    vi.stubEnv("LOCAL_DATA_DIR", dir);
    const call = (body: unknown) =>
      handleLocalApi(
        new Request("http://localhost:8080/api/local", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:8080" },
          body: JSON.stringify(body),
        }),
      );
    try {
      const credentials = { email: "video-summary@example.test", password: "VideoTest-2026!" };
      expect((await call({ op: "auth:signup", ...credentials, name: "Teste de vídeo" })).ok).toBe(
        true,
      );
      const token = mail.send.mock.calls.at(-1)![2];
      expect((await call({ op: "auth:confirm-email", token })).ok).toBe(true);
      const login = await call({ op: "auth:login", ...credentials });
      const session = (await login.json()).data.session;
      const repo = createLocalRepo(session.user.id);
      const speech = JSON.parse(
        await readFile("test-results/video-fix/real-transcription.json", "utf8"),
      );
      const material = {
        id: crypto.randomUUID(),
        name: "Fala pública de teste",
        kind: "md" as const,
        content: speech.transcript,
        folder: "Vídeos e aulas",
        source_type: "transcript" as const,
      };
      await repo.insert("materials", material);
      const response = await handleAssistant(
        new Request("http://localhost:8080/api/assistant", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ action: "generate", tool: "summary", material_id: material.id }),
        }),
      );
      const result = await response.json();
      await writeFile(
        "test-results/video-fix/real-summary.json",
        JSON.stringify({ simulated: false, status: response.status, result }, null, 2),
      );
      expect(response.ok, result.error).toBe(true);
      expect(result.output.type).toBe("text");
      expect(result.output.content.length).toBeGreaterThan(40);
    } finally {
      closeLocalDatabase();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  },
  120000,
);
