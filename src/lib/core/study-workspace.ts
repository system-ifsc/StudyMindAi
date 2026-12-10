import type { Flashcard, Material, QuizAnswer } from "./types";
import type { Grade } from "./srs";
import { review } from "./srs";

export function reviewWithHistory(
  card: Flashcard,
  grade: Grade,
  on: string,
  detail?: Omit<NonNullable<Flashcard["reviews"]>[number], "grade" | "on">,
) {
  if (detail?.practice_id && card.reviews?.some((r) => r.practice_id === detail.practice_id))
    return card;
  return {
    ...review(card, grade, on),
    reviews: [...(card.reviews ?? []), { grade, on, ...detail }].slice(-200),
  };
}

/** A resposta mais recente decide se a questão ainda precisa de revisão. */
export function wrongQuestionIds(answers: QuizAnswer[]) {
  const latest = new Map<string, QuizAnswer>();
  for (const answer of answers) {
    const previous = latest.get(answer.question_id);
    if (!previous || answer.answered_at >= previous.answered_at)
      latest.set(answer.question_id, answer);
  }
  return new Set([...latest.values()].filter((a) => !a.correct).map((a) => a.question_id));
}

export function libraryMaterials(
  materials: Material[],
  options: { query: string; subject: string; folder: string; favorites: boolean },
) {
  const query = options.query.trim().toLocaleLowerCase("pt-BR");
  return materials
    .filter(
      (m) =>
        (!options.subject || m.subject_id === options.subject) &&
        (!options.folder || m.folder === options.folder) &&
        (!options.favorites || m.favorite === true) &&
        `${m.name} ${m.content}`.toLocaleLowerCase("pt-BR").includes(query),
    )
    .sort(
      (a, b) =>
        (b.updated_at ?? "").localeCompare(a.updated_at ?? "") || a.name.localeCompare(b.name),
    );
}

export function studyProgress(done: number, total: number) {
  return total > 0 ? Math.round((Math.max(0, Math.min(done, total)) / total) * 100) : 0;
}
