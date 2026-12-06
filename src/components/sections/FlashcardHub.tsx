import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Headphones, Sparkles, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, Panel } from "@/components/app/ui";
import { flashcardCollections, flashcardHome, flashcardStats } from "@/lib/core/flashcards";
import { today } from "@/lib/core/dates";
import type { Flashcard, Material, Subject } from "@/lib/core/types";
import { StudyTools } from "./StudyTools";
import { modes, modeDetails, type Mode } from "./flashcard-modes";

export function FlashcardHub({
  cards,
  materials: _materials,
  subjects,
  selectedSet,
  onSetChange,
  onMode,
  onPodcast,
  children,
}: {
  cards: Flashcard[];
  materials: Material[];
  subjects: Subject[];
  selectedSet: string;
  onSetChange: (value: string) => void;
  onMode: (mode: Mode) => void;
  onPodcast: () => void;
  children?: ReactNode;
}) {
  const [aiOpen, setAiOpen] = useState(false);
  const collections = useMemo(
    () => flashcardCollections(cards, subjects, today()),
    [cards, subjects],
  );
  const home = flashcardHome(cards, subjects, today());
  const selected = collections.find((collection) => collection.key === selectedSet);
  const stats = flashcardStats(selected?.cards ?? cards);

  return (
    <div className="fc-hub space-y-6">
      <Panel title="Seu conteúdo" className="fc-content-picker">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="flashcard-set">Conjunto de flashcards</Label>
            <NativeSelect
              id="flashcard-set"
              value={selectedSet}
              onChange={(e) => onSetChange(e.target.value)}
            >
              <option value="">Todos os cartões ({cards.length})</option>
              {collections.map((collection) => (
                <option key={collection.key} value={collection.key}>
                  {collection.name}
                  {collections.filter((group) => group.name === collection.name).length > 1
                    ? ` · ${collection.subject}`
                    : ""}{" "}
                  · {collection.cards.length} cartões · {collection.mastery}% dominado
                </option>
              ))}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              {selected
                ? `${selected.subject} · ${selected.due} para revisar hoje`
                : `${home.due} cartões para revisar hoje`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
            <span className="rounded-full bg-primary/10 px-3 py-1">{stats.studied} estudados</span>
            <span className="rounded-full bg-primary/10 px-3 py-1">{stats.mastery}% domínio</span>
            <Button disabled={!cards.length} onClick={() => onMode("cards")}>
              Estudar conjunto <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
      </Panel>

      {aiOpen ? (
        <Panel title="Criar cartões com IA">
          <StudyTools
            initialAction="flashcards"
            allowed={["flashcards"]}
            onCardsSaved={(_ids, key) => {
              if (key) onSetChange(key);
              setAiOpen(false);
            }}
          />
          <Button variant="ghost" className="mt-3" onClick={() => setAiOpen(false)}>
            Voltar aos modos
          </Button>
        </Panel>
      ) : (
        <>
          <div className="fc-quick-create">
            <div className="fc-quick-create-copy">
              <Sparkles aria-hidden />
              <div>
                <strong>Um novo assunto?</strong>
                <span>Crie um conjunto a partir de um tema ou material.</span>
              </div>
            </div>
            <div className="fc-quick-create-actions">
              <Button variant="outline" onClick={() => setAiOpen(true)}>
                <Sparkles aria-hidden />
                Criar com IA
              </Button>
              <section aria-label="Aprenda ouvindo">
                <Button variant="ghost" onClick={onPodcast}>
                  <Headphones aria-hidden />
                  Criar podcast
                </Button>
              </section>
            </div>
          </div>
          {children}
          <section className="fc-study-modes" aria-label="Modos de estudo">
            <div className="fc-section-heading">
              <div>
                <h2>Escolha como estudar</h2>
                <p>Pratique com os cartões do conjunto selecionado.</p>
              </div>
            </div>
            <div className="fc-home-mode-grid">
              {Object.entries(modes).map(([value, title]) => {
                const mode = value as Mode;
                const { icon: Icon, description } = modeDetails[mode];
                return (
                  <section
                    className={`fc-create-panel fc-home-mode fc-home-mode-${mode}`}
                    key={mode}
                    aria-labelledby={`fc-home-${mode}`}
                  >
                    <Icon className="fc-feature-icon" aria-hidden />
                    <h3 id={`fc-home-${mode}`}>{title}</h3>
                    <p>{description}</p>
                    <Button
                      className="fc-create-button"
                      onClick={() => onMode(mode)}
                      aria-label={`Estudar: ${title}`}
                    >
                      {mode === "review" ? "Revisar agora" : `Estudar com ${title}`}{" "}
                      <ArrowRight aria-hidden />
                    </Button>
                  </section>
                );
              })}
            </div>
          </section>
          <div className="fc-deterministic-note flex items-center gap-2 text-sm text-muted-foreground">
            <Target className="size-4" aria-hidden /> O planejador de revisão é determinístico e
            salva seu progresso por cartão.
          </div>
        </>
      )}
    </div>
  );
}
