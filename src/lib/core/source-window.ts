export type MaterialRange = { start: number; end: number };
export type StudySource =
  | { material_id: string; material_range?: MaterialRange }
  | { material: { name: string; content: string } };
export const SOURCE_WINDOW_CHARS = 50000;
export function restoredSourceRange(value: unknown): MaterialRange | null {
  if (!value || typeof value !== "object" || !("start" in value) || !("end" in value)) return null;
  const { start, end } = value;
  return typeof start === "number" &&
    typeof end === "number" &&
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    end > start &&
    end - start <= 60000
    ? { start, end }
    : null;
}
/** Explicit windows: a partial document must never be presented as a complete analysis. */
export function sourceWindows(content: string) {
  const result: { start: number; end: number; label: string }[] = [];
  for (let start = 0; start < content.length; start += SOURCE_WINDOW_CHARS) {
    const end = Math.min(content.length, start + SOURCE_WINDOW_CHARS);
    const times = content.slice(start, end).match(/\[\d{2,}:\d{2}:\d{2}\]/g);
    result.push({
      start,
      end,
      label: `Parte ${result.length + 1}${times?.length ? ` · ${times[0]}–${times.at(-1)}` : ` · caracteres ${start + 1}–${end}`}`,
    });
  }
  return result;
}
export function sourceWindow(content: string, range: MaterialRange) {
  if (
    !Number.isSafeInteger(range.start) ||
    !Number.isSafeInteger(range.end) ||
    range.start < 0 ||
    range.end > content.length ||
    range.end <= range.start ||
    range.end - range.start > 60000
  )
    throw new Error("Trecho de material inválido. Escolha uma parte de até 60 mil caracteres.");
  return content.slice(range.start, range.end);
}
