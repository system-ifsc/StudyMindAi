import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useTable } from "@/hooks/use-data";
import { FlashcardPractice, type FlashcardPracticeHandle } from "./FlashcardPractice";
import { PodcastStudio } from "./PodcastStudio";
import { FlashcardSetEditor } from "./FlashcardSetEditor";
import { StudyTools } from "./StudyTools";
import { Button } from "@/components/ui/button";
import { NativeSelect, Panel } from "@/components/app/ui";
import { today } from "@/lib/core/dates";
import { flashcardCollections, resolveFlashcardSet } from "@/lib/core/flashcards";
import { modes } from "./flashcard-modes";
import type { Mode } from "./flashcard-modes";
import { FlashcardChat } from "./FlashcardChat";

export function Flashcards({ go }: { go?: (section: string) => void }) {
  const [podcastOpen, setPodcastOpen] = useState(false);
  const [chatSelection, setChatSelection] = useState<Mode | "podcast" | null>("cards");
  const [mode, setMode] = useState<Mode | null>(null);
  const [source, setSource] = useState<"manual" | "material" | "topic" | null>(null);
  const [selectedSet, setSelectedSet] = useState("");
  const [createdIds, setCreatedIds] = useState<string[] | null>(null);
  const practice = useRef<FlashcardPracticeHandle>(null);
  const cards = useTable("flashcards");
  const subjects = useTable("subjects");
  const activeSet = cards.data ? resolveFlashcardSet(cards.data, selectedSet) : selectedSet;
  const matchingCards =
    cards.data?.filter(
      (card) => JSON.stringify([card.subject_id, card.collection ?? ""]) === activeSet,
    ) ?? [];
  const selectedCards =
    createdIds && mode
      ? (cards.data ?? []).filter((card) => createdIds.includes(card.id))
      : activeSet
        ? matchingCards
        : (cards.data ?? []);

  function chooseSet(value: string) {
    setCreatedIds(null);
    setSelectedSet(value);
  }
  async function leavePractice(action: () => void) {
    if (!practice.current || (await practice.current.finish())) action();
  }

  if (chatSelection) {
    return (
      <FlashcardChat
        selection={chatSelection}
        onBack={() => (go ? go("painel") : window.history.back())}
        onSelect={setChatSelection}
        onOpen={() => {
          if (chatSelection === "podcast") setPodcastOpen(true);
          else {
            setSource(null);
            setMode(chatSelection);
          }
          setChatSelection(null);
        }}
      />
    );
  }

  return (
    <div className="fc-workspace fc-screen-home mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
      <header className="fc-topbar">
        <div className="fc-brand">
          <button
            className="fc-back"
            aria-label="Voltar ao painel"
            onClick={() => void leavePractice(() => (go ? go("painel") : window.history.back()))}
          >
            <ArrowLeft aria-hidden />
          </button>
          <h1>Flashcards</h1>
        </div>
      </header>
      {podcastOpen ? (
        <section aria-labelledby="flashcards-podcast-title">
          <button
            type="button"
            className="mb-4 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => {
              setPodcastOpen(false);
              setChatSelection("podcast");
            }}
          >
            ← Voltar aos flashcards
          </button>
          <h2 id="flashcards-podcast-title" className="sr-only">
            Podcast IA
          </h2>
          <PodcastStudio />
        </section>
      ) : mode ? (
        <section aria-labelledby="flashcard-practice-title">
          <button
            type="button"
            className="mb-4 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
            onClick={() =>
              void leavePractice(() => {
                setChatSelection(mode);
                setMode(null);
                setCreatedIds(null);
              })
            }
          >
            ← Voltar aos modos
          </button>
          <h2 id="flashcard-practice-title" className="sr-only">
            Modo de estudo
          </h2>
          <Panel title={`Conteúdo para ${modes[mode]}`}>
            <label htmlFor="practice-flashcard-set" className="mb-4 block space-y-2 text-sm">
              <span>Conjunto de flashcards</span>
              <NativeSelect
                id="practice-flashcard-set"
                value={activeSet}
                onChange={(e) => {
                  const value = e.target.value;
                  void leavePractice(() => chooseSet(value));
                }}
              >
                <option value="">Todos os cartões ({cards.data?.length ?? 0})</option>
                {flashcardCollections(cards.data ?? [], subjects.data ?? [], today()).map(
                  (group) => (
                    <option key={group.key} value={group.key}>
                      {group.name} · {group.cards.length} cartões
                    </option>
                  ),
                )}
              </NativeSelect>
            </label>
            <p className="mb-3 text-sm text-muted-foreground">
              {selectedCards.length
                ? `${selectedCards.length} cartões disponíveis. Você também pode criar outro conjunto.`
                : "Adicione perguntas e respostas ou gere cartões a partir de um material ou tema para começar."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => void leavePractice(() => setSource("manual"))}
              >
                Criar conjunto manualmente
              </Button>
              <Button
                variant="outline"
                onClick={() => void leavePractice(() => setSource("material"))}
              >
                Usar material ou texto
              </Button>
              <Button
                variant="outline"
                onClick={() => void leavePractice(() => setSource("topic"))}
              >
                Gerar por tema com IA
              </Button>
              {source && (
                <Button variant="ghost" onClick={() => setSource(null)}>
                  Fechar criação
                </Button>
              )}
            </div>
            {source === "manual" && (
              <div className="mt-5">
                <FlashcardSetEditor
                  subjects={subjects.data ?? []}
                  close={(ids, key) => {
                    if (key) setSelectedSet(key);
                    setCreatedIds(ids ?? null);
                    setSource(null);
                  }}
                />
              </div>
            )}
            {(source === "material" || source === "topic") && (
              <div className="mt-5">
                <StudyTools
                  key={source}
                  initialAction="flashcards"
                  allowed={["flashcards"]}
                  topicOnly={source === "topic"}
                  onCardsSaved={(ids, key) => {
                    if (key) setSelectedSet(key);
                    setCreatedIds(ids);
                    setSource(null);
                  }}
                />
              </div>
            )}
          </Panel>
          {cards.isPending ? (
            <p role="status">Carregando cartões…</p>
          ) : cards.error ? (
            <div role="alert">
              <p>Não foi possível carregar seus cartões.</p>
              <Button onClick={() => void cards.refetch()}>Tentar novamente</Button>
            </div>
          ) : selectedCards.length > 0 ? (
            <FlashcardPractice
              ref={practice}
              key={`${mode}-${createdIds?.join(",") ?? activeSet}`}
              cards={selectedCards}
              initialMode={mode}
            />
          ) : null}
        </section>
      ) : (
        <>
          {cards.isPending ? (
            <p role="status">Carregando cartões…</p>
          ) : cards.error ? (
            <div role="alert">
              <p>Não foi possível carregar seus cartões.</p>
              <Button onClick={() => void cards.refetch()}>Tentar novamente</Button>
            </div>
          ) : null}
          <Button onClick={() => setChatSelection("cards")}>Abrir chat de estudo</Button>
        </>
      )}
    </div>
  );
}
