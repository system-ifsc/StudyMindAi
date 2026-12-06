import { useRef, useState } from "react";
import { useRemove, useUpdate } from "@/hooks/use-data";
import type { Flashcard, Subject } from "@/lib/core/types";
import {
  filterFlashcards,
  flashcardHistory,
  flashcardStats,
  missedFlashcards,
} from "@/lib/core/flashcards";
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
  subjects,
  collection = "",
  subject = null,
  onReviewMissed,
}: {
  cards: Flashcard[];
  subjects: Subject[];
  collection?: string;
  subject?: string | null;
  onReviewMissed?: (ids: string[]) => void;
}) {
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
  const history = flashcardHistory(cards);
  const missed = missedFlashcards(cards);
  const stats = flashcardStats(cards);
  return (
    <Panel title="Meus cartões">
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
      {transfer && <FlashcardTransfer cards={cards} subject={subject} />}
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
      <ul className="max-h-96 space-y-3 overflow-y-auto">
        {visible.map((card) => (
          <li key={card.id} className="rounded-xl border p-3 space-y-2">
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
                onClick={() => update.mutate({ id: card.id, patch: { favorite: !card.favorite } })}
              >
                {card.favorite ? "Remover favorito" : "Favoritar"}
              </Button>
              {deleting === card.id ? (
                <>
                  <Button
                    variant="destructive"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(card.id, { onSuccess: () => setDeleting(null) })}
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
            <FlashcardSetEditor subjects={subjects} close={() => setEditor(null)} />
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
