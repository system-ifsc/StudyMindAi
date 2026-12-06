import { useRef, useState } from "react";
import { useRemove, useUpdate, useSave } from "@/hooks/use-data";
import type { Flashcard, Subject } from "@/lib/core/types";
import {
  filterFlashcards,
  flashcardCollections,
  flashcardMove,
  flashcardHistory,
  flashcardStats,
  missedFlashcards,
} from "@/lib/core/flashcards";
import { today } from "@/lib/core/dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, Panel } from "@/components/app/ui";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { FlashcardEditor, type FlashcardEditorHandle } from "./FlashcardEditor";
import { FlashcardSetEditor } from "./FlashcardSetEditor";
import { FlashcardTransfer } from "./FlashcardTransfer";

export function FlashcardLibrary({
  cards,
  allCards = cards,
  selectedSet = "",
  subjects,
  collection = "",
  subject = null,
  onReviewMissed,
  onSetChange,
}: {
  cards: Flashcard[];
  allCards?: Flashcard[];
  selectedSet?: string;
  subjects: Subject[];
  collection?: string;
  subject?: string | null;
  onSetChange?: (key: string) => void;
  onReviewMissed?: (ids: string[]) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [destination, setDestination] = useState("");
  const [moveName, setMoveName] = useState("");
  const [moveError, setMoveError] = useState("");
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [editor, setEditor] = useState<Flashcard | "new" | "set" | null>(null);
  const editorHandle = useRef<FlashcardEditorHandle>(null);
  const closing = useRef(false);
  async function requestClose() {
    if (closing.current) return;
    closing.current = true;
    try {
      if (!editorHandle.current || (await editorHandle.current.prepareClose())) setEditor(null);
    } finally {
      closing.current = false;
    }
  }
  const [transfer, setTransfer] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const update = useUpdate("flashcards");
  const remove = useRemove("flashcards");
  const visible = filterFlashcards(cards, query, "", favorites);
  const selected = selectedIds.filter((id) => cards.some((card) => card.id === id));
  const groups = flashcardCollections(visible, subjects, today());
  const collections = flashcardCollections(allCards, subjects, today());
  const destinations = collections.filter((group) => group.collection);
  const move = useSave<void>(
    async (repo) => {
      const target = destination ? destinations.find((group) => group.key === destination) : null;
      const patches = flashcardMove(
        cards,
        selected,
        target?.collection ?? moveName,
        target ? target.subject_id : subject,
      );
      for (const patch of patches) await repo.update("flashcards", patch.id, patch.patch);
      setSelectedIds([]);
    },
    { invalidate: ["flashcards"], success: "Cartões movidos para o conjunto" },
  );
  const history = flashcardHistory(cards);
  const missed = missedFlashcards(cards);
  const stats = flashcardStats(cards);
  return (
    <Panel title="Meus cartões">
      {onSetChange && (
        <label className="mb-4 block space-y-2 text-sm" htmlFor="library-flashcard-set">
          <span>Conjunto de flashcards</span>
          <NativeSelect
            id="library-flashcard-set"
            value={selectedSet}
            onChange={(e) => onSetChange(e.target.value)}
          >
            <option value="">Todos os cartões ({allCards.length})</option>
            {collections.map((group) => (
              <option key={group.key} value={group.key}>
                {group.name}
                {collections.filter((other) => other.name === group.name).length > 1
                  ? ` · ${group.subject}`
                  : ""}{" "}
                · {group.cards.length} cartões · {group.mastery}% dominado
              </option>
            ))}
          </NativeSelect>
        </label>
      )}

      <p className="mb-4 text-sm text-muted-foreground">
        {collection
          ? `Adicionando cartões ao conjunto: ${collection}.`
          : "Escolha um conjunto para adicionar cartões ao mesmo conteúdo, ou crie um conjunto para um novo assunto."}
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        <Button onClick={() => setEditor("new")}>Adicionar cartão</Button>
        <Button variant="outline" onClick={() => setEditor("set")}>
          Criar conjunto
        </Button>
        <Button variant="outline" aria-expanded={transfer} onClick={() => setTransfer((v) => !v)}>
          Importar / exportar
        </Button>
        <Button
          variant="outline"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((v) => !v)}
        >
          Histórico de revisões
        </Button>
        {onReviewMissed && (
          <Button
            variant="outline"
            disabled={!missed.length}
            onClick={() => onReviewMissed(missed.map((card) => card.id))}
          >
            Revisar cartões errados ({missed.length})
          </Button>
        )}
      </div>
      {transfer && <FlashcardTransfer cards={cards} subject={subject} collection={collection} />}
      {historyOpen && (
        <section aria-label="Histórico de revisões" className="space-y-3 rounded-xl border p-4">
          <p>
            {stats.correct} acertos · {stats.errors} respostas para revisar · {stats.studied}{" "}
            cartões estudados
          </p>
          {!history.length ? (
            <p>Nenhuma revisão registrada nesta seleção.</p>
          ) : (
            <ul className="max-h-64 space-y-2 overflow-auto">
              {history.map((review) => (
                <li key={`${review.cardId}-${review.index}`}>
                  <p className="font-medium">{review.front}</p>
                  <p className="text-sm">
                    {review.on} · {["Não sei", "Quase", "Sei", "Fácil"][review.grade]}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <div className="my-4 flex flex-wrap gap-2">
        <Input
          aria-label="Buscar cartões"
          placeholder="Buscar pergunta, resposta ou pasta"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button variant="outline" aria-pressed={favorites} onClick={() => setFavorites((v) => !v)}>
          Somente favoritos
        </Button>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        {visible.length} cartões em {groups.length} conjunto(s). Cada conjunto mantém seu conteúdo
        separado.
      </p>
      <Button
        variant="outline"
        className="mb-3"
        disabled={!visible.length}
        onClick={() => setSelectedIds(selected.length ? [] : visible.map((card) => card.id))}
      >
        {selected.length ? "Limpar seleção" : "Selecionar cartões visíveis"}
      </Button>
      {selected.length > 0 && (
        <section
          aria-label="Organizar cartões selecionados"
          className="mb-4 space-y-3 rounded-xl border bg-muted/30 p-4"
        >
          <p className="font-medium">{selected.length} cartão(ões) selecionado(s)</p>
          <label className="block text-sm">
            Mover selecionados para
            <select
              className="mt-1 block w-full rounded-md border bg-background p-2"
              value={destination}
              disabled={move.isPending}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">Novo conjunto</option>
              {destinations.map((group) => (
                <option key={group.key} value={group.key}>
                  {group.name} · {group.subject}
                </option>
              ))}
            </select>
          </label>
          {!destination && (
            <Input
              aria-label="Nome do conjunto de destino"
              placeholder="Ex.: Biologia — Fotossíntese"
              maxLength={80}
              value={moveName}
              onChange={(e) => setMoveName(e.target.value)}
            />
          )}
          <Button
            disabled={move.isPending || (!destination && !moveName.trim())}
            onClick={async () => {
              try {
                setMoveError("");
                await move.mutateAsync();
              } catch (e) {
                setMoveError((e as Error).message);
              }
            }}
          >
            Mover cartões selecionados
          </Button>
          {moveError && <p role="alert">{moveError}</p>}
        </section>
      )}
      <div className="max-h-[36rem] space-y-5 overflow-y-auto">
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={`Conjunto: ${group.name}`}
            className="rounded-2xl border p-3"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h3 className="font-semibold">{group.name}</h3>
                <p className="text-xs text-muted-foreground">
                  {group.subject} · {group.cards.length} cartões
                </p>
              </div>
              {onSetChange && groups.length > 1 && (
                <Button variant="outline" onClick={() => onSetChange(group.key)}>
                  Abrir conjunto {group.name}
                </Button>
              )}
            </div>
            <ul className="space-y-3">
              {group.cards.map((card) => (
                <li key={card.id} className="rounded-xl border p-3 space-y-2">
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      aria-label={`Selecionar cartão: ${card.front}`}
                      checked={selectedIds.includes(card.id)}
                      disabled={move.isPending}
                      onChange={(e) =>
                        setSelectedIds((ids) =>
                          e.target.checked ? [...ids, card.id] : ids.filter((id) => id !== card.id),
                        )
                      }
                    />
                    Selecionar
                  </label>
                  {card.folder && (
                    <p className="text-xs text-muted-foreground">Pasta: {card.folder}</p>
                  )}
                  <p className="font-medium">{card.front}</p>
                  <p>{card.back}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setEditor(card)}>
                      Editar cartão
                    </Button>
                    <Button
                      variant="outline"
                      aria-pressed={!!card.favorite}
                      disabled={update.isPending}
                      onClick={() =>
                        update.mutate({ id: card.id, patch: { favorite: !card.favorite } })
                      }
                    >
                      {card.favorite ? "Remover favorito" : "Favoritar"}
                    </Button>
                    {deleting === card.id ? (
                      <>
                        <Button
                          variant="destructive"
                          disabled={remove.isPending}
                          onClick={() =>
                            remove.mutate(card.id, { onSuccess: () => setDeleting(null) })
                          }
                        >
                          Confirmar exclusão
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={remove.isPending}
                          onClick={() => setDeleting(null)}
                        >
                          Cancelar exclusão
                        </Button>
                      </>
                    ) : (
                      <Button variant="ghost" onClick={() => setDeleting(card.id)}>
                        Excluir cartão
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!visible.length && <p role="status">Nenhum cartão encontrado.</p>}
      <Dialog
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) void requestClose();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editor === "set"
                ? "Criar conjunto"
                : editor === "new"
                  ? "Adicionar cartão"
                  : "Editar cartão"}
            </DialogTitle>
            <DialogDescription>
              Preencha as perguntas e respostas dos seus cartões.
            </DialogDescription>
          </DialogHeader>
          {editor === "set" ? (
            <FlashcardSetEditor
              subjects={subjects}
              close={(_ids, key) => {
                setEditor(null);
                if (key) onSetChange?.(key);
              }}
            />
          ) : (
            editor !== null && (
              <FlashcardEditor
                ref={editorHandle}
                key={editor === "new" ? "new" : editor.id}
                card={editor === "new" ? null : editor}
                subjects={subjects}
                collection={collection}
                subject={subject}
                close={() => setEditor(null)}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
