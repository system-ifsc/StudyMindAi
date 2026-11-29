import { get } from "node:https";
import { lookup } from "node:dns/promises";
import { publicAcademicAddress } from "./academic-document.server";
import { videoSourceUrl, MAX_MEDIA_BYTES, parseTranscript, transcriptText } from "@/lib/core/video";
import { transcribeMedia } from "./video.server";
import { z } from "zod";

const linkSchema = z.object({ action: z.literal("video_link"), url: z.string().max(2000) });

/** Direct files only, on explicitly allowed hosts. DNS is pinned to a checked
 * public address; redirects, cookies and platform scraping are not supported. */
export async function readVideoLink(raw: unknown, userId: string, signal: AbortSignal) {
  const body = linkSchema.parse(raw);
  const value = videoSourceUrl(body.url);
  if (!value) throw new Error("Adicione um link.");
  const url = new URL(value);
  const hosts = (process.env["VIDEO_SOURCE_HOSTS"] || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!hosts.includes(url.hostname.toLowerCase()) || (url.port && url.port !== "443"))
    throw new Error(
      "Este link não possui acesso direto autorizado configurado. Importe SRT/VTT, envie sua mídia ou cole a transcrição. Não acessamos páginas protegidas de plataformas.",
    );
  const extension = url.pathname
    .match(/\.(vtt|srt|txt|mp3|mp4|m4a|wav|webm|ogg)$/i)?.[1]
    ?.toLowerCase();
  if (!extension)
    throw new Error("Use um link direto para legenda, transcrição, vídeo ou áudio autorizado.");
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAcademicAddress(a.address)))
    throw new Error("Endereço de rede não permitido.");
  const address = addresses.find((a) => a.family === 4) ?? addresses[0]!;
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const req = get(
      url,
      {
        signal,
        family: address.family,
        lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.destroy();
          reject(
            new Error(
              "Fonte indisponível ou exige redirecionamento/autenticação. Importe o arquivo autorizado.",
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_MEDIA_BYTES) req.destroy(new Error("O arquivo ultrapassa 8 MB."));
          else chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    const timer = setTimeout(
      () => req.destroy(new Error("Tempo limite ao carregar o arquivo.")),
      20000,
    );
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
  });
  if (["vtt", "srt", "txt"].includes(extension))
    return { transcript: transcriptText(parseTranscript(bytes.toString("utf8"))) };
  return transcribeMedia(
    { action: "video_transcribe", name: `aula.${extension}`, base64: bytes.toString("base64") },
    userId,
    signal,
  );
}
