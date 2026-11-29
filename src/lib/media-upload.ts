import { auth } from "@/lib/auth/client";
import { MAX_LESSON_BYTES, mediaChunkRange } from "@/lib/core/video";

type Job = {
  id: string;
  received: number;
  total: number;
  status: string;
  stage: string;
  error?: string;
  transcript?: string;
  material_id?: string;
  uploadUrl?: string;
  chunkSize?: number;
};
/** Sequential, resumable chunks keep browser memory independent of the lesson size. */
export async function uploadLesson(
  file: File,
  signal: AbortSignal,
  progress: (stage: string) => void,
) {
  if (!file.size || file.size > MAX_LESSON_BYTES) throw new Error("A aula deve ter até 256 MB.");
  const session = (await auth.getSession()).data.session;
  if (!session) throw new Error("Entre na sua conta para transcrever.");
  const headers = { Authorization: `Bearer ${session.access_token}` };
  let refreshedAt = Date.now();
  const refresh = async () => {
    if (Date.now() - refreshedAt < 10 * 60_000) return;
    const next = (await auth.getSession()).data.session;
    if (!next) throw new Error("Sessão expirada. Entre novamente para retomar o envio.");
    headers.Authorization = `Bearer ${next.access_token}`;
    refreshedAt = Date.now();
  };
  const call = async (body: unknown) => {
    await refresh();
    const response = await fetch("/api/assistant", {
      method: "POST",
      signal,
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Não foi possível processar a aula.");
    return result as Job;
  };
  const sample = new Uint8Array(
    await new Blob([
      file.slice(0, 65536),
      file.slice(Math.max(0, file.size - 65536)),
    ]).arrayBuffer(),
  );
  const fingerprint = crypto.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", sample)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("")
    : crypto.randomUUID();
  const key = `studymind-upload:${session.user.id}:${file.name}:${file.size}:${file.lastModified}:${fingerprint}`;
  let job: Job | undefined;
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(key);
  } catch {
    /* blocked browser storage */
  }
  if (saved)
    try {
      job = await call({ action: "video_upload_status", id: saved });
    } catch (error) {
      if (signal.aborted) throw error;
    }
  if (!job) job = await call({ action: "video_upload_start", name: file.name, size: file.size });
  let id = job.id;
  const remember = (next: Job) => {
    id = next.id;
    try {
      sessionStorage.setItem(key, id);
    } catch {
      /* blocked browser storage */
    }
    return next;
  };
  remember(job);
  const cancel = () => {
    void fetch("/api/assistant", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "video_upload_cancel", id }),
      keepalive: true,
    }).catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (job.received < file.size) {
      signal.throwIfAborted();
      progress(`Enviando aula: ${Math.floor((job.received / file.size) * 100)}%`);
      if (job.uploadUrl) {
        const url = new URL(job.uploadUrl);
        if (
          url.origin !== "https://generativelanguage.googleapis.com" ||
          !url.pathname.startsWith("/upload/")
        )
          throw new Error("Endereço de envio inválido.");
        const start = job.received;
        const chunkSize = job.chunkSize;
        if (
          !chunkSize ||
          !Number.isSafeInteger(chunkSize) ||
          chunkSize < 1 ||
          chunkSize > MAX_LESSON_BYTES
        )
          throw new Error("Tamanho de envio inválido.");
        const end = Math.min(start + chunkSize, file.size);
        // This scoped upload URL accepts only this file; no AI key or app bearer is sent.
        const response = await fetch(url.href, {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Goog-Upload-Offset": String(start),
            "X-Goog-Upload-Command": end === file.size ? "upload, finalize" : "upload",
          },
          body: file.slice(start, end),
        });
        if (!response.ok)
          throw new Error("Envio interrompido. Selecione o mesmo arquivo para retomar.");
        await response.body?.cancel();
        if (end === file.size) progress("Arquivo enviado. Processando sua aula automaticamente…");
        const next = await call({ action: "video_upload_status", id });
        if (next.received <= start)
          throw new Error("O envio não avançou. Selecione o arquivo para retomar.");
        job = remember(next);
        continue;
      }
      const { start, end } = mediaChunkRange(job.received, file.size);
      const form = new FormData();
      form.set("id", id);
      form.set("offset", String(start));
      form.set("chunk", file.slice(start, end), "chunk.bin");
      await refresh();
      const response = await fetch(
        id.startsWith("gvideo.") ? "/api/assistant?media=gemini" : "/api/assistant",
        {
          method: "POST",
          signal,
          headers,
          body: form,
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Envio interrompido. Selecione o mesmo arquivo para retomar.",
        );
      if (result.received <= job.received)
        throw new Error("O envio não avançou. Selecione o arquivo para retomar.");
      job = remember(result as Job);
    }
    progress("Arquivo enviado. Processando sua aula automaticamente…");
    job = remember(await call({ action: "video_upload_process", id }));
    while (job.status !== "done") {
      if (job.status === "failed") throw new Error(job.error || "Transcrição interrompida.");
      progress(job.stage || "Preparando transcrição…");
      await new Promise<void>((resolve, reject) => {
        const done = () => {
          signal.removeEventListener("abort", abort);
          resolve();
        };
        const timer = setTimeout(done, 1500);
        const abort = () => {
          clearTimeout(timer);
          reject(new DOMException("Cancelado", "AbortError"));
        };
        signal.addEventListener("abort", abort, { once: true });
      });
      job = remember(await call({ action: "video_upload_status", id }));
    }
    if (!job.transcript) throw new Error("O transcritor não retornou falas.");
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* no browser persistence */
    }
    return { transcript: job.transcript, materialId: job.material_id };
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
