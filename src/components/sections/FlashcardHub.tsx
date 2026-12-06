import { useMemo, useState } from "react";
import { ArrowRight, BookOpen, Headphones, Sparkles, Target } from "lucide-react";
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
  materials,
  subjects,
  selectedSet,
  onSetChange,
  onMode,
  onPodcast,
}: {
  cards: Flashcard[];
  materials: Material[];
  subjects: Subject[];
  selectedSet: string;
  onSetChange: (value: string) => void;
  onMode: (mode: Mode) => void;
  onPodcast: () => void;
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
      <Panel title="Escolha seu conteúdo">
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
          </div>
        </div>
        {materials.length > 0 && (
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <BookOpen className="size-4" aria-hidden />
            {materials.length} material(is) disponível(is) para gerar novos cartões com IA.
          </p>
        )}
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
          <section className="fc-create-section" aria-labelledby="fc-create-title">
            <div className="fc-create-panel">
              <Headphones className="fc-feature-icon" aria-hidden />
              <h2 id="fc-create-title">Aprenda ouvindo</h2>
              <p>Escolha um tema. A IA prepara seu podcast de estudo.</p>
              <div className="fc-create-art fc-podcast-art" aria-hidden="true">
                <Headphones className="fc-podcast-symbol" />
              </div>
              <Button className="fc-create-button" onClick={onPodcast}>
                Criar podcast
              </Button>
            </div>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/15 bg-primary/5 p-4">
            <div>
              <p className="font-semibold">Quer estudar um material novo?</p>
              <p className="text-sm text-muted-foreground">
                Gere cartões revisáveis a partir de um material ou tema.
              </p>
            </div>
            <Button variant="outline" onClick={() => setAiOpen(true)}>
              <Sparkles className="size-4" aria-hidden /> Criar com IA
            </Button>
          </div>
          <section aria-label="Modos de estudo">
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
                    <div className="fc-mode-art" aria-hidden="true">
                      <span />
                      <Icon />
                      <span />
                    </div>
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
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Target className="size-4" aria-hidden /> O planejador de revisão é determinístico e
            salva seu progresso por cartão.
          </div>
        </>
      )}
    </div>
  );
}
