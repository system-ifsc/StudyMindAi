import { matchingStateSchema } from "@/lib/core/practice-session";
import { usePracticePersistence } from "@/hooks/use-practice-persistence";
import { useEffect, useRef, useState } from "react";
import { matchingPairs } from "@/lib/core/engagement";
import type { Flashcard } from "@/lib/core/types";
import { Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";

export function MatchingGame({ cards }: { cards: Flashcard[] }) {
  const [round, setRound] = useState<Flashcard[]>([]);
  const [selected, setSelected] = useState("");
  const [matched, setMatched] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");
  const pairs = matchingPairs(cards);
  const run = useRef({ id: "", start: 0, attempts: 0 });
  const [finished, setFinished] = useState(false);
  const persistence = usePracticePersistence(
    `match:${cards
      .map((c) => c.id)
      .sort()
      .join(",")}`,
    round.length > 0 && !finished,
    run.current,
    { round: round.map((c) => c.id), selected, matched, feedback },
    matchingStateSchema,
  );
  persistence.configure(round[0]?.subject_id ?? null, "Flashcards · Associar");
  const seconds = persistence.seconds;
  const latestPersistence = useRef(persistence);
  latestPersistence.current = persistence;
  useEffect(() => {
    if (!round.length || matched.length !== round.length || finished) return;
    let cancelled = false;
    const current = latestPersistence.current;
    void current
      .finish()
      .then(() => {
        if (!cancelled) {
          current.clear();
          setFinished(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [round.length, matched.length, finished]);
  return (
    <Panel title="Jogo de associação">
      <p className="mb-3 text-sm text-muted-foreground">
        Associe perguntas e respostas. Este treino não altera suas revisões.
      </p>
      {persistence.draft && !round.length && (
        <div className="my-3 space-y-2">
          <p>Você possui uma sessão em andamento. Deseja continuar de onde parou?</p>
          <Button
            onClick={() => {
              const draft = persistence.draft!;
              const restored = draft.data.round.map((id) => cards.find((c) => c.id === id));
              if (!restored.length || restored.some((c) => !c)) return;
              run.current = draft.run;
              setRound(restored as Flashcard[]);
              setMatched(draft.data.matched);
              setSelected(draft.data.selected);
              setFeedback(draft.data.feedback);
              persistence.begin(draft.milliseconds);
            }}
          >
            Continuar sessão
          </Button>
        </div>
      )}
      {persistence.error && <p role="alert">{persistence.error}</p>}
      <Button
        variant="outline"
        disabled={pairs.length < 2}
        onClick={() => {
          if (round.length && !finished) void persistence.checkpoint().catch(() => {});
          run.current = { id: crypto.randomUUID(), start: Date.now(), attempts: 0 };
          persistence.begin();
          setFinished(false);
          setRound(pairs);
          setMatched([]);
          setSelected("");
          setFeedback("");
        }}
      >
        {round.length ? "Recomeçar jogo" : "Começar associação"}
      </Button>
      {pairs.length < 2 && (
        <p className="mt-2 text-sm">
          Crie pelo menos dois cartões com perguntas e respostas distintas.
        </p>
      )}
      {round.length > 0 && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="space-y-2" role="group" aria-label="Perguntas para associar">
              {round.map((c) => (
                <Button
                  key={c.id}
                  variant={selected === c.id ? "secondary" : "outline"}
                  className="h-auto min-h-16 w-full whitespace-normal"
                  disabled={matched.includes(c.id)}
                  aria-pressed={selected === c.id}
                  onClick={() => {
                    setSelected(c.id);
                    setFeedback("");
                  }}
                >
                  {c.front}
                </Button>
              ))}
            </div>
            <div className="space-y-2" role="group" aria-label="Respostas para associar">
              {round
                .map((_, i) => round[(i + 1) % round.length]!)
                .map((c) => (
                  <Button
                    key={c.id}
                    variant="outline"
                    className="h-auto min-h-16 w-full whitespace-normal"
                    disabled={!selected || matched.includes(c.id)}
                    onClick={() => {
                      run.current.attempts++;
                      if (selected === c.id) {
                        setMatched((ids) => [...ids, c.id]);
                        setSelected("");
                        setFeedback("Associação correta!");
                      } else setFeedback("Tente outra resposta. Releia a pergunta com calma.");
                    }}
                  >
                    {c.back}
                  </Button>
                ))}
            </div>
          </div>
          <p role="status" className="mt-3 text-sm">
            {seconds}s · {matched.length === round.length ? "Rodada concluída!" : feedback}{" "}
            {matched.length}/{round.length} pares.
          </p>
        </>
      )}
    </Panel>
  );
}
