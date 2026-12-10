/** Conta somente o intervalo observado em primeiro plano e com interação recente. */
export function activeStudyDelta(
  previous: number,
  now: number,
  lastActivity: number,
  visible: boolean,
) {
  if (!visible || now < previous || now - previous > 5000) return 0;
  return Math.max(0, Math.min(now, lastActivity + 60000) - previous);
}

export function flashcardReviewStats(cards: import("./types").Flashcard[], on: string) {
  return {
    objective: cards.flatMap((c) => c.reviews ?? []).filter((r) => r.assessment === "objective")
      .length,
    objectiveCorrect: cards
      .flatMap((c) => c.reviews ?? [])
      .filter((r) => r.assessment === "objective" && r.correct).length,
    self: cards
      .flatMap((c) => c.reviews ?? [])
      .filter((r) => r.assessment === "self" || !r.assessment).length,
    ai: cards.flatMap((c) => c.reviews ?? []).filter((r) => r.assessment === "ai").length,
    reviewed: cards.reduce((n, c) => n + (c.reviews?.length ?? 0), 0),
    mastered: cards.filter((c) => c.reps >= 3 && c.interval_days >= 21).length,
    due: cards.filter((c) => c.due_date <= on).length,
  };
}

import { z } from "zod";
const counter = z.number().int().nonnegative();
const blockGameSchema = z.object({
  board: z.array(counter.max(10)).length(64),
  tray: z
    .array(
      z
        .object({
          cells: z
            .array(z.tuple([counter.max(7), counter.max(7)]))
            .min(1)
            .max(64),
          color: counter.max(10),
        })
        .nullable(),
    )
    .length(3),
  seed: z.number().int(),
  score: counter,
  lines: counter,
  moves: counter,
  lastLines: counter,
});
export const practiceStateSchema = z
  .object({
    queue: z.array(z.string()).min(1).max(10000),
    index: counter,
    answer: z.string(),
    flipped: z.boolean(),
    revealed: z.boolean(),
    feedback: z.string(),
    result: z.boolean().nullable(),
    correct: counter,
    marked: z.array(z.tuple([counter, z.object({ right: z.boolean(), feedback: z.string() })])),
    blockGame: blockGameSchema.nullable(),
    blockQuestion: z.boolean(),
  })
  .refine((s) => s.index < s.queue.length);
export const matchingStateSchema = z.object({
  round: z.array(z.string()).min(2).max(100),
  selected: z.string(),
  matched: z.array(z.string()),
  feedback: z.string(),
});
