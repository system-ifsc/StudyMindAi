import { useEffect, useState } from "react";
import { Info, Pause, Play, Settings2, Square, Target, Timer, TrendingUp, X } from "lucide-react";
import "./Focus.css";
import { toast } from "sonner";
import { useProfile, useRepo, useSave, useTable } from "@/hooks/use-data";
import { NativeSelect, PageHeader, Panel, Spin } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  elapsedMs,
  completeCycle,
  pauseTimer,
  resumeTimer,
  restoreTimer,
  sessionMinutes,
  startTimer,
  timerStorageKey,
  timerDurationError,
  type TimerState,
} from "@/lib/core/pomodoro";
import { formatMinutes, today, toISODate } from "@/lib/core/dates";

export function Focus() {
  const repo = useRepo();
  const profile = useProfile();
  const tasks = useTable("tasks"),
    sessions = useTable("study_sessions");
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const storageKey = profile.data?.id ? timerStorageKey(repo.mode, profile.data.id) : null;
  const [now, setNow] = useState(() => Date.now());
  const [taskId, setTaskId] = useState(""),
    [target, setTarget] = useState(25);
  const save = useSave<TimerState>(
    async (r, s) => {
      const end = Date.now();
      const task = tasks.data?.find((t) => t.id === s.taskId);
      await r.recordSession({
        client_id: s.clientId,
        task_id: s.taskId,
        subject_id: task?.subject_id ?? s.subjectId,
        title: s.label,
        started_at: new Date(s.startedAt).toISOString(),
        ended_at: new Date(end).toISOString(),
        minutes: sessionMinutes(s, end),
      });
    },
    { invalidate: ["study_sessions"], success: "Sessão registrada" },
  );

  useEffect(() => {
    if (!storageKey) {
      setTimer(null);
      setLoadedKey(null);
      return;
    }
    let restored: TimerState | null = null;
    try {
      restored = restoreTimer(localStorage.getItem(storageKey));
    } catch {
      // O navegador pode bloquear o armazenamento local.
    }
    setNow(Date.now());
    setTimer(restored);
    setLoadedKey(storageKey);
  }, [storageKey]);
  useEffect(() => {
    if (!storageKey || loadedKey !== storageKey) return;
    try {
      if (timer) localStorage.setItem(storageKey, JSON.stringify(timer));
      else localStorage.removeItem(storageKey);
    } catch {
      // O cronômetro continua disponível na aba mesmo sem persistência local.
    }
  }, [timer, storageKey, loadedKey]);
  useEffect(() => {
    if (timer?.runningSince == null) return;
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [timer?.runningSince]);

  const ms = timer ? elapsedMs(timer, now) : 0;
  const remaining = timer ? Math.max(0, timer.targetMin * 60000 - ms) : target * 60000;
  const mm = String(Math.floor(remaining / 60000)).padStart(2, "0"),
    ss = String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0");
  useEffect(() => {
    if (timer && completeCycle(timer, now) !== timer) {
      setTimer(completeCycle(timer, now));
      toast.success("Ciclo concluído! Registre a sessão ou continue.");
    }
  }, [now, timer]);

  const durationError = timerDurationError(target);
  function start() {
    if (durationError) {
      toast.error(durationError);
      return;
    }
    const task = tasks.data?.find((t) => t.id === taskId);
    setNow(Date.now());
    setTimer(
      startTimer(
        {
          clientId: crypto.randomUUID(),
          label: task?.title ?? "Estudo livre",
          taskId: task?.id ?? null,
          subjectId: task?.subject_id ?? null,
          targetMin: target,
        },
        Date.now(),
      ),
    );
  }
  function finish() {
    if (!timer) return;
    const s = pauseTimer(timer, Date.now());
    setTimer(s);
    if (sessionMinutes(s, Date.now()) < 1) {
      toast.error("Estude pelo menos 1 minuto para registrar.");
      return;
    }
    // O client_id torna o registro idempotente: clicar duas vezes ou repetir após falha de rede não duplica.
    save.mutate(s, { onSuccess: () => setTimer(null) });
  }
  const todayMin = (sessions.data ?? [])
    .filter((s) => toISODate(new Date(s.started_at)) === today())
    .reduce((n, s) => n + s.minutes, 0);

  return (
    <div className="focus-page">
      <header className="focus-page-header">
        <span className="focus-header-icon">
          <Timer aria-hidden />
        </span>
        <PageHeader title="Foco" />
        <Timer className="focus-header-art" aria-hidden />
      </header>
      <div className="focus-workspace">
        <div className="focus-main">
          <Panel className="focus-timer-panel">
            <div className="focus-dial">
              <svg className="focus-progress" viewBox="0 0 300 300" aria-hidden>
                <circle className="focus-progress-track" cx="150" cy="150" r="138" />
                <circle
                  className="focus-progress-value"
                  cx="150"
                  cy="150"
                  r="138"
                  pathLength="100"
                  strokeDasharray="100"
                  strokeDashoffset={timer ? 100 * (1 - remaining / (timer.targetMin * 60000)) : 0}
                />
              </svg>
              <div className="focus-dial-content">
                <div
                  className="focus-dial-time"
                  data-running={timer?.runningSince != null || undefined}
                >
                  <p
                    className="focus-time font-display font-semibold tabular-nums"
                    aria-live="polite"
                    aria-label={`${mm} minutos e ${ss} segundos restantes`}
                  >
                    {mm}
                    <span className="timer-colon">:</span>
                    {ss}
                  </p>
                </div>
              </div>
            </div>
            <div className="focus-controls">
              {!timer && (
                <Button
                  size="lg"
                  variant="hero"
                  onClick={start}
                  disabled={!storageKey || loadedKey !== storageKey}
                >
                  <Play className="size-4" aria-hidden />
                  Iniciar
                </Button>
              )}
              {timer?.runningSince != null && (
                <Button
                  size="lg"
                  variant="hero"
                  onClick={() => setTimer(pauseTimer(timer, Date.now()))}
                >
                  <Pause className="size-4" aria-hidden />
                  Pausar
                </Button>
              )}
              {timer && timer.runningSince == null && (
                <Button
                  size="lg"
                  variant="hero"
                  onClick={() => {
                    setNow(Date.now());
                    setTimer(resumeTimer(timer, Date.now()));
                  }}
                >
                  <Play className="size-4" aria-hidden />
                  Continuar
                </Button>
              )}
              {timer && (
                <Button size="lg" onClick={finish} disabled={save.isPending}>
                  {save.isPending ? <Spin /> : <Square className="size-4" aria-hidden />}Concluir e
                  registrar
                </Button>
              )}
              {timer && (
                <Button
                  size="lg"
                  variant="ghost"
                  onClick={() => setTimer(null)}
                  aria-label="Descartar sessão"
                >
                  <X className="size-4" aria-hidden />
                  Descartar
                </Button>
              )}
            </div>
          </Panel>
          <div className="focus-stats">
            <div>
              <TrendingUp aria-hidden />
              <strong>{formatMinutes(todayMin)}</strong>
              <span>Estudados hoje</span>
            </div>
            <div>
              <Target aria-hidden />
              <strong>{timer?.targetMin ?? target} min</strong>
              <span>Meta da sessão</span>
            </div>
          </div>
        </div>
        <Panel className="focus-config">
          <h2 className="focus-config-title">
            <Settings2 aria-hidden /> Configurar sessão
          </h2>
          <div className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="f-task">Atividade</Label>
              <NativeSelect
                id="f-task"
                value={timer ? (timer.taskId ?? "") : taskId}
                onChange={(e) => setTaskId(e.target.value)}
                disabled={!!timer}
              >
                <option value="">Estudo livre</option>
                {timer?.taskId && !tasks.data?.some((t) => t.id === timer.taskId) && (
                  <option value={timer.taskId}>{timer.label}</option>
                )}
                {tasks.data
                  ?.filter((t) => !t.done || t.id === timer?.taskId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-min">Duração do ciclo (min)</Label>
              <Input
                id="f-min"
                type="number"
                min={5}
                max={120}
                value={timer?.targetMin ?? target}
                disabled={!!timer}
                onChange={(e) => setTarget(Number(e.target.value))}
                aria-describedby="focus-duration-help"
                aria-invalid={!timer && !!durationError}
              />
              <p id="focus-duration-help" className="focus-help">
                <Info className="size-4 shrink-0" aria-hidden /> De 5 a 120 minutos.
              </p>
              {!timer && durationError && (
                <p role="alert" className="text-sm text-destructive">
                  {durationError}
                </p>
              )}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
