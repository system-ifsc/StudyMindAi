import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useProfile, useRepo, repoQueryKey } from "./use-data";
import { activeStudyDelta } from "@/lib/core/practice-session";

type Run = { id: string; start: number; attempts: number };
type Draft<T> = { version: 1; data: T; run: Run; milliseconds: number };

/** O rascunho pertence à conta e seleção. O histórico real continua passando pelo Repo. */
export function usePracticePersistence<T>(
  scope: string,
  active: boolean,
  run: Run,
  data: T,
  schema: z.ZodType,
) {
  const repo = useRepo();
  const qc = useQueryClient();
  const profile = useProfile();
  const key = profile.data ? `studymind:practice:v1:${repo.mode}:${profile.data.id}:${scope}` : "";
  const [draft, setDraft] = useState<Draft<T> | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const milliseconds = useRef(0);
  const latest = useRef({ active, run, data, key });
  latest.current = { active, run, data, key };
  const lastActivity = useRef(Date.now());
  const previous = useRef(Date.now());
  const pending = useRef(Promise.resolve());
  const subject = useRef<string | null>(null);
  const title = useRef("");
  const finished = useRef(false);
  function store() {
    const state = latest.current;
    if (repo.mode === "demo" || !state.key || !state.active || finished.current) return;
    try {
      window.localStorage.setItem(
        state.key,
        JSON.stringify({
          version: 1,
          data: state.data,
          run: state.run,
          milliseconds: milliseconds.current,
        }),
      );
    } catch {
      setError(
        "Não foi possível guardar a recuperação neste navegador. Mantenha a página aberta até salvar.",
      );
    }
  }
  function checkpoint() {
    store();
    const state = latest.current;
    if (
      !state.active ||
      !state.run.id ||
      !state.key ||
      finished.current ||
      (!milliseconds.current && !state.run.attempts)
    )
      return pending.current;
    const row = {
      id: state.run.id,
      client_id: state.run.id,
      subject_id: subject.current,
      task_id: null,
      title: title.current,
      started_at: new Date(state.run.start).toISOString(),
      ended_at: new Date().toISOString(),
      minutes: Math.min(480, Math.max(1, Math.ceil(milliseconds.current / 60000))),
    };
    pending.current = pending.current
      .catch(() => {})
      .then(async () => {
        await repo.recordSession(row);
        await repo.update("study_sessions", row.id, {
          ended_at: row.ended_at,
          minutes: row.minutes,
        });
        setError("");
        await qc.invalidateQueries({ queryKey: repoQueryKey(repo, "study_sessions") });
      })
      .catch(() => {
        setError(
          "O histórico ainda não foi sincronizado. Seu progresso foi guardado neste navegador; tente salvar novamente.",
        );
        throw new Error("Não foi possível salvar a sessão. Tente novamente.");
      });
    return pending.current;
  }
  const checkpointRef = useRef(checkpoint);
  checkpointRef.current = checkpoint;
  useEffect(() => {
    setDraft(null);
    if (!key || repo.mode === "demo") return;
    try {
      const envelope = z
        .object({
          version: z.literal(1),
          data: schema,
          run: z.object({
            id: z.string().uuid(),
            start: z.number().finite().positive(),
            attempts: z.number().int().nonnegative(),
          }),
          milliseconds: z
            .number()
            .finite()
            .min(0)
            .max(480 * 60000),
        })
        .safeParse(JSON.parse(window.localStorage.getItem(key) || "null"));
      if (envelope.success) setDraft(envelope.data as Draft<T>);
    } catch {
      setError("O rascunho anterior não pôde ser recuperado.");
    }
  }, [key, repo.mode, schema]);
  useEffect(() => {
    previous.current = Date.now();
    function activity() {
      lastActivity.current = Date.now();
    }
    function leaving() {
      void checkpointRef.current().catch(() => {});
      previous.current = Date.now();
    }
    const events = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    events.forEach((event) => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", leaving);
    window.addEventListener("pagehide", leaving);
    const timer = setInterval(() => {
      const now = Date.now();
      if (latest.current.active && !finished.current) {
        milliseconds.current += activeStudyDelta(
          previous.current,
          now,
          lastActivity.current,
          document.visibilityState !== "hidden",
        );
        setSeconds(Math.floor(milliseconds.current / 1000));
      }
      previous.current = now;
    }, 1000);
    const persist = setInterval(() => void checkpointRef.current().catch(() => {}), 15000);
    return () => {
      void checkpointRef.current().catch(() => {});
      clearInterval(timer);
      clearInterval(persist);
      events.forEach((event) => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", leaving);
      window.removeEventListener("pagehide", leaving);
    };
  }, [repo]);
  useEffect(() => {
    store();
  });
  return {
    draft,
    seconds,
    error,
    configure(subjectId: string | null, label: string) {
      subject.current = subjectId;
      title.current = label;
    },
    begin(restored = 0) {
      finished.current = false;
      milliseconds.current = restored;
      previous.current = lastActivity.current = Date.now();
      setSeconds(Math.floor(restored / 1000));
      setDraft(null);
    },
    checkpoint,
    async finish() {
      await checkpoint();
      // The explicit final save reports errors to its caller before clearing recovery data.
      await pending.current;
    },
    clear() {
      finished.current = true;
      if (key && repo.mode !== "demo") {
        try {
          window.localStorage.removeItem(key);
        } catch {
          setError("A sessão foi salva, mas o rascunho local não pôde ser removido.");
        }
      }
      setDraft(null);
    },
  };
}
