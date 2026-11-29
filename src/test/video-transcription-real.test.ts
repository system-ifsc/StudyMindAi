// @vitest-environment node
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { expect, it, vi } from "vitest";
import { mediaAction, mediaChunk } from "@/lib/ai/video-jobs.server";
import { closeLocalDatabase } from "@/lib/local/database.server";
import { MEDIA_CHUNK_BYTES } from "@/lib/core/video";
const execute = promisify(execFile);
it.skipIf(process.env["TRANSCRIPTION_REAL_TEST"] !== "1")(
  "envia MP4 real, extrai áudio e transcreve com Whisper local, sem resposta simulada",
  async () => {
    const sample = process.env["TRANSCRIPTION_SAMPLE"];
    if (!sample) throw new Error("Informe TRANSCRIPTION_SAMPLE com uma amostra de fala real.");
    await mkdir("test-results/video-fix", { recursive: true });
    const dir = await mkdtemp(resolve("test-results/transcription-real-"));
    vi.stubEnv("LOCAL_DATA_DIR", dir);
    vi.stubEnv("LOCAL_MEDIA_DIR", join(dir, "media"));
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/v1/audio/transcriptions");
    vi.stubEnv("LOCAL_TRANSCRIPTION_MODEL", "base");
    const owner = crypto.randomUUID();
    try {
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
          "color=c=black:s=160x90:r=5",
          "-i",
          resolve(sample),
          "-shortest",
          "-c:v",
          "mpeg4",
          "-c:a",
          "aac",
          video,
        ],
        { timeout: 30000 },
      );
      const bytes = await readFile(video);
      const job = (await mediaAction(
        { action: "video_upload_start", name: "lesson.mp4", size: bytes.length },
        owner,
      )) as { id: string };
      for (let offset = 0; offset < bytes.length; offset += MEDIA_CHUNK_BYTES) {
        const form = new FormData();
        form.set("id", job.id);
        form.set("offset", String(offset));
        form.set(
          "chunk",
          new Blob([bytes.subarray(offset, offset + MEDIA_CHUNK_BYTES)]),
          "chunk.bin",
        );
        await mediaChunk(
          new Request("http://localhost/api/assistant", { method: "POST", body: form }),
          owner,
        );
      }
      await mediaAction({ action: "video_upload_process", id: job.id }, owner);
      let result: { status: string; transcript?: string; error?: string } | undefined;
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        result = (await mediaAction(
          { action: "video_upload_status", id: job.id },
          owner,
        )) as typeof result;
        if (result?.status === "failed") throw new Error(result.error);
        if (result?.status === "done") break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      expect(result?.status).toBe("done");
      expect(result?.transcript).toMatch(/\[\d{2}:\d{2}:\d{2}\]/);
      expect(result?.transcript!.length).toBeGreaterThan(40);
      await writeFile(
        "test-results/video-fix/real-transcription.json",
        JSON.stringify(
          {
            provider: "Whisper local base CPU",
            simulated: false,
            input: "MP4 com fala de amostra pública",
            transcript: result?.transcript,
          },
          null,
          2,
        ),
      );
    } finally {
      closeLocalDatabase();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  },
  180000,
);
