// @vitest-environment node
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { mediaAction, mediaChunk } from "@/lib/ai/video-jobs.server";
import { closeLocalDatabase, localDatabase } from "@/lib/local/database.server";
import { academicPdfText } from "@/lib/ai/academic-document.server";
import { MEDIA_CHUNK_BYTES } from "@/lib/core/video";
const execute = promisify(execFile);
afterEach(() => {
  closeLocalDatabase();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.skipIf(process.env["LOCAL_MEDIA_TEST"] !== "1")(
  "FFmpeg real: envio >8 MB, retomada, segmentação, cache e cancelamento; transcritor controlado",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "studymind-media-test-"));
    vi.stubEnv("LOCAL_DATA_DIR", dir);
    vi.stubEnv("LOCAL_MEDIA_DIR", join(dir, "uploads"));
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/transcribe");
    vi.stubEnv("TRANSCRIPTION_DAILY_MINUTES", "10");
    vi.stubEnv("TRANSCRIPTION_MONTHLY_MINUTES", "60");
    let calls = 0;
    const service = vi.fn(async (_url: unknown, options: { body: FormData }) => {
      calls++;
      const file = options.body.get("file") as File;
      expect(file.size).toBeLessThan(4_000_000);
      return new Response(
        `WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nFala simulada do trecho ${calls}.`,
      );
    });
    vi.stubGlobal("fetch", service);
    const owner = crypto.randomUUID();
    try {
      const path = join(dir, "lesson.wav");
      await execute(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          "aevalsrc=sin(2*PI*(220*t+0.01*t*t)):s=16000:d=300",
          "-ar",
          "16000",
          "-ac",
          "1",
          "-c:a",
          "pcm_s16le",
          path,
        ],
        { timeout: 30000 },
      );
      const bytes = await readFile(path);
      expect(bytes.length).toBeGreaterThan(8 * 1024 * 1024);
      const send = async (cancel = false) => {
        const job = (await mediaAction(
          { action: "video_upload_start", name: "lesson.wav", size: bytes.length },
          owner,
        )) as { id: string };
        await expect(
          mediaAction({ action: "video_upload_status", id: job.id }, crypto.randomUUID()),
        ).rejects.toThrow("conta");
        for (let offset = 0; offset < bytes.length; offset += MEDIA_CHUNK_BYTES) {
          const form = new FormData();
          form.set("id", job.id);
          form.set("offset", String(offset));
          form.set(
            "chunk",
            new Blob([new Uint8Array(bytes.subarray(offset, offset + MEDIA_CHUNK_BYTES))]),
            "part.bin",
          );
          const request = () =>
            new Request("http://localhost/api/assistant", { method: "POST", body: form });
          const reply = await mediaChunk(request(), owner);
          expect(reply.received).toBe(Math.min(bytes.length, offset + MEDIA_CHUNK_BYTES));
          if (offset === 0)
            expect((await mediaChunk(request(), owner)).received).toBe(reply.received);
        }
        await mediaAction({ action: "video_upload_process", id: job.id }, owner);
        if (cancel) {
          await mediaAction({ action: "video_upload_cancel", id: job.id }, owner);
          await vi.waitFor(
            async () => {
              await expect(
                mediaAction({ action: "video_upload_status", id: job.id }, owner),
              ).rejects.toThrow("conta");
            },
            { timeout: 10000 },
          );
          const { stat } = await import("node:fs/promises");
          await expect(stat(join(dir, "uploads", job.id))).rejects.toThrow();
          return null;
        }
        let result:
          { status: string; error?: string | null; transcript?: string | null } | undefined;
        await vi.waitFor(
          async () => {
            result = (await mediaAction(
              { action: "video_upload_status", id: job.id },
              owner,
            )) as typeof result;
            if (result?.status === "failed") throw new Error(result.error ?? "Failed");
            expect(result?.status).toBe("done");
          },
          { timeout: 30000, interval: 100 },
        );
        expect(result!.transcript).toContain("[00:02:00]");
        expect(result!.transcript).toContain("[00:04:00]");
        return result!.transcript;
      };
      const transcript = await send();
      expect(service).toHaveBeenCalledTimes(3);
      expect(await send()).toBe(transcript);
      expect(service).toHaveBeenCalledTimes(3);
      localDatabase().prepare("DELETE FROM transcription_cache WHERE owner=?").run(owner);
      expect(await send(true)).toBeNull();
      expect(service).toHaveBeenCalledTimes(3);
    } finally {
      closeLocalDatabase();
      await rm(dir, { recursive: true, force: true });
    }
  },
  90000,
);

function imagePdf(jpeg: Buffer, width: number, height: number) {
  const content = Buffer.from(`q 800 0 0 500 0 0 cm /Im0 Do Q`);
  const objects = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    Buffer.from(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 500] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>",
    ),
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`),
      content,
      Buffer.from("\nendstream"),
    ]),
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      ),
      jpeg,
      Buffer.from("\nendstream"),
    ]),
  ];
  let pdf = Buffer.from("%PDF-1.4\n");
  const offsets = [0];
  for (const [i, obj] of objects.entries()) {
    offsets.push(pdf.length);
    pdf = Buffer.concat([pdf, Buffer.from(`${i + 1} 0 obj\n`), obj, Buffer.from("\nendobj\n")]);
  }
  const xref = pdf.length;
  return Buffer.concat([
    pdf,
    Buffer.from(
      `xref\n0 6\n0000000000 65535 f \n${offsets
        .slice(1)
        .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
        .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`,
    ),
  ]);
}
it.skipIf(process.env["LOCAL_MEDIA_TEST"] !== "1")(
  "OCR real em PDF sem texto: reconhece português, preserva páginas e marca o método",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "studymind-ocr-test-"));
    vi.stubEnv("PPC_OCR_DATA_DIR", resolve("data/ocr-models"));
    try {
      const font = (await execute("fc-match", ["-f", "%{file}", "sans"])).stdout;
      const text = join(dir, "page.txt"),
        jpeg = join(dir, "page.jpg");
      await writeFile(
        text,
        "MATRIZ CURRICULAR\nInstituição: IFSC\nCurso: Técnico em Mecatrônica\nMatemática - 80 horas\nInformática - 40 horas\nConfira a carga horária no documento original.",
      );
      await execute(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          "color=white:s=1600x1000",
          "-vf",
          `drawtext=fontfile=${font}:textfile=${text}:fontsize=45:fontcolor=black:x=80:y=80`,
          "-frames:v",
          "1",
          jpeg,
        ],
        { timeout: 30000 },
      );
      const source = await academicPdfText(imagePdf(await readFile(jpeg), 1600, 1000));
      expect(source.ocr_pages).toEqual([1]);
      expect(source.unreadable_pages).toEqual([]);
      expect(source.text).toMatch(/MATRIZ CURRICULAR/i);
      expect(source.text).toMatch(/Matemática\s*[-—]\s*80 horas/i);
      expect(source.text).toContain("IFSC");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  90000,
);
