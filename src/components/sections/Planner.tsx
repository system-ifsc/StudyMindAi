import { planningScenario } from "@/lib/core/planner";
import { ExamSprint } from "./ExamSprint";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Cpu,
  Flame,
  Info,
  Pencil,
  SlidersHorizontal,
  Target,
  AlertTriangle,
} from "lucide-react";
import { useProfile, useTable } from "@/hooks/use-data";
import { Empty, ErrorState, Loading, Panel } from "@/components/app/ui";
import { completion, streak } from "@/lib/core/metrics";
import { weekdayIndex } from "@/lib/core/dates";
import "./Planner.css";
import { formatBR, formatMinutes, today, WEEKDAYS_SHORT } from "@/lib/core/dates";
import { buildAdaptivePlan } from "@/lib/core/adaptive-plan";
import type { SectionProps } from "./registry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Planner({ go }: SectionProps) {
  const [horizon, setHorizon] = useState(14);
  const [minBlock, setMinBlock] = useState(15);
  const [unavailableDays, setUnavailableDays] = useState(0);
  const [minutesToday, setMinutesToday] = useState<number | null>(null);
  const [loadedOwner, setLoadedOwner] = useState<string | null>(null);
  const subjects = useTable("subjects"),
    answers = useTable("quiz_answers"),
    sessions = useTable("study_sessions"),
    tasks = useTable("tasks"),
    profile = useProfile();
  useEffect(() => {
    const id = profile.data?.id;
    setLoadedOwner(null);
    if (!id) return;
    try {
      const saved = localStorage.getItem(`studymind-planner-${id}`);
      if (!saved) return;
      const value = JSON.parse(saved) as { horizon?: number; minBlock?: number };
      if (typeof value.horizon === "number") setHorizon(Math.max(1, Math.min(28, value.horizon)));
      if (typeof value.minBlock === "number")
        setMinBlock(Math.max(5, Math.min(60, value.minBlock)));
    } catch {
      // Preferências locais são opcionais.
    } finally {
      setLoadedOwner(id);
    }
  }, [profile.data?.id]);
  useEffect(() => {
    const id = profile.data?.id;
    if (!id || loadedOwner !== id) return;
    try {
      localStorage.setItem(`studymind-planner-${id}`, JSON.stringify({ horizon, minBlock }));
    } catch {
      // O navegador pode bloquear armazenamento local.
    }
  }, [profile.data?.id, loadedOwner, horizon, minBlock]);
  if ([tasks, profile, subjects, answers, sessions].some((q) => q.isLoading)) return <Loading />;
  const error = [tasks, profile, subjects, answers, sessions].find((q) => q.error)?.error;
  if (error) return <ErrorState error={error} />;
  const t = today(),
    p = profile.data!;
  const { blocks, unscheduled, focus } = buildAdaptivePlan(
    tasks.data!,
    p.availability,
    t,
    subjects.data!,
    answers.data!,
    sessions.data!,
    horizon,
    minBlock,
    planningScenario(t, unavailableDays, minutesToday),
    p.academic,
  );
  const byDay = blocks.reduce<Record<string, typeof blocks>>(
    (m, b) => ((m[b.date] ??= []).push(b), m),
    {},
  );
  const top = focus;
  return (
    <div className="planner-page space-y-4">
      <header className="planner-hero">
        <div className="planner-hero-icon">
          <CalendarDays aria-hidden />
        </div>
        <div className="planner-hero-copy">
          <h1>Planejamento</h1>
          <p>Organize seus estudos, distribua atividades e mantenha o foco.</p>
        </div>
        <div className="planner-hero-art" aria-hidden="true">
          <svg className="planner-calendar" viewBox="0 0 144 144" fill="none">
            <ellipse className="planner-calendar-shadow" cx="73" cy="128" rx="43" ry="6" />
            <g className="planner-calendar-body">
              <rect
                className="planner-calendar-back"
                x="30"
                y="29"
                width="88"
                height="88"
                rx="20"
                transform="rotate(8 74 73)"
              />
              <rect
                className="planner-calendar-face"
                x="22"
                y="23"
                width="92"
                height="92"
                rx="20"
              />
              <path
                className="planner-calendar-top"
                d="M42 23h52a20 20 0 0 1 20 20v9H22v-9a20 20 0 0 1 20-20Z"
              />
              <path className="planner-calendar-line" d="M23 52h90" />
              <path className="planner-calendar-binding" d="M45 16v18M91 16v18" />
              <g className="planner-calendar-days">
                <rect x="39" y="65" width="13" height="12" rx="4" />
                <rect x="62" y="65" width="13" height="12" rx="4" />
                <rect x="85" y="65" width="13" height="12" rx="4" />
                <rect x="39" y="87" width="13" height="12" rx="4" />
                <rect x="62" y="87" width="13" height="12" rx="4" />
              </g>
              <g className="planner-calendar-badge">
                <circle cx="108" cy="106" r="22" />
                <path className="planner-calendar-check" d="m98 106 7 7 13-15" />
              </g>
            </g>
            <g className="planner-calendar-sparkles">
              <path d="m123 30 2-6 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
              <circle cx="15" cy="80" r="3" />
              <circle cx="123" cy="64" r="2" />
            </g>
          </svg>
        </div>
      </header>
      <button className="planner-back" onClick={() => go("painel")}>
        <ArrowLeft aria-hidden /> Voltar ao painel
      </button>
      <nav className="planner-tabs" aria-label="Navegação do planejamento">
        <button aria-current="page">
          <CalendarDays aria-hidden />
          <span>Plano de estudos</span>
        </button>
        <button onClick={() => go("atividades")}>
          <ClipboardCheck aria-hidden />
          <span>Atividades</span>
        </button>
        <button onClick={() => go("calendario")}>
          <CalendarDays aria-hidden />
          <span>Calendário</span>
        </button>
      </nav>
      <Panel
        className="planner-overview"
        title="Visão do plano"
        action={<span className="planner-period">Próximos {horizon} dias</span>}
      >
        <div className="planner-stats">
          <div>
            <BookOpen aria-hidden />
            <strong>{completion(tasks.data!).total}</strong>
            <span>Atividades</span>
          </div>
          <div>
            <Clock3 aria-hidden />
            <strong>
              {formatMinutes(blocks.reduce((total, block) => total + block.minutes, 0))}
            </strong>
            <span>Previstas</span>
          </div>
          <div>
            <Target aria-hidden />
            <strong>{completion(tasks.data!).pct}%</strong>
            <span>Concluídas</span>
          </div>
          <div>
            <Flame aria-hidden />
            <strong>{streak(sessions.data!, t)} dias</strong>
            <span>Sequência</span>
          </div>
        </div>
        <p className="planner-stats-caption">
          Atividades e conclusão gerais · sequência atual de estudo
        </p>
      </Panel>
      <Panel
        title="Sua disponibilidade"
        action={
          <Button size="sm" variant="ghost" onClick={() => go("configuracoes")}>
            Alterar <Pencil className="size-4" aria-hidden />
          </Button>
        }
      >
        <div className="planner-week">
          {WEEKDAYS_SHORT.map((d, i) => (
            <div key={d} className={i === weekdayIndex(t) ? "is-today" : undefined}>
              <span>{d}</span>
              <strong>{formatMinutes(p.availability[i] ?? 0)}</strong>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Parâmetros do plano">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="plan-horizon">Horizonte (dias)</Label>
            <Input
              id="plan-horizon"
              type="number"
              min={1}
              max={28}
              value={horizon}
              onChange={(e) => setHorizon(Math.max(1, Math.min(28, Number(e.target.value) || 14)))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-block">Bloco mínimo (minutos)</Label>
            <Input
              id="plan-block"
              type="number"
              min={5}
              max={60}
              step={5}
              value={minBlock}
              onChange={(e) => setMinBlock(Math.max(5, Math.min(60, Number(e.target.value) || 15)))}
            />
          </div>
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Info className="size-4 text-primary" aria-hidden /> A simulação não altera suas
          atividades.
        </p>
      </Panel>
      <ExamSprint />
      <aside className="planner-algorithm">
        <Cpu aria-hidden />
        <div>
          <strong>Algoritmo determinístico, não IA.</strong>
          <p>
            Adapta prioridades aos acertos dos simulados e ao foco 80/20, respeitando os prazos.
            Desconta sessões já registradas e redistribui atividades atrasadas nos dias disponíveis.
            Blocos de no mínimo {minBlock} min. Mesmos dados → mesmo plano.
          </p>
        </div>
        <BookOpen className="planner-algorithm-art" aria-hidden />
      </aside>
      <details className="planner-scenario">
        <summary>
          <SlidersHorizontal aria-hidden /> Minha semana mudou <span>Simular disponibilidade</span>
        </summary>
        <div className="pt-4">
          <p className="mb-3 text-sm text-muted-foreground">
            Simule sua disponibilidade a partir de hoje, sem alterar o perfil.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="scenario-days">Dias sem disponibilidade a partir de hoje</Label>
              <Input
                id="scenario-days"
                type="number"
                min={0}
                max={7}
                value={unavailableDays}
                onChange={(e) =>
                  setUnavailableDays(
                    Math.max(0, Math.min(7, Math.floor(Number(e.target.value) || 0))),
                  )
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="scenario-minutes">Minutos disponíveis hoje (opcional)</Label>
              <Input
                id="scenario-minutes"
                type="number"
                min={0}
                max={960}
                value={minutesToday ?? ""}
                placeholder="Usar disponibilidade habitual"
                disabled={unavailableDays > 0}
                onChange={(e) =>
                  setMinutesToday(
                    e.target.value === ""
                      ? null
                      : Math.max(0, Math.min(960, Math.floor(Number(e.target.value) || 0))),
                  )
                }
              />
            </div>
          </div>
          {(unavailableDays > 0 || minutesToday !== null) && (
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => {
                setUnavailableDays(0);
                setMinutesToday(null);
              }}
            >
              Voltar à rotina habitual
            </Button>
          )}
        </div>
      </details>
      {unscheduled.length > 0 && (
        <div
          role="alert"
          className="flex gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 text-warning" aria-hidden />
          <div>
            <p className="font-medium">Não cabe até o prazo:</p>
            <ul className="mt-1 list-disc pl-5">
              {unscheduled.map((u) => (
                <li key={u.taskId}>
                  {u.title} — faltam {formatMinutes(u.missingMinutes)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {blocks.length === 0 ? (
        <Empty
          title="Nada para planejar"
          text="Crie atividades pendentes com prazo."
          action={<Button onClick={() => go("atividades")}>Criar atividade</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(byDay).map(([d, bs]) => (
            <Panel
              key={d}
              title={d === t ? `Hoje · ${formatBR(d)}` : formatBR(d)}
              action={
                <span className="text-sm text-muted-foreground">
                  {formatMinutes(bs.reduce((n, b) => n + b.minutes, 0))}
                </span>
              }
            >
              <ul className="space-y-2">
                {bs.map((b, i) => (
                  <li
                    key={i}
                    className="flex justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-sm"
                  >
                    <span className="truncate">
                      {b.title}
                      {b.late && <span className="ml-2 text-destructive">(atrasada)</span>}
                    </span>
                    <span className="text-muted-foreground">{formatMinutes(b.minutes)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
      {top.length > 0 && (
        <Panel title="Foco 80/20">
          <p className="mb-3 text-sm text-muted-foreground">
            Seleção das 20% de atividades prioritárias e com maior dificuldade. Sem garantia de
            resultado.
          </p>
          <ul className="space-y-1 text-sm">
            {top.map(({ task: x, reason }) => (
              <li key={x.id}>
                • {x.title}{" "}
                <span className="text-muted-foreground">
                  ({formatBR(x.due_date)}) · {reason}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
