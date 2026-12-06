import { z } from "zod";
import type { Flashcard } from "./types";
import { cardDraftSchema } from "./study-tools";

const mediaUrl = z
  .string()
  .url()
  .max(2000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Use uma URL HTTPS sem credenciais.")
  .nullable()
  .optional();
export const cardOrganizationSchema = z.object({
  image_url: mediaUrl,
  audio_url: mediaUrl,
  collection: z.string().trim().max(80).optional(),
  folder: z.string().trim().max(80).optional(),
  favorite: z.boolean().optional(),
  position: z.number().int().min(0).max(1000000).optional(),
});
export const portableCardSchema = cardDraftSchema.extend(cardOrganizationSchema.shape);
export type PortableCard = z.infer<typeof portableCardSchema>;
export function generatedFlashcardCollection(
  current: string,
  previousDefault: string,
  source: string,
) {
  return current.trim() && current !== previousDefault
    ? current.trim()
    : (source.trim().split(/\r?\n/)[0] || "Novo conjunto").slice(0, 80);
}
export function flashcardMove(
  cards: Flashcard[],
  ids: readonly string[],
  collection: string,
  subject: string | null,
) {
  const name = z
    .string()
    .trim()
    .min(1, "Dê um nome ao conjunto de destino.")
    .max(80)
    .parse(collection);
  const selected = new Set(ids);
  return cards
    .filter((card) => selected.has(card.id))
    .map((card) => ({ id: card.id, patch: { collection: name, subject_id: subject } }));
}
/** Removed or renamed groups fall back to the same all-cards selection shown by the control. */
export function resolveFlashcardSet(cards: Flashcard[], selected: string) {
  return selected &&
    cards.some((card) => JSON.stringify([card.subject_id, card.collection ?? ""]) === selected)
    ? selected
    : "";
}
export function normalizeAnswer(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/(?<=\d)[.,](?=\d)/g, "decimal")
    .replace(/[^\p{L}\p{N}+\-*/=<>^%]+/gu, " ")
    .trim();
}
/** Local comparison is deliberately lexical; semantic grading requires the authenticated AI. */
export function sameAnswer(answer: string, expected: string) {
  return !!normalizeAnswer(answer) && normalizeAnswer(answer) === normalizeAnswer(expected);
}
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
export function practiceQueue(cards: Flashcard[]) {
  return [...cards].sort(
    (a, b) =>
      (a.reviews?.at(-1)?.grade ?? 1.5) - (b.reviews?.at(-1)?.grade ?? 1.5) ||
      a.due_date.localeCompare(b.due_date) ||
      a.id.localeCompare(b.id),
  );
}
export function cardOptions(card: Flashcard, cards: Flashcard[], seed: number) {
  const seen = new Set([normalizeAnswer(card.back)]);
  const alternatives = shuffled(
    cards.filter((c) => c.id !== card.id),
    seed,
  )
    .filter((c) => {
      const key = normalizeAnswer(c.back);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3)
    .map((c) => c.back);
  return shuffled([card.back, ...alternatives], seed);
}
export function flashcardStats(cards: Flashcard[]) {
  const reviews = cards.flatMap((c) => c.reviews ?? []);
  const correct = reviews.filter((r) => r.grade >= 2).length;
  const mastered = cards.filter((c) => (c.reviews?.at(-1)?.grade ?? 0) >= 2).length;
  const days = [...new Set(reviews.map((r) => r.on))].sort();
  return {
    total: cards.length,
    studied: cards.filter((c) => !!c.reviews?.length).length,
    mastery: cards.length ? Math.round((mastered / cards.length) * 100) : 0,
    correct,
    errors: reviews.length - correct,
    evolution: days.slice(-14).map((on) => {
      const day = reviews.filter((r) => r.on === on);
      return {
        on,
        count: day.length,
        accuracy: Math.round((day.filter((r) => r.grade >= 2).length / day.length) * 100),
      };
    }),
  };
}

export function missedFlashcards(cards: Flashcard[]) {
  return practiceQueue(
    cards.filter((card) => {
      const last = card.reviews?.at(-1);
      return last !== undefined && last.grade < 2;
    }),
  );
}

export function flashcardHistory(cards: Flashcard[]) {
  return cards
    .flatMap((card) =>
      (card.reviews ?? []).map((review, index) => ({
        ...review,
        cardId: card.id,
        front: card.front,
        index,
      })),
    )
    .sort(
      (a, b) => b.on.localeCompare(a.on) || b.index - a.index || a.cardId.localeCompare(b.cardId),
    );
}
export function filterFlashcards(
  cards: Flashcard[],
  query: string,
  collection: string,
  favorites: boolean,
  exactCollection = false,
) {
  const term = normalizeAnswer(query);
  return cards
    .filter(
      (c) =>
        ((!exactCollection && !collection) || (c.collection ?? "") === collection) &&
        (!favorites || c.favorite) &&
        normalizeAnswer(`${c.front} ${c.back} ${c.collection ?? ""} ${c.folder ?? ""}`).includes(
          term,
        ),
    )
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id));
}
/** RFC4180 quoted cells, including embedded line breaks. TSV is accepted for pasted exports. */
export function importCards(text: string, format: "json" | "csv" | "txt"): PortableCard[] {
  if (text.length > 1000000) throw new Error("Limite de importação: 1 MB.");
  if (format === "json") return z.array(portableCardSchema).min(1).max(500).parse(JSON.parse(text));
  // Detect TSV only outside quoted cells; a tab inside a CSV question is content.
  let headerQuoted = false;
  let tabSeparated = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      if (headerQuoted && text[i + 1] === '"') i++;
      else headerQuoted = !headerQuoted;
    } else if (!headerQuoted && text[i] === "\n") break;
    else if (!headerQuoted && text[i] === "\t") tabSeparated = true;
  }
  const delimiter = format === "txt" || tabSeparated ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === delimiter || char === "\n")) {
      row.push(cell.replace(/\r$/, ""));
      cell = "";
      if (char === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += char;
  }
  if (quoted) throw new Error("CSV com aspas não fechadas.");
  row.push(cell.replace(/\r$/, ""));
  rows.push(row);
  const nonempty = rows.filter((r) => r.some((c) => c.trim()));
  if (
    ["front", "pergunta", "frente"].includes(normalizeAnswer(nonempty[0]?.[0] ?? "")) &&
    ["back", "resposta", "verso"].includes(normalizeAnswer(nonempty[0]?.[1] ?? ""))
  )
    nonempty.shift();
  return z
    .array(portableCardSchema)
    .min(1)
    .max(500)
    .parse(
      nonempty.map((r) => {
        if (r.length < 2 || r.length > 4)
          throw new Error("Use 2 a 4 colunas: pergunta, resposta, coleção, pasta.");
        return { front: r[0], back: r[1], collection: r[2] ?? "", folder: r[3] ?? "" };
      }),
    );
}
export function exportCards(cards: Flashcard[], format: "json" | "csv") {
  const rows = cards.map((c) => portableCardSchema.parse(c));
  if (format === "json") return JSON.stringify(rows, null, 2);
  const cell = (s: string) => `"${(/^[=+@\-\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
  return [
    "front,back,collection,folder",
    ...rows.map((c) => [c.front, c.back, c.collection ?? "", c.folder ?? ""].map(cell).join(",")),
  ].join("\r\n");
}

/** Only earned puzzle pieces may move; input is never mutated. */
export function swapPuzzle(pieces: number[], from: number, to: number, unlocked: number) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= pieces.length ||
    to >= pieces.length ||
    pieces[from]! >= unlocked ||
    pieces[to]! >= unlocked
  )
    return pieces;
  const next = [...pieces];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
export function adaptiveRetry(queue: Flashcard[], card: Flashcard, correct: boolean) {
  return !correct && queue.filter((c) => c.id === card.id).length < 3 ? [...queue, card] : queue;
}

/** An explicit retry keeps the missed card available without restarting the puzzle. */
export function retryPracticeCard(queue: Flashcard[], index: number) {
  const card = queue[index];
  if (!Number.isInteger(index) || !card) return queue;
  return [...queue.slice(0, index + 1), card, ...queue.slice(index + 1)];
}

/** Collection tiles use real card groups, keeping subjects with equal titles separate. */
export function flashcardCollections(
  cards: Flashcard[],
  subjects: { id: string; name: string }[],
  on: string,
) {
  const groups = new Map<
    string,
    {
      key: string;
      name: string;
      subject_id: string | null;
      collection: string;
      subject: string;
      cards: Flashcard[];
    }
  >();
  for (const card of cards) {
    const collection = card.collection ?? "";
    const subject = subjects.find((s) => s.id === card.subject_id)?.name ?? "Sem disciplina";
    const key = JSON.stringify([card.subject_id, collection]);
    const group = groups.get(key) ?? {
      key,
      name: collection || (card.subject_id ? subject : "Meus cartões"),
      subject_id: card.subject_id,
      collection,
      subject,
      cards: [],
    };
    group.cards.push(card);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      cards: [...group.cards].sort(
        (a, b) =>
          (a.position ?? 0) - (b.position ?? 0) ||
          a.front.localeCompare(b.front, "pt-BR") ||
          a.id.localeCompare(b.id),
      ),
      due: group.cards.filter((card) => card.due_date <= on).length,
      mastery: flashcardStats(group.cards).mastery,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Resume the most recently reviewed group; ties use the stable collection key. */
export function flashcardHome(
  cards: Flashcard[],
  subjects: { id: string; name: string }[],
  on: string,
) {
  const collections = flashcardCollections(cards, subjects, on);
  const recent = collections
    .map((set) => ({
      ...set,
      lastReview:
        set.cards
          .flatMap((card) => card.reviews ?? [])
          .map((r) => r.on)
          .sort()
          .at(-1) ?? "",
    }))
    .filter((set) => set.lastReview)
    .sort((a, b) => b.lastReview.localeCompare(a.lastReview) || a.key.localeCompare(b.key));
  return { recent: recent[0] ?? null, due: cards.filter((card) => card.due_date <= on).length };
}

/** Due-only review and adaptive learning share the deterministic priority queue. */
export function practiceSelection(cards: Flashcard[], mode: string, on: string, seed: number) {
  if (mode === "review") return practiceQueue(cards.filter((card) => card.due_date <= on));
  return mode === "learn" ? practiceQueue(cards) : shuffled(cards, seed);
}

/** A false statement always uses a distinct answer; singleton sets remain answerable. */
export function trueFalsePrompt(card: Flashcard, cards: Flashcard[], seed: number) {
  const alternative = cardOptions(card, cards, seed).find(
    (answer) => !sameAnswer(answer, card.back),
  );
  const correct = !alternative || seed % 2 === 0;
  return { answer: correct ? card.back : alternative!, correct };
}

export function flashcardSessionMinutes(start: number, end: number) {
  return Math.min(480, Math.max(1, Math.ceil(Math.max(0, end - start) / 60000)));
}
