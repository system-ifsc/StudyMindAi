import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useSave } from "@/hooks/use-data";
import { portableCardSchema } from "@/lib/core/flashcards";
import { today } from "@/lib/core/dates";
import type { Flashcard, Subject } from "@/lib/core/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/app/ui";
import { DialogFooter } from "@/components/ui/dialog";

export type FlashcardEditorHandle = { prepareClose: () => Promise<boolean> };
export function FlashcardEditor({
  card,
  subjects,
  collection,
  subject,
  close,
  ref,
}: {
  ref?: Ref<FlashcardEditorHandle>;
  card: Flashcard | null;
  subjects: Subject[];
  collection: string;
  subject: string | null;
  close: () => void;
}) {
  const [id] = useState(() => card?.id ?? crypto.randomUUID());
  const [draft, setDraft] = useState(() => ({
    front: card?.front ?? "",
    back: card?.back ?? "",
    subject_id: card?.subject_id ?? subject,
    collection: card?.collection ?? collection,
    folder: card?.folder ?? "",
    position: card?.position ?? 0,
    image_url: card?.image_url ?? null,
    audio_url: card?.audio_url ?? null,
  }));
  const lastSaved = useRef(card ? JSON.stringify(draft) : "");
  const initialDraft = useRef(JSON.stringify(draft));
  const chain = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [closing, setClosing] = useState(false);
  const [status, setStatus] = useState(
    card ? "Salvo" : "Preencha pergunta e resposta para salvar automaticamente.",
  );
  const save = useSave<typeof draft>(
    async (repo, value) => {
      const task = chain.current
        .catch(() => {})
        .then(async () => {
          if (lastSaved.current === JSON.stringify(value)) return;
          const valid = portableCardSchema.parse(value);
          const existing = await repo.get("flashcards", id);
          if (existing)
            await repo.update("flashcards", id, { ...valid, subject_id: value.subject_id });
          else
            await repo.insert("flashcards", {
              ...valid,
              id,
              subject_id: value.subject_id,
              due_date: today(),
              interval_days: 0,
              ease: 2.5,
              reps: 0,
            });
          lastSaved.current = JSON.stringify(value);
        });
      chain.current = task;
      await task;
    },
    { invalidate: ["flashcards"] },
  );
  const persist = save.mutateAsync;
  const dirty = (lastSaved.current || initialDraft.current) !== JSON.stringify(draft);
  async function prepareClose() {
    if (timer.current) clearTimeout(timer.current);
    setClosing(true);
    try {
      await chain.current.catch(() => {});
      if ((lastSaved.current || initialDraft.current) === JSON.stringify(draft)) return true;
      if (!portableCardSchema.safeParse(draft).success) {
        setStatus(
          "Há alterações não salvas. Corrija os campos ou descarte as alterações pendentes para fechar.",
        );
        return false;
      }
      setStatus("Salvando antes de fechar…");
      await persist(draft);
      return true;
    } catch (error) {
      setStatus(`Não salvo: ${(error as Error).message}. Tente salvar novamente.`);
      return false;
    } finally {
      setClosing(false);
    }
  }
  useImperativeHandle(ref, () => ({ prepareClose }));
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);
  useEffect(() => {
    if (!portableCardSchema.safeParse(draft).success || lastSaved.current === JSON.stringify(draft))
      return;
    setStatus("Alterações pendentes…");
    timer.current = setTimeout(() => {
      setStatus("Salvando…");
      void persist(draft).then(
        () => setStatus("Salvo automaticamente"),
        (e: Error) => setStatus(`Não salvo: ${e.message}. Use o botão para tentar novamente.`),
      );
    }, 1200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, persist]);
  return (
    <form
      className="max-h-[75dvh] space-y-4 overflow-y-auto px-1"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await persist(draft);
          close();
        } catch (e) {
          setStatus(`Não salvo: ${(e as Error).message}`);
        }
      }}
    >
      <fieldset disabled={closing} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="c-front">Frente (pergunta)</Label>
          <Textarea
            placeholder="Ex.: O que é fotossíntese?"
            rows={3}
            id="c-front"
            required
            maxLength={1000}
            value={draft.front}
            onChange={(e) => setDraft((d) => ({ ...d, front: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-back">Verso (resposta)</Label>
          <Textarea
            placeholder="Escreva uma resposta curta e clara…"
            rows={4}
            id="c-back"
            required
            maxLength={3000}
            value={draft.back}
            onChange={(e) => setDraft((d) => ({ ...d, back: e.target.value }))}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="c-collection">Coleção</Label>
            <p className="text-xs text-muted-foreground">
              Use o mesmo nome para cartões do mesmo assunto. Sem nome, o cartão fica em Meus
              cartões.
            </p>
            <Input
              id="c-collection"
              placeholder="Ex.: Biologia — Fotossíntese"
              maxLength={80}
              value={draft.collection}
              onChange={(e) => setDraft((d) => ({ ...d, collection: e.target.value }))}
            />
          </div>
          <div>
            <Label htmlFor="c-folder">Pasta / categoria</Label>
            <Input
              id="c-folder"
              maxLength={80}
              value={draft.folder}
              onChange={(e) => setDraft((d) => ({ ...d, folder: e.target.value }))}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="c-sub">Disciplina</Label>
          <NativeSelect
            id="c-sub"
            value={draft.subject_id ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, subject_id: e.target.value || null }))}
          >
            <option value="">Sem disciplina</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Imagem, áudio e ordem do cartão{" "}
            <span className="font-normal text-muted-foreground">(opcional)</span>
          </summary>
          <div className="mt-4 space-y-4">
            {" "}
            <div>
              <Label htmlFor="c-position">Posição na coleção</Label>
              <Input
                id="c-position"
                type="number"
                min={0}
                max={1000000}
                value={draft.position}
                onChange={(e) => setDraft((d) => ({ ...d, position: e.target.valueAsNumber }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-image">Imagem (URL HTTPS opcional)</Label>
              <Input
                id="c-image"
                type="url"
                maxLength={2000}
                value={draft.image_url ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, image_url: e.target.value || null }))}
              />
              <Label htmlFor="c-audio">Áudio (URL HTTPS opcional)</Label>
              <Input
                id="c-audio"
                type="url"
                maxLength={2000}
                value={draft.audio_url ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, audio_url: e.target.value || null }))}
              />
              <p className="text-xs text-muted-foreground">
                Use links HTTPS que permitam reprodução. Para fórmulas, escreva LaTeX entre $ e $.
              </p>
            </div>
          </div>
        </details>
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
        <DialogFooter>
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => {
                if (timer.current) clearTimeout(timer.current);
                close();
              }}
            >
              Descartar alterações pendentes
            </Button>
          )}
          <Button disabled={save.isPending || !portableCardSchema.safeParse(draft).success}>
            {card ? "Atualizar" : "Salvar"}
          </Button>
        </DialogFooter>
      </fieldset>
    </form>
  );
}
