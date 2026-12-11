import { z } from "zod";

export const deckSchema = z.object({
  version: z.literal(1),
  title: z.string().trim().min(1).max(160),
  theme: z.enum(["midnight", "paper", "forest"]),
  slides: z
    .array(
      z.object({
        title: z.string().max(160),
        body: z.string().max(6000),
        notes: z.string().max(6000),
      }),
    )
    .min(1)
    .max(50),
});
export type SlideDeck = z.infer<typeof deckSchema>;
export const SLIDE_FOLDER = "Apresentações";
export function newSlideDeck(): SlideDeck {
  return {
    version: 1,
    title: "Minha apresentação",
    theme: "midnight",
    slides: [
      {
        title: "Uma ideia para compartilhar",
        body: "Adicione os pontos principais do seu estudo.\nUma ideia por linha ajuda a organizar a apresentação.",
        notes: "",
      },
    ],
  };
}
export function readSlideDeck(content: string): SlideDeck | null {
  try {
    return deckSchema.parse(JSON.parse(content));
  } catch {
    return null;
  }
}
export function changeSlide(
  deck: SlideDeck,
  index: number,
  action: "duplicate" | "remove" | "up" | "down",
): SlideDeck {
  if (index < 0 || index >= deck.slides.length) return deck;
  const slides = [...deck.slides];
  if (action === "remove" && slides.length > 1) slides.splice(index, 1);
  if (action === "duplicate" && slides.length < 50)
    slides.splice(index + 1, 0, { ...slides[index]! });
  const target = action === "up" ? index - 1 : action === "down" ? index + 1 : -1;
  if (target >= 0 && target < slides.length)
    [slides[index], slides[target]] = [slides[target]!, slides[index]!];
  return { ...deck, slides };
}
