import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const execute = promisify(execFile);
let active = 0;

/** Optional installed tools only: no model download, network or paid OCR is triggered. */
export async function ocrAcademicPages(bytes: Uint8Array, pages: number[]) {
  if (process.env["PPC_OCR_ENABLED"] === "false")
    throw new Error("OCR local desativado no servidor.");
  if (!pages.length) return new Map<number, string>();
  if (pages.length > 20)
    throw new Error("O OCR de PPC aceita até 20 páginas sem texto. Divida o documento.");
  if (active >= 2) throw new Error("OCR local ocupado. Aguarde e envie o PDF novamente.");
  active++;
  let directory: string | undefined;
  const signal = AbortSignal.timeout(120_000);
  try {
    directory = await mkdtemp(join(tmpdir(), "studymind-ocr-"));
    const input = join(directory, "source.pdf");
    await writeFile(input, bytes, { mode: 0o600 });
    const lang = process.env["PPC_OCR_LANG"] || "por+eng";
    if (!/^[a-z]{3}(\+[a-z]{3}){0,2}$/.test(lang))
      throw new Error("Idioma de OCR inválido no servidor.");
    const models = resolve(process.env["PPC_OCR_DATA_DIR"] || "data/ocr-models");
    const localModels = await access(models)
      .then(() => true)
      .catch(() => false);
    const result = new Map<number, string>();
    for (const n of pages) {
      if (!Number.isSafeInteger(n) || n < 1 || n > 250) throw new Error("Página de OCR inválida.");
      const prefix = join(directory, `page-${n}`);
      await execute(
        "pdftoppm",
        [
          "-f",
          String(n),
          "-l",
          String(n),
          "-scale-to",
          "2000",
          "-singlefile",
          "-png",
          input,
          prefix,
        ],
        { timeout: 30_000, signal, maxBuffer: 64_000 },
      );
      const out = await execute(
        "tesseract",
        [
          prefix + ".png",
          "stdout",
          "-l",
          lang,
          ...(localModels ? ["--tessdata-dir", models] : []),
          "--psm",
          "3",
        ],
        { timeout: 30_000, signal, maxBuffer: 250_000 },
      );
      const text = out.stdout.trim();
      if (text.length >= 20) result.set(n, text);
      await rm(prefix + ".png", { force: true });
    }
    return result;
  } catch (error) {
    if (error instanceof Error && !("code" in error) && error.name !== "TimeoutError") throw error;
    throw new Error(
      "OCR local indisponível ou tempo limite atingido. Instale Poppler, Tesseract e os idiomas português/inglês; ou envie um PDF com texto selecionável.",
    );
  } finally {
    active--;
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}
