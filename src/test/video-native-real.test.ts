// @vitest-environment node
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { expect, it, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
import { handleLocalApi } from "@/lib/local/api.server";
import { closeLocalDatabase } from "@/lib/local/database.server";
import { createLocalRepo } from "@/lib/repo/local.server";
import { assistantStatus, handleAssistant } from "@/lib/ai/assistant.server";
const execute = promisify(execFile);
it.skipIf(process.env["VIDEO_NATIVE_REAL_TEST"] !== "1")(
  "MP4 real: autenticação, envio em partes, transcrição Gemini e persistência automática sem Whisper",
  async () => {
    const sample = process.env["TRANSCRIPTION_SAMPLE"];
    if (!sample) throw new Error("Informe uma amostra pública de fala em TRANSCRIPTION_SAMPLE.");
    await mkdir("test-results/video-fix", { recursive: true });
    const dir = await mkdtemp(resolve("test-results/video-native-"));
    vi.stubEnv("VITE_BACKEND", "local");
    vi.stubEnv("LOCAL_DATA_DIR", dir);
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "");
    vi.stubEnv("VIDEO_TRANSCRIPTION_PROVIDER", "auto");
    let token = "",
      id = "";
    let server: ChildProcess | undefined;
    let browser: import("playwright").Browser | undefined;
    const call = (body: unknown) =>
      handleLocalApi(
        new Request("http://localhost:8080/api/local", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:8080" },
          body: JSON.stringify(body),
        }),
      );
    const action = async (body: unknown) => {
      const response = await handleAssistant(
        new Request("http://localhost:8080/api/assistant", {
          method: "POST",
          headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
      );
      const value = await response.json();
      expect(response.ok, value.error).toBe(true);
      return value;
    };
    try {
      expect(await assistantStatus().json()).toMatchObject({
        mediaUploads: true,
        transcriptionProvider: "gemini",
      });
      const credentials = { email: "native-video@example.test", password: "VideoNative-2026!" };
      expect((await call({ op: "auth:signup", ...credentials, name: "Teste de vídeo" })).ok).toBe(
        true,
      );
      expect(
        (await call({ op: "auth:confirm-email", token: mail.send.mock.calls.at(-1)![2] })).ok,
      ).toBe(true);
      const session = (await (await call({ op: "auth:login", ...credentials })).json()).data
        .session;
      token = session.access_token;
      const repo = createLocalRepo(session.user.id);
      await repo.updateProfile({
        onboarded: true,
        tutorial_completed: true,
        course: "Informática para Internet",
      });
      const video = join(dir, "lesson.mp4");
      await execute(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          "testsrc2=s=1280x720:r=25",
          "-i",
          resolve(sample),
          "-shortest",
          "-c:v",
          "mpeg4",
          "-q:v",
          "1",
          "-c:a",
          "aac",
          video,
        ],
        { timeout: 30000 },
      );
      const bytes = await readFile(video);
      let job = await action({
        action: "video_upload_start",
        name: "lesson.mp4",
        size: bytes.length,
      });
      id = job.id;
      expect(bytes.length).toBeGreaterThan(8 * 1024 * 1024);
      for (let offset = 0; offset < bytes.length; offset += 2 * 1024 * 1024) {
        const form = new FormData();
        form.set("id", id);
        form.set("offset", String(offset));
        form.set(
          "chunk",
          new Blob([bytes.subarray(offset, offset + 2 * 1024 * 1024)]),
          "chunk.bin",
        );
        const response = await handleAssistant(
          new Request("http://localhost:8080/api/assistant?media=gemini", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: form,
          }),
        );
        job = await response.json();
        expect(response.ok, job.error).toBe(true);
        id = job.id;
      }
      job = await action({ action: "video_upload_process", id });
      id = job.id;
      const deadline = Date.now() + 90000;
      while (job.status !== "done" && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        job = await action({ action: "video_upload_status", id });
        id = job.id;
      }
      expect(job.status).toBe("done");
      expect(job.transcript.length).toBeGreaterThan(40);
      expect(await repo.get("materials", job.material_id)).toMatchObject({
        content: job.transcript,
        source_type: "transcript",
      });
      const summary = await action({
        action: "generate",
        tool: "summary",
        material_id: job.material_id,
        reading_minutes: 1,
      });
      expect(summary.output.type).toBe("text");
      expect(summary.output.content.length).toBeGreaterThan(30);
      await writeFile(
        "test-results/video-fix/native-flow.json",
        JSON.stringify(
          {
            simulated: false,
            transcriptionProvider: "gemini",
            localTranscriber: false,
            transcript: job.transcript,
            summary: summary.output,
            automaticSave: true,
          },
          null,
          2,
        ),
      );
      if (process.env["VIDEO_BROWSER_REAL_TEST"] === "1") {
        const { chromium, expect: browserExpect } = await import("@playwright/test");
        const baseURL = "http://127.0.0.1:8194";
        server = spawn(process.execPath, [".output/server/index.mjs"], {
          env: { ...process.env, PORT: "8194", HOST: "127.0.0.1", APP_ORIGIN: baseURL },
          stdio: "ignore",
        });
        let ready = false;
        for (let i = 0; i < 60; i++) {
          try {
            if ((await fetch(baseURL + "/api/health")).ok) {
              ready = true;
              break;
            }
          } catch {
            /* startup */
          }
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        expect(ready).toBe(true);
        browser = await chromium.launch({
          ...(process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]
            ? { executablePath: process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"] }
            : {}),
          headless: true,
        });
        const page = await browser.newPage({
          viewport: { width: 1365, height: 950 },
          reducedMotion: "reduce",
        });
        page.on("requestfailed", (request) =>
          console.error(
            "browser network",
            new URL(request.url()).origin,
            request.failure()?.errorText,
          ),
        );
        await page.goto(baseURL + "/login");
        await page.getByLabel("E-mail", { exact: true }).fill(credentials.email);
        await page.getByLabel("Senha", { exact: true }).fill(credentials.password);
        await page.getByRole("button", { name: "Entrar", exact: true }).click();
        await browserExpect(page).toHaveURL(/\/app\//, { timeout: 30000 });
        await page.goto(baseURL + "/app/videos");
        await page.getByLabel("Arquivo da aula").setInputFiles(video);
        try {
          await browserExpect(page.getByText("Pronto para estudar.", { exact: false })).toBeVisible(
            { timeout: 180000 },
          );
        } catch (error) {
          console.error(
            "browser upload state",
            await page.getByRole("alert").allTextContents(),
            await page.getByRole("status").allTextContents(),
          );
          await page.screenshot({
            path: "test-results/video-fix/upload-failure.png",
            fullPage: true,
          });
          throw error;
        }
        await browserExpect(
          page.getByRole("button", { name: "Gerar com IA", exact: true }),
        ).toBeEnabled();
        await page.getByRole("button", { name: "Gerar com IA", exact: true }).click();
        await browserExpect(page.getByRole("button", { name: "Salvo", exact: true })).toBeVisible({
          timeout: 180000,
        });
        await page.screenshot({
          path: "test-results/video-fix/upload-only-browser.png",
          fullPage: true,
        });
        await writeFile(
          "test-results/video-fix/browser-flow.json",
          JSON.stringify(
            {
              simulated: false,
              browser: "Chromium",
              manualTranscript: false,
              uploadedFile: true,
              automaticSave: true,
              realSummary: true,
            },
            null,
            2,
          ),
        );
      }
    } finally {
      await browser?.close();
      server?.kill();
      if (id && token)
        await handleAssistant(
          new Request("http://localhost:8080/api/assistant", {
            method: "POST",
            headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ action: "video_upload_cancel", id }),
          }),
        ).catch(() => {});
      closeLocalDatabase();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  },
  420000,
);
