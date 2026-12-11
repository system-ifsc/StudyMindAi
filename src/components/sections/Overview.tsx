import { useEffect, useId, useState } from "react";
import {
  Clock,
  GraduationCap,
  PlusSquare,
  BarChart3,
  Flame,
  CheckCircle2,
  Layers,
  ArrowRight,
  AlertCircle,
  Play,
  BookOpen,
  CalendarDays,
  TrendingUp,
  ArrowUpRight,
  Target,
} from "lucide-react";
import { useProfile, useTable } from "@/hooks/use-data";
import { Panel, Loading, ErrorState, Empty, Dot } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { addDays, formatBR, formatMinutes, formatCount, today } from "@/lib/core/dates";
import {
  completion,
  dueCards,
  minutesInRange,
  overdueTasks,
  quizStats,
  streak,
} from "@/lib/core/metrics";
import { dayPeriod } from "@/lib/core/dates";
import { buildAdaptivePlan } from "@/lib/core/adaptive-plan";
import { learningRecommendations } from "@/lib/core/learning";
import type { SectionProps } from "./registry";

export function Overview({ go }: SectionProps) {
  const flameId = useId();
  const [localTime, setLocalTime] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setLocalTime(new Date());
    update();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const period = localTime ? dayPeriod(localTime.getHours()) : undefined;
  const profile = useProfile(),
    tasks = useTable("tasks"),
    sessions = useTable("study_sessions"),
    cards = useTable("flashcards"),
    subjects = useTable("subjects"),
    answers = useTable("quiz_answers");
  const queries = [profile, tasks, sessions, cards, subjects, answers];
  if (queries.some((q) => q.isLoading)) return <Loading rows={4} />;
  const err = queries.find((q) => q.error)?.error;
  if (err)
    return (
      <ErrorState
        error={err}
        retry={() => {
          queries.forEach((q) => void q.refetch());
        }}
      />
    );
  const t = today(),
    p = profile.data!,
    ts = tasks.data!,
    ss = sessions.data!;
  const week = minutesInRange(ss, addDays(t, -6), t);
  const goal = p.weekly_hours * 60;
  const comp = completion(ts);
  const quiz = quizStats(answers.data ?? []);
  const due = dueCards(cards.data ?? [], t).length;
  const late = overdueTasks(ts, t);
  const todayPlan = buildAdaptivePlan(
    ts,
    p.availability,
    t,
    subjects.data ?? [],
    answers.data ?? [],
    ss,
    14,
    15,
    {},
    p.academic,
  ).blocks.filter((b) => b.date === t);
  const suggestions = learningRecommendations(
    ts,
    cards.data ?? [],
    answers.data ?? [],
    ss,
    t,
    p.academic,
    subjects.data ?? [],
  );
  const nextStudy = suggestions[0]!;
  const subj = (id: string | null) => subjects.data?.find((s) => s.id === id);
  const upcoming = ts
    .filter((x) => !x.done)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 5);

  return (
    <div className="overview-page space-y-6">
      <div className="overview-greeting">
        <p className="overview-date text-sm text-muted-foreground">
          {localTime?.toLocaleDateString("pt-BR", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Olá{p.display_name ? `, ${p.display_name.split(" ")[0]}` : ""} <span aria-hidden>✦</span>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {p.objective || "Continue evoluindo nos seus estudos."}
        </p>
        <div className="greeting-landscape" data-period={period} aria-hidden="true">
          <svg
            className="landscape-scene"
            viewBox="0 0 480 180"
            fill="none"
            preserveAspectRatio="xMaxYMax meet"
          >
            <g className="landscape-stars" fill="currentColor">
              <circle cx="170" cy="24" r="1" />
              <circle cx="230" cy="43" r="1.4" />
              <circle cx="280" cy="16" r="1" />
              <circle cx="402" cy="22" r="1.2" />
              <circle cx="440" cy="58" r="1" />
              <circle cx="310" cy="55" r=".8" />
              <circle cx="135" cy="60" r=".8" />
              <circle cx="460" cy="12" r=".8" />
            </g>
            <g className="landscape-orb">
              <circle className="landscape-halo landscape-halo-outer" cx="366" cy="47" r="49" />
              <circle className="landscape-halo" cx="366" cy="47" r="34" />
              <circle className="landscape-disc" cx="366" cy="47" r="23" />
              <g className="landscape-craters">
                <circle cx="358" cy="40" r="5" />
                <circle cx="374" cy="53" r="7" />
                <circle cx="356" cy="57" r="3" />
                <circle cx="377" cy="34" r="2.5" />
              </g>
            </g>
            <path
              className="landscape-distant"
              d="M0 168 80 111 124 129 209 63 265 113 300 89 389 140 444 102 480 124V180H0Z"
            />
            <path className="landscape-snow" d="m176 88 33-25 33 30-30-14-7 8-6-9Z" />
            <path className="landscape-ridge" d="m209 63 56 50-28-10-25-24Z" />
            <path
              className="landscape-middle"
              d="m0 179 88-37 59 13 101-46 44 27 38-11 74 34 76-28v49H0Z"
            />
            <path className="landscape-front" d="m0 180 103-15 77 9 85-23 65 12 91-21 59 14v24Z" />
            <g className="landscape-trees">
              <path d="m422 65-10 24h6l-14 23h10l-17 27h22v26h7v-26h22l-17-27h10l-14-23h6Z" />
              <path d="m462 99-8 18h5l-11 18h7l-13 22h17v23h6v-23h15l-12-22h7l-10-18h4Z" />
              <path d="m381 119-6 15h4l-9 15h6l-10 17h13v14h4v-14h13l-10-17h6l-9-15h4Z" />
            </g>
            <path className="landscape-mist" d="M92 164c70-23 113 8 180-4s120-3 208 7v13H92Z" />
          </svg>
          <svg
            className="landscape-desktop"
            viewBox="0 0 1500 180"
            fill="none"
            preserveAspectRatio="xMaxYMax meet"
          >
            <g className="village-clouds">
              <path
                className="village-cloud"
                d="M609 45c-8-14 10-26 22-20 4-19 33-18 37 1 17-7 31 7 24 19Z"
              />
              <path
                className="village-cloud"
                d="M934 32c-6-11 7-20 17-16 5-14 27-14 30 2 14-5 24 5 19 14Z"
              />
              <path
                className="village-cloud"
                d="M1170 62c-8-12 9-23 19-18 6-17 30-15 33 2 17-4 26 6 21 16Z"
              />
            </g>

            <path
              className="landscape-distant"
              opacity=".55"
              d="M0 165 105 130 195 148 310 94 392 126 475 82 570 133 680 112 780 154V180H0Z"
            />
            <path
              className="landscape-middle"
              opacity=".7"
              d="M0 179c120-35 190-28 268-13s136-31 208-29 150 36 232 10l100 33Z"
            />
            <path
              className="landscape-lake"
              d="M530 142c-48 13-97 12-120 20s-20 15-9 18h143c-34-8-88-12-77-17s58-8 84-19Z"
            />
            <g className="landscape-waterlines">
              <path d="M451 157h30m-55 13h34m21 6h27" />
            </g>
            <path
              className="landscape-front"
              opacity=".7"
              d="M0 178c140-24 236-18 329-9l69 11H0Zm537 2c22-15 60-19 110-14l71 14Z"
            />
            <g className="landscape-bridge">
              <path d="M441 151q39-25 79-5m-78 10q39-25 79-5M447 148v9m14-14v9m15-12v9m15-10v9m15-6v9" />
            </g>
            <g className="landscape-trees">
              <path d="m331 98-9 21h6l-13 22h9l-16 24h20v15h6v-15h20l-16-24h9l-13-22h6Z" />
              <path d="m371 122-6 15h4l-10 17h6l-12 18h15v8h5v-8h15l-12-18h6l-10-17h4Z" />
              <path d="m565 111-7 17h5l-11 18h7l-13 20h16v14h5v-14h16l-13-20h7l-11-18h5Z" />
            </g>
            <g className="landscape-birds">
              <path d="M465 52q7-7 14 0 7-7 14 0m39-16q5-5 10 0 5-5 10 0m-129 36q5-5 10 0 5-5 10 0" />
            </g>
            <g className="landscape-reeds">
              <path d="m409 178-3-10m3 10 4-8m126 8-2-12m2 12 5-9m-154 9-3-7" />
            </g>
            <g transform="translate(600 0)">
              <path
                className="landscape-distant"
                d="M0 150 80 108 138 127 215 66 286 118 355 83 440 137 515 106 600 154V180H0Z"
              />
              <path className="landscape-snow" d="m191 86 24-20 28 21-25-10-7 6-4-7Z" />
              <path
                className="landscape-middle"
                d="M0 172 95 145 174 158 247 125 326 146 405 122 495 154 600 143V180H0Z"
              />
              <g transform="translate(420 0)">
                <g className="landscape-stars" fill="currentColor">
                  <circle cx="170" cy="24" r="1" />
                  <circle cx="230" cy="43" r="1.4" />
                  <circle cx="280" cy="16" r="1" />
                  <circle cx="402" cy="22" r="1.2" />
                  <circle cx="440" cy="58" r="1" />
                  <circle cx="310" cy="55" r=".8" />
                  <circle cx="135" cy="60" r=".8" />
                  <circle cx="460" cy="12" r=".8" />
                </g>
                <g className="landscape-orb">
                  <circle className="landscape-halo landscape-halo-outer" cx="366" cy="47" r="49" />
                  <circle className="landscape-halo" cx="366" cy="47" r="34" />
                  <circle className="landscape-disc" cx="366" cy="47" r="23" />
                  <g className="landscape-craters">
                    <circle cx="358" cy="40" r="5" />
                    <circle cx="374" cy="53" r="7" />
                    <circle cx="356" cy="57" r="3" />
                    <circle cx="377" cy="34" r="2.5" />
                  </g>
                </g>
                <path
                  className="landscape-distant"
                  d="M0 168 80 111 124 129 209 63 265 113 300 89 389 140 444 102 480 124V180H0Z"
                />
                <path className="landscape-snow" d="m176 88 33-25 33 30-30-14-7 8-6-9Z" />
                <path className="landscape-ridge" d="m209 63 56 50-28-10-25-24Z" />
                <path
                  className="landscape-middle"
                  d="m0 179 88-37 59 13 101-46 44 27 38-11 74 34 76-28v49H0Z"
                />
                <path
                  className="landscape-front"
                  d="m0 180 103-15 77 9 85-23 65 12 91-21 59 14v24Z"
                />
                <g className="landscape-trees">
                  <path d="m422 65-10 24h6l-14 23h10l-17 27h22v26h7v-26h22l-17-27h10l-14-23h6Z" />
                  <path d="m462 99-8 18h5l-11 18h7l-13 22h17v23h6v-23h15l-12-22h7l-10-18h4Z" />
                  <path d="m381 119-6 15h4l-9 15h6l-10 17h13v14h4v-14h13l-10-17h6l-9-15h4Z" />
                </g>
                <path className="landscape-mist" d="M92 164c70-23 113 8 180-4s120-3 208 7v13H92Z" />
              </g>
              <path
                className="landscape-lake"
                d="M255 145c48-13 103-12 151-8 31 3 84 10 105 22-35 18-87 18-145 17-49-1-103-6-128-14-15-5-3-12 17-17Z"
              />
              <g className="landscape-waterlines">
                <path d="M292 148h67m20-3h26m-138 14h58m37-3h85m-121 12h62m25-4h34" />
              </g>
              <path
                className="landscape-front"
                d="M0 175c84-17 153-20 213-13 42 5 68 14 120 18H0Zm430 5c43-13 101-26 164-23l66 23Z"
              />
              <g className="landscape-cabin" transform="translate(470 103)">
                <path className="cabin-wall" d="M0 24 29 5l29 19v35H0Z" />
                <path className="cabin-side" d="m58 24 29-9v40l-29 4Z" />
                <path
                  className="cabin-roof"
                  d="m-7 26 36-26 36 26-8 3-28-20L1 29Zm36-26 31-6 34 23-29 9Z"
                />
                <path className="cabin-chimney" d="M63 0v-13h9V6Z" />
                <path className="cabin-door" d="M24 38h13v21H24Z" />
                <path
                  className="cabin-window"
                  d="M7 34h11v12H7Zm36 0h10v12H43Zm25-4 11-3v12l-11 3Z"
                />
                <path className="cabin-detail" d="M0 49h20m20 0h18M0 54h20m20 0h18M0 31h58" />
                <path className="cabin-smoke" d="M67-18c-10-8 9-12 0-22s5-13 1-20" />
              </g>
              <g className="landscape-trees">
                <path d="m225 106-9 20h5l-13 22h10l-15 22h19v10h6v-10h19l-15-22h10l-13-22h5Z" />
                <path d="m184 126-6 14h4l-9 15h6l-11 17h13v8h5v-8h13l-11-17h6l-9-15h4Z" />
                <path d="m587 87-11 26h7l-15 25h10l-18 28h24v14h7v-14h24l-18-28h10l-15-25h7Z" />
                <path d="m626 120-6 15h4l-10 17h6l-12 18h15v10h5v-10h15l-12-18h6l-10-17h4Z" />
              </g>
            </g>

            <g className="village-houses">
              <g transform="translate(660 118)">
                <path className="cabin-wall" d="M0 21 24 1l24 20v36H0Z" />
                <path className="cabin-side" d="m48 21 18-7v39l-18 4Z" />
                <path
                  className="cabin-roof"
                  d="m-5 22 29-25 30 25-6 4L24 8 0 26Zm29-25 20-4 29 22-19 7Z"
                />
                <path className="cabin-door" d="M20 38h12v19H20Z" />
                <path className="cabin-window" d="M6 29h9v10H6Zm30 0h8v10h-8Zm19-3 7-2v10l-7 2Z" />
              </g>
              <g transform="translate(825 128)">
                <path className="cabin-wall" d="M0 17 21 0l21 17v31H0Z" />
                <path className="cabin-side" d="m42 17 17-5v33l-17 3Z" />
                <path
                  className="cabin-roof"
                  d="m-5 19 26-23 26 23-6 3L21 6 0 22Zm26-23 17-3 27 21-18 5Z"
                />
                <path className="cabin-door" d="M17 31h10v17H17Z" />
                <path className="cabin-window" d="M5 25h8v9H5Zm26 0h7v9h-7Zm17-3 7-2v9l-7 2Z" />
              </g>
            </g>
            <path className="village-path" d="M687 177q33-5 59-2t51 5m52-3q-26-9-48-2" />
            <g className="village-fence">
              <path d="M741 169h65m-65 6h65m-62-10v14m13-14v14m13-14v14m13-14v14m13-14v14" />
            </g>
            <g className="village-person" transform="translate(735 143)">
              <circle className="village-skin" cx="0" cy="0" r="3.3" />
              <path className="village-coat" d="M-4 6q4-3 8 0l2 13H-6Z" />
              <path className="village-limbs" d="m-2 19-2 11m6-11 3 11M-4 7l-5 9m13-9 5 6" />
              <path className="village-bag" d="M4 7h5v10H4Z" />
            </g>
            <g className="village-person" transform="translate(938 145)">
              <circle className="village-skin" r="3" />
              <path className="village-coat" d="M-3 5h6l3 13H-6Z" />
              <path className="village-limbs" d="m-2 18-2 9m6-9 2 9M-3 6l-5 8m11-8 5 6" />
            </g>
            <g className="village-flowers">
              <path d="M613 177v-7m6 8v-5m290 5v-8m7 8v-5m61 5v-6" />
              <circle cx="613" cy="169" r="2" />
              <circle cx="619" cy="172" r="1.7" />
              <circle cx="909" cy="169" r="2" />
              <circle cx="916" cy="172" r="1.7" />
              <circle cx="977" cy="171" r="2" />
            </g>
            <g className="village-bench">
              <path d="M977 161h25m-25 5h25m-22-8v8m18-8v8m-18 0v9m18-9v9" />
            </g>
          </svg>
        </div>
      </div>
      <div className="overview-spotlight">
        <section className="focus-hero" aria-labelledby="focus-heading">
          <div className="relative z-10 max-w-[75%]">
            <span className="hero-eyebrow">
              <span className="size-1.5 rounded-full bg-current" /> SEU MOMENTO DE FOCO
            </span>
            <h2 id="focus-heading" className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">
              {nextStudy.title}
            </h2>
            <p className="mt-3 max-w-xs text-sm leading-relaxed opacity-75">{nextStudy.reason}</p>
            <Button onClick={() => go(nextStudy.section)} className="hero-start mt-5">
              <Play className="size-4" aria-hidden /> Começar próximo estudo{" "}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="study-card-art" aria-hidden="true">
            <span />
            <span />
            <span>
              <GraduationCap />
            </span>
          </div>
        </section>
      </div>
      <div className="overview-highlights">
        <Panel className="weekly-card">
          <div className="weekly-card-heading">
            <span className="weekly-icon">
              <Target className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="mt-1 font-semibold">Meta semanal</h2>
            </div>
            <TrendingUp className="ml-auto size-5 text-primary" aria-hidden />
          </div>
          <div
            className="weekly-progress"
            role="img"
            aria-label={`${formatMinutes(week)} de ${formatMinutes(goal)} na meta semanal`}
          >
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <circle className="weekly-track" cx="80" cy="80" r="66" />
              <circle
                className="weekly-fill"
                cx="80"
                cy="80"
                r="66"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - (goal ? Math.min(100, (week / goal) * 100) : 0)}
              />
            </svg>
            <div>
              <strong>{formatMinutes(week)}</strong>
              <span>de {formatMinutes(goal)}</span>
            </div>
          </div>
          <p className="weekly-description text-xs leading-relaxed text-muted-foreground">
            Sessões registradas.
          </p>
          <Button
            variant="ghost"
            className="mt-3 w-full text-primary"
            onClick={() => go("desempenho")}
          >
            Ver minha evolução <ArrowUpRight className="size-4" aria-hidden />
          </Button>
        </Panel>
        <Panel className="streak-feature">
          <h2 className="flex items-center gap-2 font-semibold">
            <Flame className="size-5 text-primary" aria-hidden /> Sequência
          </h2>
          <strong>{formatCount(streak(ss, t), "dia", "dias")}</strong>
          <p className="text-sm text-muted-foreground">
            Consecutivos
            <br />
            estudando!
          </p>
          <div className="streak-flame" aria-hidden="true">
            <svg viewBox="0 0 100 120" fill="none">
              <defs>
                <linearGradient
                  id={`${flameId}-outer`}
                  x1="25"
                  y1="15"
                  x2="75"
                  y2="110"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop className="flame-stop-light" />
                  <stop offset=".45" className="flame-stop-main" />
                  <stop offset="1" className="flame-stop-deep" />
                </linearGradient>
                <linearGradient
                  id={`${flameId}-inner`}
                  x1="48"
                  y1="65"
                  x2="55"
                  y2="113"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop className="flame-stop-white" />
                  <stop offset="1" className="flame-stop-main" />
                </linearGradient>
              </defs>
              <g className="flame-body">
                <path
                  fill={`url(#${flameId}-outer)`}
                  d="M49 7c9 22 29 26 24 51 7-5 10-13 9-21 15 20 17 39 9 54-8 16-23 23-41 23-23 0-40-14-41-36-1-16 7-28 18-39-2 15 2 22 9 24C29 43 46 33 49 7Z"
                />
                <path className="flame-rim" d="M49 7c9 22 29 26 24 51 7-5 10-13 9-21" />
                <path
                  className="flame-core"
                  fill={`url(#${flameId}-inner)`}
                  d="M52 59c2 15 17 23 16 36-1 12-9 18-19 18-13 0-22-9-21-21 1-8 5-14 11-19-1 9 2 12 5 14-1-11 6-16 8-28Z"
                />
              </g>
              <g className="flame-embers" fill="currentColor">
                <circle className="flame-ember" cx="25" cy="35" r="2" />
                <circle className="flame-ember" cx="76" cy="22" r="1.5" />
                <circle className="flame-ember" cx="60" cy="12" r="1" />
              </g>
            </svg>
          </div>
        </Panel>
      </div>
      <section className="overview-shortcuts" aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading" className="mb-3 text-lg font-semibold">
          Acesso rápido
        </h2>
        <div className="shortcut-grid" aria-label="Atalhos de estudo">
          {[
            {
              key: "assistente",
              label: "Quero entender uma dúvida",
              icon: BookOpen,
              color: "mint",
            },
            { key: "planejador", label: "Tenho uma prova", icon: CalendarDays, color: "lilac" },
            { key: "flashcards", label: "Quero revisar", icon: Layers, color: "peach" },
            { key: "atividades", label: "Criar atividade", icon: PlusSquare, color: "mint" },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => go(item.key)}
              className={`study-shortcut ${item.color}`}
            >
              <span>
                <item.icon className="size-5" aria-hidden />
              </span>
              <span className="shortcut-copy">{item.label}</span>
              <ArrowUpRight className="shortcut-arrow size-4" aria-hidden />
            </button>
          ))}
        </div>
      </section>
      {late.length > 0 && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertCircle className="size-4 text-warning" aria-hidden /> {late.length} atividade(s) com
          prazo vencido.
          <Button size="sm" variant="link" onClick={() => go("atividades")}>
            Revisar
          </Button>
        </div>
      )}
      <div className="overview-detail-grid">
        <Panel
          title="Hoje no plano"
          action={
            <Button size="sm" variant="ghost" onClick={() => go("planejador")}>
              Planejador <ArrowRight className="size-4" aria-hidden />
            </Button>
          }
        >
          <p className="mb-3 text-xs text-muted-foreground">
            Planejamento calculado por algoritmo determinístico.
          </p>
          {todayPlan.length === 0 ? (
            <Empty
              title="Nada planejado para hoje"
              text="Adicione atividades com prazo ou ajuste sua disponibilidade."
            />
          ) : (
            <ul className="space-y-2">
              {todayPlan.map((b, i) => (
                <li
                  key={i}
                  className="today-plan-row flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3"
                >
                  <span className="flex items-center gap-2">
                    <Clock className="size-4 text-primary" aria-hidden />
                    {b.title}
                  </span>
                  <span className="text-sm text-muted-foreground">{formatMinutes(b.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
          <Button className="mt-4 rounded-full" onClick={() => go("foco")}>
            Iniciar foco
          </Button>
        </Panel>
        <Panel
          className="overview-deadlines"
          title="Próximos prazos"
          action={
            <Button size="sm" variant="ghost" onClick={() => go("atividades")}>
              Ver todas <ArrowRight className="size-4" aria-hidden />
            </Button>
          }
        >
          {upcoming.length === 0 ? (
            <Empty
              title="Sem atividades pendentes"
              action={
                <Button size="sm" onClick={() => go("atividades")}>
                  Criar atividade
                </Button>
              }
            />
          ) : (
            <ul className="deadline-list">
              {upcoming.map((x) => (
                <li key={x.id} className="deadline-row flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <Dot color={subj(x.subject_id)?.color} />
                    <span className="truncate">{x.title}</span>
                  </span>
                  <span
                    className={
                      x.due_date < t ? "text-sm text-destructive" : "text-sm text-muted-foreground"
                    }
                  >
                    {formatBR(x.due_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel className="overview-progress" title="Meu progresso">
          <BarChart3 className="progress-heading-icon" aria-hidden="true" />
          <div
            className="weekly-progress"
            role="img"
            aria-label={`${comp.pct}% das atividades concluídas`}
          >
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <circle className="weekly-track" cx="80" cy="80" r="66" />
              <circle
                className="weekly-fill"
                cx="80"
                cy="80"
                r="66"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - comp.pct}
              />
            </svg>
            <div>
              <strong>{comp.pct}%</strong>
            </div>
          </div>
          <dl className="progress-metrics">
            <div>
              <dt>
                <BookOpen aria-hidden />
                Sessões de estudo
              </dt>
              <dd>{ss.length}</dd>
            </div>
            <div>
              <dt>
                <CheckCircle2 aria-hidden />
                Atividades concluídas
              </dt>
              <dd>
                {comp.done} / {comp.total}
              </dd>
            </div>
            <div>
              <dt>
                <Layers aria-hidden />
                Cartões para revisar
              </dt>
              <dd>{due}</dd>
            </div>
            <div>
              <dt>
                <TrendingUp aria-hidden />
                Taxa de acerto
              </dt>
              <dd>{quiz.total ? `${quiz.pct}%` : "—"}</dd>
            </div>
          </dl>
        </Panel>
      </div>
      {suggestions.length > 1 && (
        <details className="rounded-2xl border bg-card px-5 py-4">
          <summary className="cursor-pointer text-sm font-medium">
            Outras sugestões de estudo
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Calculadas por regras determinísticas com base no seu histórico.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {suggestions.slice(1, 3).map((item) => (
              <button
                key={item.title}
                onClick={() => go(item.section)}
                className="rounded-xl border p-4 text-left hover:bg-accent"
              >
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{item.reason}</span>
              </button>
            ))}
          </div>
        </details>
      )}
      {p.academic && (
        <Panel title="Seu contexto acadêmico">
          <p>
            {p.academic.identity.institution} · {p.academic.identity.campus} ·{" "}
            {p.academic.identity.course} · {p.academic.identity.modality} · fase{" "}
            {p.academic.identity.phase}
          </p>
          <p className="text-sm text-muted-foreground">
            PPC {p.academic.document.curriculum.version} · consultado em{" "}
            {p.academic.document.checked_at.slice(0, 10)}. Extração sujeita à conferência com a
            fonte.
          </p>
          <Button variant="link" onClick={() => go("configuracoes")}>
            Revisar PPC ou avançar de fase
          </Button>
        </Panel>
      )}
    </div>
  );
}
