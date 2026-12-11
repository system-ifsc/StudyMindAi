import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  Plus,
  Pencil,
  Layers,
  GraduationCap,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  CalendarDays,
  BarChart3,
  BookOpen,
  ListChecks,
  Clock,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useInsert, useRemove, useTable, useUpdate, useProfile } from "@/hooks/use-data";
import { findCourse } from "@/lib/core/courses";
import {
  ConfirmDelete,
  Empty,
  ErrorState,
  Loading,
  NativeSelect,
  Panel,
  SUBJECT_COLORS,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { formatMinutes } from "@/lib/core/dates";
import { completion } from "@/lib/core/metrics";
import type { SectionProps } from "./registry";
import "./Subjects.css";
import type { Subject } from "@/lib/core/types";

export function Subjects({ go }: SectionProps) {
  const profile = useProfile();
  const course =
    profile.data?.academic || profile.data?.education
      ? undefined
      : findCourse(profile.data?.course ?? "");
  const subjects = useTable("subjects"),
    tasks = useTable("tasks"),
    sessions = useTable("study_sessions");
  const ins = useInsert("subjects", "Disciplina criada"),
    upd = useUpdate("subjects", "Disciplina atualizada"),
    del = useRemove("subjects", ["tasks"]);
  const [edit, setEdit] = useState<Subject | "new" | null>(null);
  const [q, setQ] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all");
  const summary = completion(tasks.data ?? []);
  const studied = (sessions.data ?? []).reduce((total, session) => total + session.minutes, 0);
  const courseName =
    profile.data?.education?.course_name ?? profile.data?.academic?.identity.course ?? course?.name;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const row = { name: String(f.get("name")).trim(), color: String(f.get("color")) };
    if (!row.name) return;
    const done = { onSuccess: () => setEdit(null) };
    if (edit === "new") ins.mutate(row, done);
    else if (edit) upd.mutate({ id: edit.id, patch: row }, done);
  }
  const list = (subjects.data ?? []).filter(
    (s) =>
      s.name.toLowerCase().includes(q.toLowerCase()) &&
      (activityFilter === "all" ||
        (tasks.data ?? []).some((task) => task.subject_id === s.id && !task.done)),
  );
  return (
    <div className="subjects-page">
      <header className="subjects-hero">
        <div className="subjects-hero-icon">
          <Layers aria-hidden="true" />
        </div>
        <div>
          <h1>Disciplinas</h1>
          <p>Organize suas matérias e acompanhe seu progresso.</p>
        </div>
        <div className="subjects-hero-art" aria-hidden="true">
          <span className="subjects-art-halo" />
          <svg className="subjects-academic-art" viewBox="0 0 160 150" fill="none">
            <g
              className="subjects-art-books"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            >
              <path d="M27 109 83 91l51 18-55 22z" fill="var(--primary)" fillOpacity=".22" />
              <path d="M27 109v12l52 21 55-22v-11l-55 22z" fill="var(--card)" />
              <path d="m36 116 43 17 46-18M79 131v11" opacity=".5" />
              <path d="m23 91 55-18 52 18-55 22z" fill="var(--primary)" fillOpacity=".35" />
              <path d="M23 91v12l52 21 55-22V91l-55 22z" fill="var(--card)" />
              <path d="m32 98 43 17 46-18M75 113v11" opacity=".5" />
            </g>
            <g
              className="subjects-art-cap"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="round"
            >
              <path d="M49 50v24c18 14 42 14 60 0V50" fill="var(--primary)" fillOpacity=".2" />
              <path d="m18 44 61-24 62 24-62 25z" fill="var(--card)" />
              <path d="m18 44 61-24 62 24-62 25z" fill="var(--primary)" fillOpacity=".16" />
              <path d="m79 43 43 9v27" strokeLinecap="round" />
              <path className="subjects-art-tassel" d="m122 77-5 14h10z" fill="currentColor" />
              <ellipse cx="79" cy="43" rx="5" ry="2.5" fill="currentColor" stroke="none" />
            </g>
            <g
              className="subjects-art-sparkles"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M22 67v10m-5-5h10M137 21v10m-5-5h10M146 91v6m-3-3h6" />
            </g>
          </svg>
        </div>
      </header>
      <Button variant="ghost" className="subjects-back" onClick={() => go("painel")}>
        <ArrowLeft className="size-4" />
        Voltar ao painel
      </Button>
      <div className="subjects-course">
        <div className="subjects-course-label">
          <GraduationCap className="size-5 text-primary" />
          <span>
            {courseName ?? "Seu percurso de estudos"}
            {profile.data?.education &&
              ` · ${profile.data.education.year}º ${profile.data.education.level === "technical" ? "semestre" : "ano"}`}
          </span>
        </div>
        <Button variant="outline" asChild>
          <Link to="/onboarding">
            <RefreshCw className="size-4" />
            Alterar curso ou ano
          </Link>
        </Button>
      </div>
      {course && (
        <Panel title={course.name}>
          <p className="mb-3 text-sm text-muted-foreground">
            Adicione as disciplinas que você cursa.
          </p>
          <div className="flex flex-wrap gap-2">
            {course.subjects.map((name) => (
              <Button
                key={name}
                variant="outline"
                disabled={
                  subjects.isLoading ||
                  !!subjects.error ||
                  ins.isPending ||
                  subjects.data?.some((subject) => subject.name === name)
                }
                onClick={() => ins.mutate({ name, color: "teal" })}
              >
                <Plus className="size-4" aria-hidden />
                {name}
              </Button>
            ))}
          </div>
        </Panel>
      )}
      {profile.data?.education?.level === "technical" && !profile.data.academic && (
        <section className="subjects-semester">
          <CalendarDays className="subjects-semester-icon" aria-hidden="true" />
          <div>
            <h2>Semestre {profile.data.education.year}</h2>
            <p>
              Importe e confirme o PPC em Configurações para carregar as disciplinas deste semestre.
            </p>
            <Button variant="link" className="h-auto p-0 mt-2" onClick={() => go("configuracoes")}>
              Abrir configurações <ArrowRight className="size-4" />
            </Button>
          </div>
          <CalendarDays className="subjects-semester-art" aria-hidden="true" />
        </section>
      )}
      <section className="subjects-overview" aria-label="Visão geral do semestre">
        <div className="subjects-section-title">
          <h2>
            <BarChart3 aria-hidden="true" />
            Visão geral do semestre
          </h2>
          <Button variant="link" onClick={() => go("desempenho")}>
            Ver estatísticas <ArrowRight className="size-4" />
          </Button>
        </div>
        {tasks.isLoading || sessions.isLoading || subjects.isLoading ? (
          <Loading rows={1} />
        ) : tasks.error || sessions.error || subjects.error ? (
          <ErrorState
            error={(tasks.error ?? sessions.error ?? subjects.error)!}
            retry={() => {
              void tasks.refetch();
              void sessions.refetch();
              void subjects.refetch();
            }}
          />
        ) : (
          <div className="subjects-stats">
            <div className="subjects-stat">
              <BookOpen aria-hidden="true" />
              <strong>{subjects.data?.length ?? 0}</strong>
              <span>Disciplinas</span>
            </div>
            <div className="subjects-stat">
              <ListChecks aria-hidden="true" />
              <strong>{summary.total}</strong>
              <span>Atividades</span>
            </div>
            <div className="subjects-stat">
              <Clock aria-hidden="true" />
              <strong>{formatMinutes(studied)}</strong>
              <span>Estudados</span>
            </div>
            <div className="subjects-progress">
              <div
                className="subjects-ring"
                style={{
                  background: `conic-gradient(var(--primary) ${summary.pct}%, var(--muted) 0)`,
                }}
              >
                <strong>{summary.pct}%</strong>
              </div>
              <span>Progresso geral</span>
            </div>
          </div>
        )}
      </section>
      <div className="subjects-section-title subjects-list-title">
        <h2>
          <Layers aria-hidden="true" />
          Minhas disciplinas
        </h2>
        <Button onClick={() => setEdit("new")}>
          <Plus className="size-4" aria-hidden />
          Nova disciplina
        </Button>
      </div>
      <div className="subjects-search">
        <div>
          <Search aria-hidden="true" />
          <Input
            placeholder="Buscar disciplina…"
            aria-label="Buscar disciplina"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label="Filtrar disciplinas"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
        >
          <SlidersHorizontal className="size-5" />
        </Button>
      </div>
      {showFilters && (
        <div className="mb-4">
          <Label htmlFor="subject-filter">Exibir disciplinas</Label>
          <NativeSelect
            id="subject-filter"
            value={activityFilter}
            onChange={(e) => setActivityFilter(e.target.value)}
          >
            <option value="all">Todas as disciplinas</option>
            <option value="pending">Com atividades pendentes</option>
          </NativeSelect>
        </div>
      )}
      {subjects.isLoading ? (
        <Loading />
      ) : subjects.error ? (
        <ErrorState error={subjects.error} retry={subjects.refetch} />
      ) : list.length === 0 ? (
        <Empty
          title={q ? "Nenhuma disciplina encontrada" : "Nenhuma disciplina ainda"}
          text="Crie a primeira para organizar seus estudos."
          action={!q && <Button onClick={() => setEdit("new")}>Criar disciplina</Button>}
        />
      ) : (
        <div className="subjects-list">
          {list.map((s) => {
            const ts = (tasks.data ?? []).filter((t) => t.subject_id === s.id);
            const min = (sessions.data ?? [])
              .filter((x) => x.subject_id === s.id)
              .reduce((n, x) => n + x.minutes, 0);
            return (
              <article key={s.id} className="subject-row">
                <span
                  className={`subject-accent ${SUBJECT_COLORS[s.color] ?? "bg-primary"}`}
                  aria-hidden="true"
                />
                <div className="subject-icon">
                  <BookOpen aria-hidden="true" />
                </div>
                <div className="subject-content">
                  <h3>{s.name}</h3>
                  <p>{courseName ?? "Disciplina"}</p>
                  <div className="subject-progress-line">
                    <div
                      className="subject-track"
                      role="progressbar"
                      aria-label={`Progresso de ${s.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={completion(ts).pct}
                    >
                      <span
                        className={SUBJECT_COLORS[s.color] ?? "bg-primary"}
                        style={{ width: `${completion(ts).pct}%` }}
                      />
                    </div>
                    <span>
                      {completion(ts).done}/{ts.length} atividades
                    </span>
                  </div>
                  <p className="subject-time">{formatMinutes(min)} estudados</p>
                </div>
                <span className="subject-percent">{completion(ts).pct}%</span>
                <div className="subject-actions">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Editar ${s.name}`}
                    onClick={() => setEdit(s)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <ConfirmDelete what={s.name} onConfirm={() => del.mutate(s.id)} />
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Dialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edit === "new" ? "Nova disciplina" : "Editar disciplina"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4" key={edit === "new" ? "new" : edit?.id}>
            <div className="space-y-1.5">
              <Label htmlFor="s-name">Nome</Label>
              <Input
                id="s-name"
                name="name"
                required
                maxLength={100}
                defaultValue={edit && edit !== "new" ? edit.name : ""}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-color">Cor</Label>
              <NativeSelect
                id="s-color"
                name="color"
                defaultValue={edit && edit !== "new" ? edit.color : "indigo"}
              >
                {Object.keys(SUBJECT_COLORS).map((c) => (
                  <option key={c} value={c}>
                    {
                      {
                        indigo: "Verde IFSC",
                        violet: "Vermelho IFSC",
                        teal: "Verde-água",
                        amber: "Âmbar",
                        rose: "Rosa",
                      }[c]
                    }
                  </option>
                ))}
              </NativeSelect>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={ins.isPending || upd.isPending}>
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
