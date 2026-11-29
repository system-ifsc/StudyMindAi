import { WorkspaceStats, WorkspaceTabs, StudyProgress } from "@/components/app/StudyWorkspace";
import { reviewWithHistory, studyProgress } from "@/lib/core/study-workspace";
import { MarkdownContent } from "@/components/app/MarkdownContent";
import { MatchingGame } from "./MatchingGame";
import { StudyTools } from "./StudyTools";
import { useState, type FormEvent } from "react";
import { Pencil, Plus, RotateCcw } from "lucide-react";
import { useInsert, useRemove, useTable, useUpdate } from "@/hooks/use-data";
import {
  ConfirmDelete,
  Empty,
  ErrorState,
  Loading,
  NativeSelect,
  PageHeader,
  Panel,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBR, today, formatCount } from "@/lib/core/dates";
import { review, type Grade } from "@/lib/core/srs";
import { dueCards } from "@/lib/core/metrics";
import type { Flashcard } from "@/lib/core/types";

export function Flashcards() {
  const cards = useTable("flashcards"),
    subjects = useTable("subjects");
  const ins = useInsert("flashcards", "Cartão criado"),
    upd = useUpdate("flashcards"),
    del = useRemove("flashcards");
  const [open, setOpen] = useState(false),
    [flipped, setFlipped] = useState(false);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [filterSubject, setFilterSubject] = useState("all");
  const [tab, setTab] = useState<"review" | "collection" | "ai" | "history">("review");
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [sessionDone, setSessionDone] = useState(0);
  const [reviewedWrongIds, setReviewedWrongIds] = useState<string[]>([]);
  const t = today();
  const visible = (cards.data ?? []).filter(
    (c) =>
      filterSubject === "all" ||
      (filterSubject === "none" ? !c.subject_id : c.subject_id === filterSubject),
  );
  const due = onlyWrong
    ? visible.filter((c) => c.reviews?.at(-1)?.grade === 0 && !reviewedWrongIds.includes(c.id))
    : dueCards(visible, t);
  const history = visible
    .flatMap((c) =>
      (c.reviews ?? []).map((r, index) => ({ ...r, front: c.front, id: `${c.id}-${index}` })),
    )
    .sort((a, b) => b.on.localeCompare(a.on));
  const card = due[0];

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const row = {
      front: String(f.get("front")).trim(),
      back: String(f.get("back")).trim(),
      subject_id: String(f.get("subject")) || null,
    };
    if (editingCard) {
      upd.mutate(
        { id: editingCard.id, patch: row },
        {
          onSuccess: () => {
            setOpen(false);
            setEditingCard(null);
          },
        },
      );
    } else {
      ins.mutate(
        { ...row, due_date: t, interval_days: 0, ease: 2.5, reps: 0 },
        { onSuccess: () => setOpen(false) },
      );
    }
  }
  function grade(g: Grade) {
    if (!card) return;
    upd.mutate(
      { id: card.id, patch: reviewWithHistory(card, g, t) },
      {
        onSuccess: () => {
          setFlipped(false);
          setSessionDone((n) => n + 1);
          setReviewedWrongIds((ids) => [...ids, card.id]);
        },
      },
    );
  }
  return (
    <div className="space-y-6">
      <PageHeader
        title="Flashcards"
        actions={
          <Button
            onClick={() => {
              setEditingCard(null);
              setOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            Novo cartão
          </Button>
        }
      />
      <WorkspaceStats
        items={[
          { label: "Cartões no conjunto", value: visible.length },
          { label: "Para revisar", value: due.length },
          { label: "Revisados na sessão", value: sessionDone },
        ]}
      />
      <WorkspaceTabs
        label="Ferramentas de flashcards"
        value={tab}
        onChange={setTab}
        items={[
          { value: "review", label: "Revisar" },
          { value: "collection", label: "Meus conjuntos" },
          { value: "ai", label: "Criar com IA" },
          { value: "history", label: "Histórico" },
        ]}
      />
      {cards.isLoading ? (
        <Loading />
      ) : cards.error ? (
        <ErrorState error={cards.error} retry={cards.refetch} />
      ) : (
        <>
          <div className="max-w-sm space-y-1.5">
            <label htmlFor="fc-subject" className="text-sm font-medium">
              Filtrar por disciplina
            </label>
            <NativeSelect
              id="fc-subject"
              value={filterSubject}
              onChange={(e) => {
                setFilterSubject(e.target.value);
                setFlipped(false);
                setSessionDone(0);
                setReviewedWrongIds([]);
              }}
            >
              <option value="all">Todas as disciplinas</option>
              <option value="none">Sem disciplina</option>
              {subjects.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          {tab === "review" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Revisão espaçada · agendamento determinístico
                </p>
                <Button
                  variant={onlyWrong ? "secondary" : "outline"}
                  aria-pressed={onlyWrong}
                  onClick={() => {
                    setOnlyWrong(!onlyWrong);
                    setFlipped(false);
                    setSessionDone(0);
                    setReviewedWrongIds([]);
                  }}
                >
                  Revisar cartões errados
                </Button>
              </div>
              <StudyProgress
                value={studyProgress(sessionDone, sessionDone + due.length)}
                label="Progresso da revisão"
              />
              <Panel title={`Revisão de hoje · ${due.length} pendente(s)`}>
                {!card ? (
                  <Empty
                    title="Tudo revisado por hoje"
                    text="Volte amanhã ou crie novos cartões."
                  />
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setFlipped(!flipped)}
                      className="study-flip min-h-64 w-full max-w-2xl rounded-2xl border border-primary/20 bg-surface p-6 text-center text-xl shadow-card sm:min-h-80 sm:p-10"
                      aria-pressed={flipped}
                      aria-label={flipped ? "Mostrar pergunta" : "Mostrar resposta"}
                    >
                      <span key={`${card.id}-${flipped}`} className="study-flip-content block">
                        <span className="mb-6 block text-xs uppercase tracking-wider text-muted-foreground">
                          {flipped ? "Resposta" : "Pergunta"}
                        </span>
                        <MarkdownContent content={flipped ? card.back : card.front} inline />
                        <span className="mt-8 block text-xs text-muted-foreground">
                          Toque no cartão para{" "}
                          {flipped ? "voltar à pergunta" : "revelar a resposta"}
                        </span>
                      </span>
                    </button>
                    {!flipped ? (
                      <Button variant="outline" onClick={() => setFlipped(true)}>
                        <RotateCcw className="size-4" aria-hidden />
                        Mostrar resposta
                      </Button>
                    ) : (
                      <div
                        className="flex flex-wrap justify-center gap-2"
                        role="group"
                        aria-label="Como foi lembrar?"
                      >
                        <Button
                          variant="destructive"
                          aria-label="Errei"
                          title={`Próxima revisão: ${formatBR(review(card, 0, t).due_date)}`}
                          onClick={() => grade(0)}
                          disabled={upd.isPending}
                        >
                          Errei
                          <span className="ml-1 text-xs" aria-hidden>
                            · {formatCount(review(card, 0, t).interval_days, "dia", "dias")}
                          </span>
                        </Button>
                        <Button
                          variant="outline"
                          aria-label="Difícil"
                          title={`Próxima revisão: ${formatBR(review(card, 1, t).due_date)}`}
                          onClick={() => grade(1)}
                          disabled={upd.isPending}
                        >
                          Difícil
                          <span className="ml-1 text-xs" aria-hidden>
                            · {formatCount(review(card, 1, t).interval_days, "dia", "dias")}
                          </span>
                        </Button>
                        <Button
                          variant="secondary"
                          aria-label="Bom"
                          title={`Próxima revisão: ${formatBR(review(card, 2, t).due_date)}`}
                          onClick={() => grade(2)}
                          disabled={upd.isPending}
                        >
                          Bom
                          <span className="ml-1 text-xs" aria-hidden>
                            · {formatCount(review(card, 2, t).interval_days, "dia", "dias")}
                          </span>
                        </Button>
                        <Button
                          aria-label="Fácil"
                          title={`Próxima revisão: ${formatBR(review(card, 3, t).due_date)}`}
                          onClick={() => grade(3)}
                          disabled={upd.isPending}
                        >
                          Fácil
                          <span className="ml-1 text-xs" aria-hidden>
                            · {formatCount(review(card, 3, t).interval_days, "dia", "dias")}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            </>
          )}
          {tab === "collection" && (
            <>
              <div
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
                aria-label="Conjuntos por disciplina"
              >
                {[
                  ...(subjects.data ?? []).map((subject) => ({
                    id: subject.id,
                    name: subject.name,
                  })),
                  { id: "none", name: "Sem disciplina" },
                ].map((subject) => {
                  const set = (cards.data ?? []).filter((c) =>
                    subject.id === "none" ? !c.subject_id : c.subject_id === subject.id,
                  );
                  return (
                    <button
                      type="button"
                      key={subject.id}
                      className="rounded-2xl border bg-card p-5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                      onClick={() => {
                        setFilterSubject(subject.id);
                        setSessionDone(0);
                        setReviewedWrongIds([]);
                        setFlipped(false);
                        setTab("review");
                      }}
                    >
                      <span className="block font-semibold">{subject.name}</span>
                      <span className="mt-2 block text-sm text-muted-foreground">
                        {set.length} cartões · {dueCards(set, t).length} para revisar
                      </span>
                    </button>
                  );
                })}
              </div>
              <MatchingGame key={filterSubject} cards={visible} />
              <Panel title={`Cartões visíveis (${visible.length})`}>
                {visible.length === 0 ? (
                  <Empty
                    title="Nenhum cartão"
                    action={<Button onClick={() => setOpen(true)}>Criar cartão</Button>}
                  />
                ) : (
                  <ul className="divide-y">
                    {visible.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{c.front}</span>
                          <span className="text-xs text-muted-foreground">
                            Próxima revisão {formatBR(c.due_date)} · intervalo {c.interval_days}{" "}
                            dia(s)
                          </span>
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Editar ${c.front}`}
                          onClick={() => {
                            setEditingCard(c);
                            setOpen(true);
                          }}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </Button>
                        <ConfirmDelete
                          what={c.front.slice(0, 40)}
                          onConfirm={() => del.mutate(c.id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
          {tab === "history" && (
            <Panel title="Histórico de revisões">
              {history.length ? (
                <ul className="divide-y">
                  {history.slice(0, 100).map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                    >
                      <span className="max-w-lg truncate">{r.front}</span>
                      <span className="text-muted-foreground">
                        {formatBR(r.on)} · {["Errei", "Difícil", "Bom", "Fácil"][r.grade]}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  title="Sua primeira revisão começa aqui"
                  text="As próximas avaliações serão registradas. Cartões antigos conservam seu agendamento."
                />
              )}
            </Panel>
          )}
        </>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCard ? "Editar cartão" : "Novo cartão"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="c-front">Frente (pergunta)</Label>
              <Textarea
                id="c-front"
                name="front"
                required
                maxLength={1000}
                defaultValue={editingCard?.front}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-back">Verso (resposta)</Label>
              <Textarea
                id="c-back"
                name="back"
                required
                maxLength={3000}
                defaultValue={editingCard?.back}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-sub">Disciplina</Label>
              <NativeSelect
                id="c-sub"
                name="subject"
                defaultValue={
                  editingCard?.subject_id ??
                  (filterSubject !== "all" && filterSubject !== "none" ? filterSubject : "")
                }
              >
                <option value="">Sem disciplina</option>
                {subjects.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={ins.isPending || upd.isPending}>
                {editingCard ? "Atualizar" : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {tab === "ai" && <StudyTools initialAction="flashcards" allowed={["flashcards"]} />}
    </div>
  );
}
