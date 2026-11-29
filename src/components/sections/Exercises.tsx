import { WorkspaceTabs, WorkspaceStats, StudyProgress } from "@/components/app/StudyWorkspace";
import { wrongQuestionIds, studyProgress } from "@/lib/core/study-workspace";
import { MarkdownContent } from "@/components/app/MarkdownContent";
import { ErrorNotebook } from "./ErrorNotebook";
import { StudyTools } from "./StudyTools";
import { SavedQuizzes } from "./SavedQuizzes";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { useSave, useTable, useProfile } from "@/hooks/use-data";
import { educationQuestions, selectedEducationCourse } from "@/lib/core/education";
import { NativeSelect, PageHeader, Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  QUESTIONS,
  selectPracticeQuestions,
  selectAdaptiveQuestions,
  type Question,
} from "@/lib/core/questions";
import { quizStats } from "@/lib/core/metrics";
import { cn } from "@/lib/utils";

export function Exercises() {
  const profile = useProfile();
  const course = selectedEducationCourse(profile.data);
  const courseQuestions = educationQuestions(QUESTIONS, profile.data);
  const topics = [...new Set(courseQuestions.map((question) => question.topic))];
  const answers = useTable("quiz_answers");
  const [pendingAnswer, setPendingAnswer] = useState<import("@/lib/core/types").QuizAnswer | null>(
    null,
  );
  const ins = useSave<import("@/lib/core/types").QuizAnswer>(
    async (repo, row) => {
      if (!(await repo.get("quiz_answers", row.id))) await repo.insert("quiz_answers", row);
    },
    { invalidate: ["quiz_answers"] },
  );
  function persistAnswer(row: import("@/lib/core/types").QuizAnswer) {
    ins.mutate(row, {
      onSuccess: () => {
        if (row.correct) setScore((s) => s + 1);
        setPendingAnswer(null);
      },
    });
  }
  const [tab, setTab] = useState<"practice" | "ai" | "history">("practice");
  const [mode, setMode] = useState<"practice" | "exam">("practice");
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [hint, setHint] = useState(false);
  const [roundAnswers, setRoundAnswers] = useState<Record<string, number>>({});
  const wrong = wrongQuestionIds(answers.data ?? []);
  const [adaptive, setAdaptive] = useState(false);
  const [topic, setTopic] = useState("all");
  const [quiz, setQuiz] = useState<Question[] | null>(null);
  const [idx, setIdx] = useState(0),
    [picked, setPicked] = useState<number | null>(null),
    [score, setScore] = useState(0);
  const overall = quizStats(answers.data ?? []);
  const pool = courseQuestions.filter(
    (q) => (topic === "all" || q.topic === topic) && (!onlyWrong || wrong.has(q.id)),
  );

  function start() {
    setQuiz(
      (adaptive ? selectAdaptiveQuestions : selectPracticeQuestions)(pool, answers.data ?? [], 10),
    );
    setIdx(0);
    setHint(false);
    setRoundAnswers({});
    setPicked(null);
    setScore(0);
  }
  function answer(i: number) {
    if (!quiz || picked !== null) return;
    const q = quiz[idx];
    if (!q) return;
    setPicked(i);
    setRoundAnswers((previous) => ({ ...previous, [q.id]: i }));
    const correct = i === q.correct;
    const row = {
      id: crypto.randomUUID(),
      question_id: q.id,
      topic: q.topic,
      correct,
      answered_at: new Date().toISOString(),
    };
    setPendingAnswer(row);
    persistAnswer(row);
  }
  const q = quiz?.[idx];
  const finished = quiz && idx >= quiz.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exercícios"
        actions={
          quiz ? (
            <Button variant="outline" disabled={!!pendingAnswer} onClick={() => setQuiz(null)}>
              <ArrowLeft aria-hidden /> Voltar aos temas
            </Button>
          ) : undefined
        }
      />
      {!quiz && (
        <>
          <WorkspaceStats
            items={[
              { label: "Respostas registradas", value: overall.total },
              { label: "Aproveitamento", value: `${overall.pct}%` },
              { label: "Para tentar de novo", value: wrong.size },
            ]}
          />
          <WorkspaceTabs
            label="Ferramentas de exercícios"
            value={tab}
            onChange={setTab}
            items={[
              { value: "practice", label: "Praticar" },
              { value: "ai", label: "Criar com IA" },
              { value: "history", label: "Histórico e erros" },
            ]}
          />
        </>
      )}
      {!quiz && tab === "practice" && (
        <Panel title="Prepare sua rodada">
          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            {(["practice", "exam"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={`rounded-xl border p-4 text-left ${mode === value ? "border-primary bg-primary/5" : "hover:bg-accent"}`}
              >
                <span className="block font-medium">
                  {value === "practice" ? "Modo prática" : "Modo simulado"}
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {value === "practice"
                    ? "Correção e explicação após cada resposta."
                    : "Gabarito e explicações ao terminar a rodada."}
                </span>
              </button>
            ))}
          </div>
          <p className="mb-4 text-xs text-muted-foreground">
            Banco complementar de fundamentos · {courseQuestions.length} questões fixas comentadas.
            A dificuldade deste banco não possui classificação editorial.
          </p>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="ex-course">Curso</Label>
              <p id="ex-course" className="text-sm font-medium">
                {course || "Configure seu curso no perfil"}
              </p>
            </div>
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="ex-topic">Tema</Label>
              <NativeSelect id="ex-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                <option value="all">Todos os temas</option>
                {topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </NativeSelect>
            </div>
            <Button
              onClick={start}
              size="lg"
              disabled={answers.isLoading || !!answers.error || ins.isPending || !pool.length}
            >
              Começar ({Math.min(10, pool.length)} questões)
            </Button>
          </div>
          {answers.error && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              Não foi possível carregar seu histórico.{" "}
              <button className="underline" onClick={() => answers.refetch()}>
                Tentar novamente
              </button>
            </p>
          )}
          <details className="mt-4 rounded-xl border p-3">
            <summary className="cursor-pointer text-sm font-medium">Personalizar a rodada</summary>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={onlyWrong}
                onChange={(e) => setOnlyWrong(e.target.checked)}
              />
              Refazer questões erradas
            </label>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={adaptive}
                onChange={(e) => setAdaptive(e.target.checked)}
              />
              Priorizar temas com dificuldades (adaptação determinística)
            </label>
            <p className="mt-3 text-xs text-muted-foreground">
              {adaptive &&
                "Prioriza menor acerto por tema com pelo menos três respostas registradas. "}
              A rodada prioriza questões menos praticadas e, em empate, as respondidas há mais
              tempo.
            </p>
          </details>
          <p className="mt-4 text-sm text-muted-foreground">
            Resultado acumulado:{" "}
            {overall.total
              ? `${overall.correct} acertos em ${overall.total} respostas (${overall.pct}%)`
              : "nenhuma resposta ainda"}
            .
          </p>
        </Panel>
      )}
      {q && !finished && (
        <Panel
          title={`Questão ${idx + 1} de ${quiz!.length}`}
          action={<span className="text-sm text-muted-foreground">{q.topic}</span>}
        >
          <div className="mb-6 space-y-3">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>
                {mode === "exam" ? "Simulado · correção ao final" : "Prática · feedback imediato"}
              </span>
              <span>
                {idx + 1} / {quiz!.length}
              </span>
            </div>
            <StudyProgress
              value={studyProgress(idx, quiz!.length)}
              label="Progresso dos exercícios"
            />
          </div>
          <div className="mb-6 text-lg leading-relaxed">
            <MarkdownContent content={q.q} />
          </div>
          <div className="grid gap-2" role="radiogroup" aria-label="Alternativas">
            {q.opts.map((o, i) => (
              <label
                key={i}
                className={cn(
                  "min-h-16 flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-within:ring-2 focus-within:ring-primary",
                  picked === null && "cursor-pointer hover:bg-accent",
                  mode === "practice" &&
                    picked !== null &&
                    i === q.correct &&
                    "border-success bg-success/10",
                  mode === "practice" &&
                    picked === i &&
                    i !== q.correct &&
                    "border-destructive bg-destructive/10",
                )}
              >
                <input
                  type="radio"
                  name="exercise-answer"
                  className="size-4 shrink-0 accent-primary"
                  checked={picked === i}
                  disabled={picked !== null}
                  onChange={() => answer(i)}
                />
                <span className="flex-1">
                  <span className="mr-2 font-semibold text-muted-foreground">
                    {String.fromCharCode(65 + i)})
                  </span>
                  <MarkdownContent content={o} inline />
                </span>
                {mode === "practice" && picked !== null && i === q.correct && (
                  <CheckCircle2 className="size-4 text-success" aria-label="Correta" />
                )}
                {mode === "practice" && picked === i && i !== q.correct && (
                  <XCircle className="size-4 text-destructive" aria-label="Sua resposta" />
                )}
              </label>
            ))}
          </div>
          {mode === "practice" && picked === null && (
            <div className="mt-4">
              <Button variant="ghost" onClick={() => setHint(!hint)} aria-expanded={hint}>
                Preciso de uma dica
              </Button>
              {hint && (
                <p className="mt-2 rounded-xl bg-muted/30 p-4 text-sm">
                  Identifique o conceito central de {q.topic}. Elimine alternativas que contradizem
                  o enunciado e compare as restantes com suas anotações.
                </p>
              )}
            </div>
          )}
          {mode === "practice" && picked !== null && (
            <div role="status" className="mt-4 rounded-xl bg-surface p-4 text-sm">
              <strong>{picked === q.correct ? "Correto!" : "Não foi dessa vez."}</strong> {q.why}
            </div>
          )}
          {pendingAnswer && (
            <div role="status" className="mt-4 space-y-2 text-sm">
              <p>
                {ins.isPending
                  ? "Salvando resposta…"
                  : "A resposta ainda não foi salva. Tente novamente para continuar."}
              </p>
              {ins.isError && (
                <Button variant="outline" onClick={() => persistAnswer(pendingAnswer)}>
                  Tentar salvar resposta
                </Button>
              )}
            </div>
          )}
          {picked !== null && (
            <Button
              disabled={!!pendingAnswer}
              className="mt-4"
              onClick={() => {
                setIdx(idx + 1);
                setPicked(null);
                setHint(false);
              }}
            >
              {idx + 1 < quiz!.length ? "Próxima" : "Ver resultado"}
            </Button>
          )}
        </Panel>
      )}
      {finished && (
        <Panel title="Resultado da rodada">
          <p className="font-display text-5xl font-semibold">
            {score}/{quiz!.length}
          </p>
          <p className="mt-2 text-muted-foreground">
            {Math.round((score / quiz!.length) * 100)}% de acertos nesta rodada.
          </p>
          {mode === "exam" && (
            <ul className="mt-6 divide-y">
              {quiz!.map((item) => (
                <li key={item.id} className="space-y-2 py-4">
                  <p className="font-medium">{item.q}</p>
                  <p className="text-sm">
                    {roundAnswers[item.id] === item.correct ? "Correto" : "Revisar"} · Gabarito:{" "}
                    {item.opts[item.correct]}
                  </p>
                  <p className="text-sm text-muted-foreground">{item.why}</p>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={start}>Nova rodada</Button>
            <Button variant="outline" onClick={() => setQuiz(null)}>
              Trocar tema
            </Button>
          </div>
        </Panel>
      )}
      {!quiz && tab === "history" && (
        <>
          <ErrorNotebook />
          <SavedQuizzes />
        </>
      )}
      {!quiz && tab === "ai" && (
        <StudyTools initialAction="quiz" allowed={["quiz", "exam", "enem", "essay"]} />
      )}
    </div>
  );
}
