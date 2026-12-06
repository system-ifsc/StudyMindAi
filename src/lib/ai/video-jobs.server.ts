import { reserveUsage } from "./usage.server";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rm, readFile, readdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { createMediaRepo, expiredMediaJobs } from "@/lib/repo/media.server";
import type { MediaJob } from "@/lib/repo/types";
import {
  MAX_LESSON_BYTES,
  MEDIA_CHUNK_BYTES,
  MEDIA_SEGMENT_SECONDS,
  MAX_LESSON_SECONDS,
  MAX_TRANSCRIPT_CHARS,
  parseTranscript,
  offsetTranscript,
  transcriptText,
  lessonMime,
} from "@/lib/core/video";
import { requestTimedTranscript, transcriptionConfigured } from "./video.server";

const execute = promisify(execFile);
const writing = new Set<string>();
const running = new Map<string, AbortController>();
const idSchema = z.string().uuid();
const nameSchema = z
  .string()
  .min(1)
  .max(150)
  .refine((name) => lessonMime(name) !== null, "Selecione um vídeo ou áudio compatível.");
const formats = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,mp3,ogg,flac,avi,aac,mpeg,mpegvideo";
const root = () =>
  resolve(process.env["LOCAL_MEDIA_DIR"] || join(process.env["LOCAL_DATA_DIR"] || "data", "media"));
let cleanupTimer: ReturnType<typeof setInterval> | undefined;
function folder(id: string) {
  return join(root(), idSchema.parse(id));
}
function publicJob(job: MediaJob) {
  return {
    id: job.id,
    name: job.name,
    total: job.total,
    received: job.received,
    status: job.status,
    stage: job.stage,
    error: job.error,
    transcript: job.result,
    completedParts: job.completed_parts,
    duration: job.duration,
  };
}
function configured() {
  if (!transcriptionConfigured())
    throw new Error("O processamento automático de vídeos não está configurado no servidor.");
}
async function hashFile(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
function cacheKey(digest: string) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "audio-v1",
        digest,
        process.env["LOCAL_TRANSCRIPTION_URL"],
        process.env["LOCAL_TRANSCRIPTION_MODEL"] || "whisper-1",
      ]),
    )
    .digest("hex");
}
async function cleanup(owner: string) {
  const repo = createMediaRepo(owner);
  repo.expired();
  for (const { id, owner: expiredOwner } of expiredMediaJobs()) {
    await rm(folder(id), { recursive: true, force: true });
    createMediaRepo(expiredOwner).remove(id);
  }
}
function scheduleCleanup(owner: string) {
  if (cleanupTimer) return;
  const directory = root(),
    data = process.env["LOCAL_DATA_DIR"];
  cleanupTimer = setInterval(() => {
    if (root() === directory && process.env["LOCAL_DATA_DIR"] === data)
      void cleanup(owner).catch(() => {});
  }, 5 * 60_000);
  cleanupTimer.unref();
}
async function processJob(owner: string, id: string, controller: AbortController) {
  const repo = createMediaRepo(owner),
    job = repo.get(id),
    directory = folder(id);
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30 * 60_000)]);
  try {
    repo.update(id, { stage: "Conferindo arquivo e cache", error: null });
    const input = join(directory, "source");
    if ((await stat(input)).size !== job.total)
      throw new Error("Envio incompleto. Selecione novamente o arquivo para continuar.");
    const key = cacheKey(await hashFile(input));
    const cached = repo.cached(key);
    if (cached) {
      repo.update(id, { status: "done", result: cached, stage: "Transcrição recuperada do cache" });
      await rm(directory, { recursive: true, force: true });
      return;
    }
    const probe = await execute(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        formats,
        "-show_entries",
        "format=duration",
        "-of",
        "json",
        input,
      ],
      { signal, timeout: 30_000, maxBuffer: 65536 },
    );
    const duration = Number(JSON.parse(probe.stdout).format?.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_LESSON_SECONDS)
      throw new Error("A mídia deve ter duração válida de até 3 horas.");
    repo.update(id, { duration, stage: "Extraindo áudio e dividindo a aula" });
    await execute(
      "ffmpeg",
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        formats,
        "-i",
        input,
        "-map",
        "0:a:0",
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        "-f",
        "segment",
        "-segment_time",
        String(MEDIA_SEGMENT_SECONDS),
        "-reset_timestamps",
        "1",
        "-y",
        join(directory, "segment-%03d.wav"),
      ],
      { signal, timeout: 180_000, maxBuffer: 65536 },
    );
    const parts = (await readdir(directory)).filter((n) => /^segment-\d{3}\.wav$/.test(n)).sort();
    if (!parts.length || parts.length > Math.ceil(MAX_LESSON_SECONDS / MEDIA_SEGMENT_SECONDS) + 1)
      throw new Error("Não foi possível extrair uma trilha de áudio válida.");
    const output: string[] = [];
    let chars = 0;
    for (const [index, name] of parts.entries()) {
      signal.throwIfAborted();
      repo.update(id, {
        stage: `Transcrevendo trecho ${index + 1} de ${parts.length}`,
        completed_parts: index,
      });
      const path = join(directory, name);
      if ((await stat(path)).size > MEDIA_SEGMENT_SECONDS * 32000 + 100_000)
        throw new Error("Trecho de áudio excede o limite seguro.");
      const bytes = await readFile(path),
        partKey = cacheKey(createHash("sha256").update(bytes).digest("hex"));
      let raw = repo.cached(partKey);
      const offset = index * MEDIA_SEGMENT_SECONDS,
        partDuration = Math.min(MEDIA_SEGMENT_SECONDS, duration - offset);
      if (partDuration <= 0) break;
      if (!raw) {
        repo.reserveSeconds(Math.ceil(partDuration));
        const finalize = await reserveUsage(owner, `video-transcription:${id}`);
        try {
          raw = await requestTimedTranscript(bytes, name, signal);
        } finally {
          await finalize();
        }
        // Validate before caching; unsupported/invented times cannot poison the cache.
        offsetTranscript(parseTranscript(raw), offset, partDuration);
        repo.cache(partKey, raw);
      }
      const text = transcriptText(offsetTranscript(parseTranscript(raw), offset, partDuration));
      chars += text.length + 1;
      if (chars > MAX_TRANSCRIPT_CHARS)
        throw new Error(
          "Transcrição excede 200 mil caracteres. Use uma aula mais curta; trechos já concluídos permanecem em cache.",
        );
      output.push(text);
      await unlink(path);
    }
    const transcript = output.join("\n");
    if (!transcript.trim())
      throw new Error("Nenhuma fala reconhecida. Importe legendas ou uma transcrição revisada.");
    repo.cache(key, transcript);
    repo.update(id, {
      status: "done",
      result: transcript,
      stage: "Transcrição pronta para sua conferência",
      completed_parts: parts.length,
    });
    await rm(directory, { recursive: true, force: true });
  } catch (error) {
    if (controller.signal.reason === "USER_CANCELLED") {
      await rm(directory, { recursive: true, force: true });
      repo.remove(id);
      return;
    }
    // Never expose ffmpeg diagnostics, filesystem paths, URLs or service response bodies.
    const known =
      error instanceof Error &&
      !("code" in error) &&
      error.name !== "AbortError" &&
      error.name !== "TimeoutError";
    const message = known
      ? error.message
      : signal.aborted
        ? "Processamento cancelado ou tempo limite atingido. Você pode tentar novamente."
        : "Não foi possível processar a mídia. Confira FFmpeg, áudio e transcritor local no servidor.";
    try {
      repo.update(id, {
        status: "failed",
        error: message.slice(0, 500),
        stage: "Processamento interrompido",
      });
    } catch {
      /* explicitly discarded */
    }
    // Failures retain the original for retry (24 h); explicit cancellation discards it.
    for (const name of await readdir(directory).catch(() => []))
      if (/^segment-\d{3}\.wav$/.test(name)) await unlink(join(directory, name)).catch(() => {});
    if (controller.signal.aborted && controller.signal.reason === "USER_CANCELLED") {
      try {
        await rm(directory, { recursive: true, force: true });
        repo.remove(id);
      } catch {
        /* Keep the expiring job reserved if the filesystem cannot release its files. */
      }
    }
  } finally {
    running.delete(id);
  }
}

export async function mediaAction(raw: unknown, owner: string) {
  configured();
  await cleanup(owner);
  const body = z
    .object({
      action: z.enum([
        "video_upload_start",
        "video_upload_status",
        "video_upload_process",
        "video_upload_cancel",
      ]),
      id: idSchema.optional(),
      name: nameSchema.optional(),
      size: z.number().int().min(1).max(MAX_LESSON_BYTES).optional(),
    })
    .parse(raw);
  const repo = createMediaRepo(owner);
  if (body.action === "video_upload_start") {
    const name = nameSchema.parse(body.name),
      total = z.number().int().min(1).max(MAX_LESSON_BYTES).parse(body.size);
    const job = repo.create(name, total);
    try {
      await mkdir(folder(job.id), { recursive: true, mode: 0o700 });
    } catch (error) {
      repo.remove(job.id);
      throw error;
    }
    scheduleCleanup(owner);
    return publicJob(job);
  }
  const id = idSchema.parse(body.id),
    job = repo.get(id);
  if (body.action === "video_upload_cancel") {
    const controller = running.get(id);
    if (controller) controller.abort("USER_CANCELLED");
    // Its failure handler removes the original and releases the upload quota after interruption.
    if (controller) {
      repo.update(id, { status: "failed", error: "Processamento cancelado", stage: "Cancelando" });
    } else {
      await rm(folder(id), { recursive: true, force: true });
      repo.remove(id);
    }
    return { cancelled: true };
  }
  if (body.action === "video_upload_status") {
    if (job.status === "writing" && !writing.has(id))
      repo.update(id, { status: "uploading", stage: "Pronto para retomar o envio" });
    if (job.status === "processing" && !running.has(id))
      repo.update(id, {
        status: "failed",
        error: "O servidor reiniciou. Tente processar novamente.",
        stage: "Aguardando nova tentativa",
      });
    if (job.status !== "done" && !running.has(id) && !writing.has(id)) {
      const size = await stat(join(folder(id), "source"))
        .then((s) => s.size)
        .catch(() => 0);
      if (size < job.received) {
        await mkdir(folder(id), { recursive: true, mode: 0o700 });
        repo.update(id, {
          received: 0,
          status: "uploading",
          error: null,
          stage: "Arquivo temporário ausente. Selecione a aula para reenviar.",
        });
      }
    }
    return publicJob(repo.get(id));
  }
  if (job.status === "done") return publicJob(job);
  if (job.received !== job.total) throw new Error("Conclua o envio antes de transcrever.");
  if (running.has(id)) return publicJob(job);
  if (
    running.size >= 2 ||
    [...running.keys()].some((key) => {
      try {
        return repo.get(key).owner === owner;
      } catch {
        return false;
      }
    })
  )
    throw new Error("Há uma transcrição em andamento. Aguarde a conclusão antes de iniciar outra.");
  if (!repo.claim(id, ["uploading", "failed"], "processing"))
    throw new Error("Envio ocupado. Aguarde e tente novamente.");
  const controller = new AbortController();
  running.set(id, controller);
  void processJob(owner, id, controller);
  return publicJob(repo.get(id));
}

/** Multipart chunks are capped before parsing and written to disk without reading the whole video. */
export async function mediaChunk(request: Request, owner: string) {
  configured();
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Envio vazio.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MEDIA_CHUNK_BYTES + 64_000) {
        await reader.cancel();
        throw new Error("Parte maior que 2 MB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = await new Request(request.url, {
    method: "POST",
    headers: { "content-type": request.headers.get("content-type")! },
    body: Buffer.concat(chunks),
  }).formData();
  const id = idSchema.parse(data.get("id")),
    offset = z.coerce.number().int().nonnegative().parse(data.get("offset"));
  const part = data.get("chunk");
  if (!(part instanceof File) || !part.size || part.size > MEDIA_CHUNK_BYTES)
    throw new Error("Parte de upload inválida.");
  const repo = createMediaRepo(owner),
    job = repo.get(id);
  if (offset + part.size > job.total) throw new Error("Parte excede o tamanho informado.");
  if (!repo.claim(id, ["uploading"], "writing"))
    throw new Error("Envio ocupado. Aguarde e tente novamente.");
  writing.add(id);
  const bytes = Buffer.from(await part.arrayBuffer());
  try {
    if (offset > job.received)
      throw new Error("Parte fora de ordem. Retome a posição confirmada pelo servidor.");
    const path = join(folder(id), "source");
    const file = await open(path, job.received === 0 ? "w+" : "r+", 0o600);
    try {
      if (offset < job.received) {
        if (offset + bytes.length > job.received) throw new Error("Parte sobreposta inválida.");
        const previous = Buffer.alloc(bytes.length);
        await file.read(previous, 0, bytes.length, offset);
        if (!previous.equals(bytes))
          throw new Error("A parte reenviada difere do arquivo original.");
      } else {
        await file.truncate(job.received);
        let written = 0;
        while (written < bytes.length) {
          const result = await file.write(bytes, written, bytes.length - written, offset + written);
          if (!result.bytesWritten) throw new Error("Falha ao gravar envio.");
          written += result.bytesWritten;
        }
        repo.update(id, { received: offset + bytes.length });
      }
    } finally {
      await file.close();
    }
  } finally {
    writing.delete(id);
    repo.update(id, { status: "uploading" });
  }
  return publicJob(repo.get(id));
}
