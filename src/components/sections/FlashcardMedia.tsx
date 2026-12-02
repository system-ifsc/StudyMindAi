import type { Flashcard } from "@/lib/core/types";
/** Links are opt-in, HTTPS-only and validated again when rendering old cloud records. */
function safeMedia(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}
export function FlashcardMedia({
  card,
  audioOnly = false,
}: {
  card: Flashcard;
  audioOnly?: boolean;
}) {
  const image = safeMedia(card.image_url),
    audio = safeMedia(card.audio_url);
  return (
    <div className="w-full space-y-3">
      {!audioOnly && image && (
        <figure>
          <img
            src={image}
            alt={`Ilustração: ${card.front}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="mx-auto max-h-72 max-w-full rounded-xl object-contain"
          />
          <figcaption className="text-center text-xs text-muted-foreground">
            Imagem do cartão
          </figcaption>
        </figure>
      )}
      {audio && (
        <audio
          controls
          preload="none"
          src={audio}
          className="max-w-full"
          aria-label="Áudio do cartão"
        >
          Seu navegador não suporta áudio.
        </audio>
      )}
    </div>
  );
}
