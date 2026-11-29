import { ocrAcademicPages } from "./academic-ocr.server";
import { gunzipSync, inflateSync, brotliDecompressSync } from "node:zlib";
import { get as httpsGet } from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { isOfficialAcademicUrl } from "@/lib/core/academic";
const domains = () =>
  (process.env["PPC_OFFICIAL_DOMAINS"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export function publicAcademicAddress(address: string) {
  if (isIP(address) === 6)
    return /^[23][0-9a-f]{3}:/i.test(address) && !/^2001:(?:db8|0:)/i.test(address);
  return (
    isIP(address) === 4 &&
    !/^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|19[28]\.0\.|2[2-5]\d\.)/.test(
      address,
    )
  );
}
export async function fetchAcademicDocument(
  value: string,
  visited = new Set<string>(),
): Promise<{ url: string; bytes: Buffer; contentType: string }> {
  if (visited.size >= 5 || visited.has(value))
    throw new Error("Redirecionamento institucional excessivo ou circular.");
  if (!isOfficialAcademicUrl(value, domains()))
    throw new Error("Use HTTPS de um domínio institucional permitido.");
  visited.add(value);
  const addresses = await lookup(new URL(value).hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAcademicAddress(a.address)))
    throw new Error("Endereço de rede não permitido.");
  const address = addresses.find((a) => a.family === 4) ?? addresses[0]!;
  const result = await new Promise<{ bytes: Buffer; contentType: string; location?: string }>(
    (resolve, reject) => {
      const req = httpsGet(
        value,
        {
          family: address.family,
          lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        },
        (response) => {
          if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
            const location = response.headers.location;
            response.destroy();
            if (!location) {
              reject(new Error("Redirecionamento sem destino."));
              return;
            }
            resolve({ bytes: Buffer.alloc(0), contentType: "", location });
            return;
          }
          if (response.statusCode !== 200) {
            response.destroy();
            reject(new Error(`Fonte institucional indisponível (HTTP ${response.statusCode}).`));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 8_000_000) {
              req.destroy(new Error("Documento excede 8 MB."));
              return;
            }
            chunks.push(chunk);
          });
          response.on("error", reject);
          response.on("end", () => {
            try {
              const data = Buffer.concat(chunks),
                encoding = response.headers["content-encoding"];
              const options = { maxOutputLength: 8_000_000 };
              const bytes =
                encoding === "gzip"
                  ? gunzipSync(data, options)
                  : encoding === "deflate"
                    ? inflateSync(data, options)
                    : encoding === "br"
                      ? brotliDecompressSync(data, options)
                      : data;
              resolve({ bytes, contentType: response.headers["content-type"] ?? "" });
            } catch {
              reject(new Error("Documento comprimido inválido ou excessivo."));
            }
          });
        },
      );
      const timer = setTimeout(
        () => req.destroy(new Error("Tempo limite ao ler a fonte institucional.")),
        25000,
      );
      req.on("close", () => clearTimeout(timer));
      req.on("error", reject);
    },
  );
  if (result.location) {
    const target = new URL(result.location, value).href;
    if (!isOfficialAcademicUrl(target, domains()))
      throw new Error(
        "A fonte exige validação externa ou redireciona a um domínio não autorizado. Abra o site institucional e envie o PDF; a proteção não será contornada.",
      );
    return fetchAcademicDocument(target, visited);
  }
  return { url: value, ...result };
}
export async function academicPdfText(bytes: Uint8Array) {
  if (bytes.length > 8_000_000 || Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-")
    throw new Error("PDF inválido ou maior que 8 MB.");
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  (globalThis as unknown as { pdfjsWorker: typeof worker }).pdfjsWorker = worker;
  const task = pdf.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
  });
  const timer = setTimeout(() => void task.destroy(), 30000);
  try {
    const doc = await task.promise;
    if (doc.numPages > 250) throw new Error("PDF excede 250 páginas.");
    if ((await doc.getJSActions()) || (await doc.getAttachments()))
      throw new Error("PDF com scripts ou anexos não é aceito.");
    const pages: string[] = [];
    let unreadable_pages: number[] = [];
    let chars = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n),
        content = await page.getTextContent();
      const lines = new Map<number, { x: number; text: string }[]>();
      for (const item of content.items)
        if ("str" in item && item.str.trim()) {
          const y = Math.round(item.transform[5] / 3) * 3;
          const line = lines.get(y) ?? [];
          line.push({ x: item.transform[4], text: item.str });
          lines.set(y, line);
        }
      const text = [...lines.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, line]) =>
          line
            .sort((a, b) => a.x - b.x)
            .map((i) => i.text)
            .join("  "),
        )
        .join("\n");
      if (!text.trim()) unreadable_pages.push(n);
      pages.push(text);
      chars += text.length;
      page.cleanup();
      if (chars > 2_000_000) throw new Error("Texto do PPC excede o limite de análise.");
    }
    clearTimeout(timer);
    const ocr_pages: number[] = [];
    let ocr_notice: string | undefined;
    if (unreadable_pages.length) {
      try {
        const recognized = await ocrAcademicPages(bytes, unreadable_pages);
        for (const [page, text] of recognized) {
          pages[page - 1] = text;
          ocr_pages.push(page);
        }
        unreadable_pages = unreadable_pages.filter((page) => !recognized.has(page));
      } catch (error) {
        ocr_notice = error instanceof Error ? error.message : "OCR indisponível.";
      }
    }
    if (unreadable_pages.length === doc.numPages)
      throw new Error(
        ocr_notice ||
          "Nenhum texto reconhecido no PDF. Confira a legibilidade ou envie outro documento.",
      );
    if (pages.reduce((total, page) => total + page.length, 0) > 2_000_000)
      throw new Error("Texto do PPC excede o limite de análise.");
    return {
      unreadable_pages,
      ocr_pages,
      ocr_notice,
      text: pages.join("\n\f\n"),
      pages: pages.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  } finally {
    clearTimeout(timer);
    await task.destroy();
  }
}
export function institutionalLinks(html: string, base: string) {
  const embedded = [
    ...html.matchAll(/<(?:iframe|embed|object)\b[^>]*(?:src|data)\s*=\s*["']([^"']+)["'][^>]*>/gi),
  ]
    .filter((m) => /\.pdf(?:[?#]|$)/i.test(m[1]!))
    .map((m) => `<a href="${m[1]}">Documento PDF institucional</a>`)
    .join("");
  html += embedded;
  return [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(
    (m) => {
      try {
        const parsed = new URL(m[1]!.replace(/&amp;/g, "&"), base);
        // Legacy institutional pages often publish HTTP links. Request only the
        // HTTPS equivalent; DNS, domain and redirect validation remain mandatory.
        if (parsed.protocol === "http:") parsed.protocol = "https:";
        parsed.hash = "";
        const url = parsed.href,
          title = m[2]!
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        return isOfficialAcademicUrl(url, domains()) &&
          /ppc|projetos?[-_ /]+pedag[oó]g|matriz.?curr|curr[ií]culo|grade.?curr|documento pdf institucional/i.test(
            title + " " + parsed.pathname,
          )
          ? [{ url, title }]
          : [];
      } catch {
        return [];
      }
    },
  );
}
