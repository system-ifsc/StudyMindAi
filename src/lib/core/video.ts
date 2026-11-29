export const MAX_TRANSCRIPT_CHARS = 200000;
export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
export const MAX_LESSON_BYTES = 256 * 1024 * 1024;
export const MEDIA_CHUNK_BYTES = 2 * 1024 * 1024;
export const MEDIA_SEGMENT_SECONDS = 120;
export const MAX_LESSON_SECONDS = 3 * 60 * 60;
export type TranscriptSegment = { start: number; end: number | null; text: string };

export function timestamp(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  return `${Math.floor(n / 3600)
    .toString()
    .padStart(2, "0")}:${Math.floor((n / 60) % 60)
    .toString()
    .padStart(2, "0")}:${(n % 60).toString().padStart(2, "0")}`;
}

function seconds(value: string): number {
  const parts = value.replace(",", ".").split(":").map(Number);
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((n) => !Number.isFinite(n) || n < 0) ||
    parts.at(-1)! >= 60 ||
    (parts.length === 3 && parts[1]! >= 60)
  )
    throw new Error("Marcação de tempo inválida na legenda.");
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}

/** SRT/VTT: só preserva tempos existentes; texto sem legendas não recebe tempos inventados. */
export function parseTranscript(raw: string): TranscriptSegment[] {
  if (!raw.trim()) throw new Error("Adicione uma transcrição ou legenda.");
  if (raw.length > MAX_TRANSCRIPT_CHARS)
    throw new Error("A transcrição ultrapassa 200 mil caracteres. Divida o conteúdo.");
  const normalized = raw.replace(/\r/g, "").trim();
  if (!normalized.includes("-->")) return [{ start: 0, end: null, text: normalized }];
  const segments: TranscriptSegment[] = [];
  for (const block of normalized.split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const index = lines.findIndex((line) => line.includes("-->"));
    if (index < 0) continue;
    const match = lines[index]!.match(/^(\S+)\s+-->\s+(\S+)/);
    if (!match) throw new Error("Formato de legenda inválido.");
    const start = seconds(match[1]!);
    const end = seconds(match[2]!);
    if (end <= start || (segments.length && start < segments.at(-1)!.start))
      throw new Error("A legenda contém tempos fora de ordem.");
    const text = lines
      .slice(index + 1)
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .trim();
    if (text) segments.push({ start, end, text });
  }
  if (!segments.length) throw new Error("Nenhuma fala foi encontrada na legenda.");
  return segments;
}

export function transcriptText(segments: TranscriptSegment[]) {
  return segments
    .map((s) => (s.end === null ? s.text : `[${timestamp(s.start)}] ${s.text}`))
    .join("\n");
}

/** Somente referências explícitas e válidas podem aparecer no resumo. */
export function validateSummaryTimestamps(summary: string, transcript: string) {
  const pattern = /\[\d{2,}:\d{2}:\d{2}\]/g;
  const known = new Set(transcript.match(pattern) ?? []);
  if ((summary.match(pattern) ?? []).some((time) => !known.has(time)))
    throw new Error("A IA retornou marcações de tempo ausentes da transcrição. Tente novamente.");
}

export function videoSourceUrl(raw: string) {
  if (!raw.trim()) return null;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Use um link HTTPS público, sem credenciais.");
  return url.href;
}

/** Offsets come from actual audio segments, never from an estimate of reading speed. */
export function offsetTranscript(segments: TranscriptSegment[], offset: number, duration: number) {
  if (!Number.isFinite(offset) || offset < 0 || !Number.isFinite(duration) || duration <= 0)
    throw new Error("Duração do trecho inválida.");
  return segments.map((segment) => {
    if (segment.end === null || segment.start < 0 || segment.end > duration + 1)
      throw new Error("O transcritor retornou tempos fora do trecho de áudio.");
    return {
      ...segment,
      start: segment.start + offset,
      end: Math.min(segment.end, duration) + offset,
    };
  });
}
export function mediaChunkRange(offset: number, total: number) {
  if (
    !Number.isSafeInteger(total) ||
    total < 1 ||
    total > MAX_LESSON_BYTES ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= total
  )
    throw new Error("Tamanho ou posição de upload inválido.");
  return { start: offset, end: Math.min(total, offset + MEDIA_CHUNK_BYTES) };
}

/** File extensions accepted by both lesson transports; never trust browser MIME alone. */
export function lessonMime(name: string): string | null {
  const types: Record<string, string> = {
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    avi: "video/x-msvideo",
    mkv: "video/x-matroska",
    mpeg: "video/mpeg",
    mpg: "video/mpeg",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    aac: "audio/aac",
  };
  return types[name.split(".").at(-1)?.toLowerCase() ?? ""] ?? null;
}
