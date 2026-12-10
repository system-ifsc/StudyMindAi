import {
  Play,
  Clock,
  Target,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  X,
  Check,
  Minus,
} from "lucide-react";
import { claimAudio } from "@/lib/audio-focus";
import { BlockBoard } from "./BlockBoard";
import {
  createBlockGame,
  placeBlock,
  hasBlockMove,
  blockAnswerBonus,
  type BlockGame,
} from "@/lib/core/block-game";
import { MatchingGame } from "./MatchingGame";
import { FlashcardMedia } from "./FlashcardMedia";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useRepo, useSave } from "@/hooks/use-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/app/ui";
import { MarkdownContent } from "@/components/app/MarkdownContent";
import {
  cardOptions,
  practiceSelection,
  trueFalsePrompt,
  sameAnswer,
  adaptiveRetry,
} from "@/lib/core/flashcards";
import { reviewWithHistory } from "@/lib/core/study-workspace";
import { gradingSchema } from "@/lib/core/study-tools";
import type { Grade } from "@/lib/core/srs";
import { today } from "@/lib/core/dates";
import type { Flashcard } from "@/lib/core/types";
import { useStudyAI } from "@/hooks/use-study-ai";
import { practiceStateSchema } from "@/lib/core/practice-session";
import { usePracticePersistence } from "@/hooks/use-practice-persistence";
import { usePodcastAudio } from "@/hooks/use-podcast-audio";

import { modes, modeDetails, type Mode } from "./flashcard-modes";
export type FlashcardPracticeHandle = { finish: () => Promise<boolean> };
export function FlashcardPractice({
  cards,
  onActiveChange,
  initialMode = "cards",
  ref,
}: {
  ref?: Ref<FlashcardPracticeHandle>;
  cards: Flashcard[];
  initialMode?: Mode;
  onActiveChange?: (active: boolean) => void;
}) {
  const ai = useStudyAI();
  const repo = useRepo();
  const marked = useRef(new Map<number, { right: boolean; feedback: string }>());
  const marking = useRef(false);
  const completing = useRef(false);
  const mode = initialMode;
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [correct, setCorrect] = useState(0);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const [blockGame, setBlockGame] = useState<BlockGame | null>(null);
  const [blockQuestion, setBlockQuestion] = useState(false);
  const blockPrompt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode === "blocks" && blockQuestion)
      blockPrompt.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [mode, blockQuestion]);

  const run = useRef({ id: "", start: 0, attempts: 0 });
  const card = queue[index];
  const active = !!queue.length && !finished;
  const narration = usePodcastAudio(
    mode === "spell" && active && card ? { id: card.id, content: card.back } : null,
    1,
    "flashcard",
  );
  useEffect(() => {
    onActiveChange?.(active);
    return () => onActiveChange?.(false);
  }, [active, onActiveChange]);
  useEffect(
    () => () => {
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    },
    [],
  );
  const save = useSave<{
    card: Flashcard;
    right: boolean;
    grade?: Grade;
    assessment: "self" | "objective" | "ai";
  }>(
    async (repo, value) => {
      const latest = await repo.get("flashcards", value.card.id);
      if (!latest) throw new Error("Cartão excluído. Reinicie com os cartões atuais.");
      await repo.update(
        "flashcards",
        latest.id,
        reviewWithHistory(latest, value.grade ?? (value.right ? 2 : 0), today(), {
          practice_id: `${run.current.id}:${index}`,
          mode,
          assessment: value.assessment,
          ...(value.assessment !== "self" ? { correct: value.right } : {}),
        }),
      );
    },
    { invalidate: ["flashcards"] },
  );
  const persistence = usePracticePersistence(
    `${mode}:${cards
      .map((c) => c.id)
      .sort()
      .join(",")}`,
    active,
    run.current,
    {
      queue: queue.map((c) => c.id),
      index,
      answer,
      flipped,
      revealed,
      feedback,
      result,
      correct,
      marked: [...marked.current.entries()],
      blockGame,
      blockQuestion,
    },
    practiceStateSchema,
  );
  persistence.configure(queue[0]?.subject_id ?? null, `Flashcards · ${modes[mode]}`);
  const elapsed = persistence.seconds;
  const complete = useSave<void>(
    async () => {
      await persistence.finish();
    },
    { invalidate: ["study_sessions"], success: "Sessão registrada" },
  );
  function resume() {
    const draft = persistence.draft;
    if (!draft) return;
    const restored = draft.data.queue.map((id) => cards.find((c) => c.id === id));
    if (!restored.length || restored.some((c) => !c) || draft.data.index >= restored.length) {
      setError("A seleção mudou. Inicie uma nova sessão com os cartões atuais.");
      return;
    }
    run.current = draft.run;
    marked.current = new Map(draft.data.marked);
    setQueue(restored as Flashcard[]);
    setIndex(draft.data.index);
    setAnswer(draft.data.answer);
    setFlipped(draft.data.flipped);
    setRevealed(draft.data.revealed);
    setFeedback(draft.data.feedback);
    setResult(draft.data.result);
    setCorrect(draft.data.correct);
    setBlockGame(draft.data.blockGame);
    setBlockQuestion(draft.data.blockQuestion);
    setFinished(false);
    persistence.begin(draft.milliseconds);
  }
  async function finish() {
    if (marking.current || ai.busy || completing.current) return false;
    if (!run.current.attempts || finished) return true;
    completing.current = true;
    try {
      await complete.mutateAsync();
      narration.stop();
      persistence.clear();
      setFinished(true);
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      completing.current = false;
    }
  }
  useImperativeHandle(ref, () => ({ finish }));
  function start() {
    run.current = { id: crypto.randomUUID(), start: Date.now(), attempts: 0 };
    marked.current.clear();
    marking.current = false;
    setQueue(practiceSelection(cards, mode, today(), Date.now()));
    setBlockGame(mode === "blocks" ? createBlockGame(Date.now()) : null);
    setBlockQuestion(false);
    setIndex(0);
    setCorrect(0);
    setAnswer("");
    setFeedback("");
    setResult(null);
    setFlipped(false);
    setRevealed(false);
    setFinished(false);
    setError("");
    persistence.begin();
  }
  async function mark(
    right: boolean,
    explanation = "",
    grade?: Grade,
    assessment: "self" | "objective" | "ai" = mode === "cards" || mode === "review"
      ? "self"
      : "objective",
  ) {
    if (!card || result !== null || marking.current || marked.current.has(index)) return;
    marking.current = true;
    try {
      setError("");
      await save.mutateAsync({ card, right, grade: grade ?? (right ? 2 : 0), assessment });
      setResult(right);
      const message =
        explanation || (right ? "Resposta correta!" : "Compare sua resposta com a referência.");
      marked.current.set(index, { right, feedback: message });
      setFeedback(message);
      if (right) setCorrect((n) => n + 1);
      if (mode === "blocks") setBlockGame((game) => game && blockAnswerBonus(game, right));
      // Adaptive queue retries missed cards at most twice, preventing an endless session.
      if (mode === "learn") setQueue((q) => adaptiveRetry(q, card, right));
      run.current.attempts++;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      marking.current = false;
    }
  }
  function visit(next: number) {
    if (marking.current || ai.busy || complete.isPending) return;
    narration.stop();
    const previous = marked.current.get(next);
    setIndex(next);
    setAnswer("");
    setFlipped(false);
    setRevealed(false);
    setResult(previous?.right ?? null);
    setFeedback(previous?.feedback ?? "");
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
  async function semantic() {
    if (!card || !answer.trim()) return;
    if (sameAnswer(answer, card.back)) {
      await mark(true);
      return;
    }
    try {
      const payload = (await ai.request({
        action: "grade",
        answer,
        question: {
          type: "open",
          topic: "Flashcards",
          question: card.front,
          options: [],
          correct: null,
          answer: card.back,
          explanation: card.back,
        },
        material: {
          name: "Coleção de flashcards",
          content: `Pergunta: ${card.front}\nResposta de referência: ${card.back}`,
        },
      })) as { evaluation: unknown };
      const grade = gradingSchema.parse(payload.evaluation);
      await mark(grade.correct, grade.feedback, undefined, "ai");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function speakWithAI() {
    setError("");
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    try {
      await narration.toggle();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function speak() {
    if (!card) return;
    if (!("speechSynthesis" in window) || !window.speechSynthesis.getVoices().length) {
      if (ai.podcastAudio) {
        void speakWithAI();
        return;
      }
      setError("Síntese de voz indisponível neste navegador.");
      return;
    }
    narration.stop();
    setError("");
    speechSynthesis.cancel();
    claimAudio(run.current);
    const speech = new SpeechSynthesisUtterance(card.back);
    speech.lang = "pt-BR";
    speech.onerror = (event) => {
      if (event.error !== "canceled" && event.error !== "interrupted")
        setError("A reprodução de voz falhou. Você pode mostrar a resposta e se avaliar.");
    };
    speechSynthesis.speak(speech);
  }
  const options = card ? cardOptions(card, queue, index + 31) : [];
  const examKind = index % 3;
  const statement = card ? trueFalsePrompt(card, queue, index + 31) : null;
  const reviewMode = mode === "cards" || mode === "review";
  const available = practiceSelection(cards, mode, today(), 1);
  return (
    <Panel
      className={`fc-practice ${active ? "fc-practice-active" : ""}`}
      title={active ? "" : modes[mode]}
    >
      <div className="space-y-5">
        {!active && persistence.draft && (
          <div className="space-y-3 rounded-xl border p-3">
            <p>Você possui uma sessão em andamento. Deseja continuar de onde parou?</p>
            <Button onClick={resume}>Continuar sessão</Button>
            <Button
              variant="outline"
              onClick={() => {
                persistence.clear();
                start();
              }}
            >
              Iniciar nova sessão
            </Button>
          </div>
        )}
        {persistence.error && (
          <p role="alert" className="text-sm text-destructive">
            {persistence.error}
          </p>
        )}
        {!active && (
          <>
            <p className="text-sm text-muted-foreground">{modeDetails[mode].description}</p>
            {mode !== "match" && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-primary/5 p-4">
                <div>
                  <p className="text-sm font-semibold">{modes[mode]}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {mode === "review" && !available.length
                      ? "Revisões em dia! Nenhum cartão pendente para hoje."
                      : cards.length
                        ? "Seu progresso é salvo a cada resposta."
                        : "Adicione cartões ou troque a seleção para começar."}
                  </p>
                </div>
                <Button
                  className="rounded-xl"
                  disabled={!available.length || complete.isPending}
                  onClick={start}
                >
                  <Play className="size-4" aria-hidden />
                  {finished ? "Nova sessão" : "Iniciar sessão"}
                </Button>
              </div>
            )}
          </>
        )}
        {mode === "match" && <MatchingGame cards={cards} />}
        {mode === "blocks" && blockGame && active && (
          <>
            <BlockBoard
              game={blockGame}
              locked={blockQuestion}
              onPlace={(slot, row, column) => {
                if (blockQuestion) return;
                const next = placeBlock(blockGame, slot, row, column);
                if (next === blockGame) return;
                setBlockGame(next);
                setBlockQuestion(true);
              }}
            />
            {!blockQuestion && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={complete.isPending || !run.current.attempts}
                  onClick={() => void finish()}
                >
                  Encerrar e salvar sessão
                </Button>
                {!hasBlockMove(blockGame) && (
                  <Button
                    disabled={complete.isPending}
                    onClick={async () => {
                      if (await finish()) start();
                    }}
                  >
                    Jogar novamente
                  </Button>
                )}
              </div>
            )}
          </>
        )}
        {active && card && (mode !== "blocks" || blockQuestion) && (
          <>
            <div
              ref={blockPrompt}
              className="flex flex-wrap items-center justify-between gap-3 text-sm"
              role="status"
            >
              <span className="font-medium">
                Cartão {index + 1} de {queue.length}
              </span>
              <span className="flex items-center gap-4 text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Target className="size-4" aria-hidden />
                  {correct} acertos
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="size-4" aria-hidden />
                  {elapsed}s
                </span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all motion-reduce:transition-none"
                style={{ width: `${(index / queue.length) * 100}%` }}
              />
            </div>
            <Button
              variant="ghost"
              disabled={!run.current.attempts || save.isPending || ai.busy || complete.isPending}
              onClick={() => void finish()}
            >
              Encerrar e salvar sessão
            </Button>
            {!reviewMode && <FlashcardMedia card={card} audioOnly={mode === "spell"} />}
            {mode === "spell" ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <Button disabled={narration.preparing} onClick={speak}>
                    {narration.preparing ? "Preparando áudio…" : "Ouvir palavra ou resposta"}
                  </Button>
                  {ai.podcastAudio && (
                    <Button
                      variant="outline"
                      disabled={narration.preparing}
                      onClick={() => void speakWithAI()}
                    >
                      {narration.playing && !narration.paused
                        ? "Pausar áudio IA"
                        : "Ouvir com áudio IA"}
                    </Button>
                  )}
                </div>
                {ai.podcastAudio && (
                  <p className="text-xs text-muted-foreground">
                    Sem voz no dispositivo, use o áudio IA. A primeira geração usa créditos da sua
                    conta; repetir o mesmo áudio nesta sessão usa o cache.
                  </p>
                )}
              </div>
            ) : (
              <div className="fc-study-card flex items-center justify-center p-8 text-center">
                <span className="fc-card-side">{reviewMode && flipped ? "Verso" : "Frente"}</span>
                <div className="fc-card-body">
                  {reviewMode && <FlashcardMedia card={card} />}
                  <MarkdownContent content={reviewMode && flipped ? card.back : card.front} />
                </div>
              </div>
            )}
            {reviewMode ? (
              <>
                <div className="fc-flip-action">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Cartão anterior"
                    disabled={index === 0 || save.isPending}
                    onClick={() => visit(index - 1)}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <Button onClick={() => setFlipped((v) => !v)} aria-pressed={flipped}>
                    <RotateCcw aria-hidden />
                    Virar cartão
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Próximo cartão sem avaliar"
                    disabled={index + 1 >= queue.length || save.isPending}
                    onClick={() => visit(index + 1)}
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </div>
                {result === null && (
                  <div className="fc-rating-actions">
                    <Button
                      variant="outline"
                      disabled={!flipped || save.isPending}
                      onClick={() => mark(false)}
                    >
                      <X aria-hidden />
                      <span>Não sei</span>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={!flipped || save.isPending}
                      onClick={() => mark(false, "Continue praticando este cartão.", 1)}
                    >
                      <Minus aria-hidden />
                      <span>Quase</span>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={!flipped || save.isPending}
                      onClick={() => mark(true)}
                    >
                      <Check aria-hidden />
                      <span>Sei</span>
                    </Button>
                  </div>
                )}
              </>
            ) : (mode === "learn" ||
                mode === "blocks" ||
                mode === "blast" ||
                (mode === "exam" && examKind === 0)) &&
              options.length > 1 ? (
              <div
                className={`grid gap-3 sm:grid-cols-2 ${mode === "blast" ? "rounded-3xl bg-muted p-5" : ""}`}
              >
                {options.map((option, i) => (
                  <Button
                    key={option}
                    variant="outline"
                    className={`h-auto min-h-16 justify-start whitespace-normal rounded-xl text-left ${mode === "blast" ? "rounded-full border-primary/50 bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground" : ""}`}
                    disabled={result !== null || save.isPending}
                    onClick={() => mark(option === card.back)}
                  >
                    {mode === "blast" && <span aria-hidden>✦ {i + 1} </span>}
                    {option}
                  </Button>
                ))}
              </div>
            ) : mode === "truth" || (mode === "exam" && examKind === 1) ? (
              <>
                <MarkdownContent content={`A resposta é: ${statement?.answer}`} />
                <div className="flex gap-2">
                  {[true, false].map((v) => (
                    <Button
                      key={String(v)}
                      disabled={result !== null || save.isPending}
                      onClick={() => mark(v === statement?.correct)}
                    >
                      {v ? "Verdadeiro" : "Falso"}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (answer.trim()) void mark(sameAnswer(answer, card.back));
                }}
              >
                <label htmlFor="practice-answer" className="text-sm">
                  Sua resposta
                </label>
                <Input
                  id="practice-answer"
                  autoComplete="off"
                  value={answer}
                  maxLength={3000}
                  disabled={result !== null || save.isPending || ai.busy}
                  onChange={(e) => setAnswer(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Conferir compara sua escrita com a resposta do cartão. Para avaliar uma resposta
                  com outras palavras, use a IA quando disponível.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={!answer.trim() || result !== null || save.isPending || ai.busy}>
                    Conferir localmente
                  </Button>
                  {mode !== "spell" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        ai.status !== "ready" ||
                        ai.busy ||
                        save.isPending ||
                        !answer.trim() ||
                        result !== null
                      }
                      onClick={semantic}
                    >
                      Avaliar significado com IA
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={result !== null || save.isPending || ai.busy || revealed}
                    onClick={() => setRevealed(true)}
                  >
                    Mostrar resposta e me avaliar
                  </Button>
                </div>
                {ai.status !== "ready" && mode !== "spell" && (
                  <p role="status" className="text-xs text-muted-foreground">
                    A avaliação com IA está indisponível. Você pode conferir localmente ou comparar
                    a resposta e se avaliar.
                  </p>
                )}
                {revealed && result === null && (
                  <div className="space-y-3 rounded-xl border p-4">
                    <MarkdownContent content={card.back} />
                    <p className="text-sm">
                      Compare o significado com sua resposta antes de registrar a avaliação.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={save.isPending || ai.busy}
                        onClick={() => mark(false, "", undefined, "self")}
                      >
                        Preciso revisar
                      </Button>
                      <Button
                        type="button"
                        disabled={save.isPending || ai.busy}
                        onClick={() => mark(true, "Resposta avaliada por você.", undefined, "self")}
                      >
                        Minha resposta está correta
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            )}
            {result !== null && (
              <div
                role="status"
                className={`space-y-3 rounded-2xl border p-5 ${result ? "border-primary/20 bg-primary/5" : "border-amber-500/20 bg-amber-500/5"}`}
              >
                <MarkdownContent content={feedback} />
                <MarkdownContent content={card.back} />
                <Button
                  disabled={complete.isPending}
                  onClick={async () => {
                    if (mode === "blocks") {
                      if (index + 1 >= queue.length)
                        setQueue((q) => [
                          ...q,
                          ...practiceSelection(cards, mode, today(), index + 1),
                        ]);
                      visit(index + 1);
                      setBlockQuestion(false);
                    } else if (index + 1 >= queue.length) {
                      await finish();
                    } else visit(index + 1);
                  }}
                >
                  {mode === "blocks"
                    ? "Continuar jogando"
                    : index + 1 >= queue.length
                      ? "Concluir e salvar sessão"
                      : "Próximo cartão"}
                </Button>
              </div>
            )}
          </>
        )}
        {finished && (
          <p role="status">
            Sessão concluída: {correct}/{run.current.attempts} acertos · {elapsed}s. O progresso
            {repo.mode === "demo"
              ? "está disponível nesta demonstração até recarregar a página."
              : "está salvo na sua conta."}
          </p>
        )}
        {(error || narration.error || ai.error) && (
          <p role="alert" className="text-sm text-destructive">
            {error || narration.error || ai.error}
          </p>
        )}
      </div>
    </Panel>
  );
}
