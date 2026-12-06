import { useState } from "react";
import { useSave } from "@/hooks/use-data";
import { portableCardSchema } from "@/lib/core/flashcards";
import { today } from "@/lib/core/dates";
import type { Subject } from "@/lib/core/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/app/ui";
import { MarkdownContent } from "@/components/app/MarkdownContent";

const newCard = () => ({ id: crypto.randomUUID(), front: "", back: "" });
export function FlashcardSetEditor({
  subjects,
  close,
}: {
  subjects: Subject[];
  close: (ids?: string[], key?: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [rows, setRows] = useState(() => [newCard()]);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const save = useSave<void>(
    async (repo) => {
      for (const [position, row] of rows.entries()) {
        const valid = portableCardSchema.parse({ ...row, collection: title, position });
        // Stable draft IDs make retrying a partially saved set safe.
        if (await repo.get("flashcards", row.id)) {
          await repo.update("flashcards", row.id, { ...valid, subject_id: subject || null });
        } else
          await repo.insert("flashcards", {
            ...valid,
            id: row.id,
            subject_id: subject || null,
            due_date: today(),
            interval_days: 0,
            ease: 2.5,
            reps: 0,
          });
      }
    },
    { invalidate: ["flashcards"], success: "Conjunto salvo" },
  );
  const valid = !!title.trim() && rows.every((row) => portableCardSchema.safeParse(row).success);
  return (
    <form
      className="max-h-[75dvh] space-y-4 overflow-y-auto px-1"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        if (!preview) {
          setPreview(true);
          return;
        }
        try {
          await save.mutateAsync();
          close(
            rows.map((row) => row.id),
            JSON.stringify([subject || null, title.trim()]),
          );
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="set-title">Título do conjunto</Label>
        <Input
          id="set-title"
          required
          maxLength={80}
          value={title}
          disabled={preview}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="set-subject">Disciplina do conjunto</Label>
        <NativeSelect
          id="set-subject"
          value={subject}
          disabled={preview}
          onChange={(e) => setSubject(e.target.value)}
        >
          <option value="">Sem disciplina</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <p className="text-sm text-muted-foreground">
        {preview
          ? "Confira o conteúdo antes de confirmar. O conjunto é privado."
          : "Adicione perguntas e respostas. Nada é salvo antes da sua confirmação."}
      </p>
      {rows.map((row, i) => (
        <section
          key={row.id}
          className="space-y-3 rounded-2xl border p-4"
          aria-label={`Cartão ${i + 1}`}
        >
          <p className="text-sm font-medium">Cartão {i + 1}</p>
          {preview ? (
            <>
              <MarkdownContent content={row.front} />
              <MarkdownContent content={row.back} />
            </>
          ) : (
            <>
              <Label htmlFor={`front-${row.id}`}>Pergunta {i + 1}</Label>
              <Textarea
                id={`front-${row.id}`}
                required
                maxLength={1000}
                value={row.front}
                onChange={(e) =>
                  setRows((all) =>
                    all.map((r) => (r.id === row.id ? { ...r, front: e.target.value } : r)),
                  )
                }
              />
              <Label htmlFor={`back-${row.id}`}>Resposta {i + 1}</Label>
              <Textarea
                id={`back-${row.id}`}
                required
                maxLength={3000}
                value={row.back}
                onChange={(e) =>
                  setRows((all) =>
                    all.map((r) => (r.id === row.id ? { ...r, back: e.target.value } : r)),
                  )
                }
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={i === 0}
                  onClick={() =>
                    setRows((all) => {
                      const next = [...all];
                      [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                      return next;
                    })
                  }
                >
                  Mover para cima
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={rows.length === 1}
                  onClick={() => setRows((all) => all.filter((r) => r.id !== row.id))}
                >
                  Remover
                </Button>
              </div>
            </>
          )}
        </section>
      ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error} Tente salvar novamente.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {preview ? (
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => setPreview(false)}
          >
            Voltar à edição
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={rows.length >= 500}
            onClick={() => setRows((all) => [...all, newCard()])}
          >
            Adicionar cartão
          </Button>
        )}
        <Button disabled={!valid || save.isPending}>
          {save.isPending
            ? "Salvando…"
            : preview
              ? "Confirmar e salvar conjunto"
              : "Pré-visualizar conjunto"}
        </Button>
      </div>
    </form>
  );
}
