import {
  Plus,
  Eye,
  FolderPlus,
  Download,
  History,
  Star,
  Pencil,
  Trash2,
  FolderOpen,
  CheckSquare,
  RotateCcw,
} from "lucide-react";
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
import { Panel } from "@/components/app/ui";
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
  subjects,
  collection = "",
  subject = null,
  onReviewMissed,
  onSetChange,
}: {
  cards: Flashcard[];
  allCards?: Flashcard[];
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
  const [expanded, setExpanded] = useState<string[]>([]);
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
  const destinations = flashcardCollections(allCards, subjects, today()).filter(
    (group) => group.collection,
  );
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
    <Panel title="Meus cartões" className="fc-library">
      <p className="fc-library-context">
        {collection
          ? "Adicione, revise ou organize os cartões deste conjunto."
          : "Seus conjuntos, perguntas e respostas em um só lugar."}
      </p>
      <div className="fc-library-toolbar">
        <Button onClick={() => setEditor("new")}>
          <Plus aria-hidden />
          Adicionar cartão
        </Button>
        <Button variant="outline" onClick={() => setEditor("set")}>
          <FolderPlus aria-hidden />
          Criar conjunto
        </Button>
        <Button
          variant="ghost"
          className="fc-icon-action"
          aria-label="Importar / exportar"
          title="Importar / exportar"
          aria-expanded={transfer}
          onClick={() => setTransfer((v) => !v)}
        >
          <Download aria-hidden />
        </Button>
        <Button
          variant="outline"
          className="fc-icon-action"
          aria-label="Histórico de revisões"
          title="Histórico de revisões"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((v) => !v)}
        >
          <History aria-hidden />
        </Button>
        {onReviewMissed && (
          <Button
            variant="outline"
            disabled={!missed.length}
            className="fc-review-errors"
            aria-label={`Revisar cartões errados (${missed.length})`}
            onClick={() => onReviewMissed(missed.map((card) => card.id))}
          >
            <RotateCcw aria-hidden />
            Revisar erros ({missed.length})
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
      <div className="fc-library-search">
        <Input
          aria-label="Buscar cartões"
          placeholder="Buscar pergunta, resposta ou pasta"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button variant="outline" aria-pressed={favorites} onClick={() => setFavorites((v) => !v)}>
          <Star aria-hidden />
          Somente favoritos
        </Button>
      </div>
      <p className="fc-library-count">
        {visible.length} cartões · {groups.length} {groups.length === 1 ? "conjunto" : "conjuntos"}
      </p>
      <Button
        variant="outline"
        className="fc-select-all"
        aria-label={selected.length ? "Limpar seleção" : "Selecionar cartões visíveis"}
        disabled={!visible.length}
        onClick={() => setSelectedIds(selected.length ? [] : visible.map((card) => card.id))}
      >
        <CheckSquare aria-hidden />
        {selected.length ? "Limpar seleção" : "Selecionar"}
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
      <div className="fc-collection-list">
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={`Conjunto: ${group.name}`}
            className="fc-collection-group"
          >
            <div className="fc-collection-heading">
              <FolderOpen aria-hidden />
              <div>
                <h3 className="font-semibold">{group.name}</h3>
                <p className="text-xs text-muted-foreground">
                  {group.subject !== "Sem disciplina" && group.subject !== group.name
                    ? `${group.subject} · `
                    : ""}
                  {group.cards.length} {group.cards.length === 1 ? "cartão" : "cartões"}
                </p>
              </div>
              {onSetChange && groups.length > 1 && (
                <Button
                  variant="outline"
                  aria-label={`Abrir conjunto ${group.name}`}
                  onClick={() => onSetChange(group.key)}
                >
                  Abrir
                </Button>
              )}
            </div>
            <ul className="fc-card-list">
              {group.cards.map((card) => (
                <li key={card.id} className="fc-library-row">
                  <label className="fc-row-selection">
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
                  </label>
                  <div className="fc-row-content">
                    {card.folder && (
                      <p className="text-xs text-muted-foreground">Pasta: {card.folder}</p>
                    )}
                    <p className="font-medium">{card.front}</p>
                    <p
                      className={`fc-answer-preview ${expanded.includes(card.id) ? "fc-answer-expanded" : ""}`}
                    >
                      {card.back}
                    </p>
                  </div>
                  <div className="fc-row-actions">
                    <Button
                      variant="ghost"
                      aria-label={
                        expanded.includes(card.id) ? "Recolher resposta" : "Ver resposta completa"
                      }
                      title={
                        expanded.includes(card.id) ? "Recolher resposta" : "Ver resposta completa"
                      }
                      aria-expanded={expanded.includes(card.id)}
                      onClick={() =>
                        setExpanded((ids) =>
                          ids.includes(card.id)
                            ? ids.filter((id) => id !== card.id)
                            : [...ids, card.id],
                        )
                      }
                    >
                      <Eye aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label="Editar cartão"
                      title="Editar cartão"
                      onClick={() => setEditor(card)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      variant="outline"
                      className="fc-icon-action"
                      aria-label={card.favorite ? "Remover favorito" : "Favoritar"}
                      title={card.favorite ? "Remover favorito" : "Favoritar"}
                      aria-pressed={!!card.favorite}
                      disabled={update.isPending}
                      onClick={() =>
                        update.mutate({ id: card.id, patch: { favorite: !card.favorite } })
                      }
                    >
                      <Star aria-hidden fill={card.favorite ? "currentColor" : "none"} />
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
                      <Button
                        variant="ghost"
                        aria-label="Excluir cartão"
                        title="Excluir cartão"
                        onClick={() => setDeleting(card.id)}
                      >
                        <Trash2 aria-hidden />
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
