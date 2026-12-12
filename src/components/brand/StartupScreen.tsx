import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Brain } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";

const StartupContext = createContext<(ready: boolean) => void>(() => {});

/** Observe existing work only: never fetch a second session or dataset. */
export function StartupReadiness() {
  const report = useContext(StartupContext);
  const client = useQueryClient();
  const routing = useRouterState({ select: (state) => state.isLoading });
  useEffect(() => {
    let settle: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(settle);
      // Background refreshes and optional sections must not hold the opening screen.
      const pending = client
        .getQueryCache()
        .findAll()
        .some(
          (query) => query.state.status === "pending" && query.state.fetchStatus === "fetching",
        );
      report(false);
      if (!routing && !pending) settle = setTimeout(() => report(true), 100);
    };
    const unsubscribe = client.getQueryCache().subscribe(update);
    update();
    return () => {
      clearTimeout(settle);
      unsubscribe();
    };
  }, [client, report, routing]);
  return null;
}

/** Section fallbacks stay local after the initial launch. */
export function StartupPending({ children }: { children: ReactNode }) {
  return children;
}

/** Keep SSR content available if JavaScript or hydration fails. */
export function StartupScreen({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"ssr" | "opening" | "leaving" | "done">("ssr");
  const [ready, setReady] = useState(false);
  const [elapsed, setElapsed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(media.matches);
    change();
    media.addEventListener("change", change);
    setPhase("opening");
    const minimum = setTimeout(() => setElapsed(true), 3850);
    // A stalled network must still expose the route's own loading/error/retry UI.
    const maximum = setTimeout(() => setExpired(true), 8000);
    return () => {
      clearTimeout(minimum);
      clearTimeout(maximum);
      media.removeEventListener("change", change);
    };
  }, []);

  useEffect(() => {
    if (phase === "opening" && ((ready && (elapsed || reduced)) || expired)) {
      setPhase("leaving");
    }
    if (phase !== "leaving") return;
    const timer = setTimeout(() => setPhase("done"), reduced ? 0 : 650);
    return () => clearTimeout(timer);
  }, [phase, ready, elapsed, expired, reduced]);

  const visible = phase === "opening" || phase === "leaving";
  return (
    <StartupContext.Provider value={setReady}>
      <div className="startup-app" data-startup-phase={phase} inert={visible ? true : undefined}>
        {children}
      </div>
      {visible && (
        <div
          className="startup-screen"
          data-phase={phase}
          role="status"
          aria-label="Preparando StudyMind AI"
        >
          <div className="startup-shape" aria-hidden="true" />
          <div className="startup-halo" aria-hidden="true" />
          <div className="startup-content" aria-hidden="true">
            <div className="startup-emblem">
              <div className="startup-core">
                <Brain className="startup-brain" size={48} strokeWidth={1.6} />
              </div>
              <svg className="startup-logo-loading" viewBox="0 0 100 100" fill="none">
                <rect x="2" y="2" width="96" height="96" rx="27" pathLength="1" />
              </svg>
            </div>
            <div className="startup-name">
              <span className="startup-wordmark">
                StudyMind <span className="startup-ai">AI</span>
              </span>
            </div>
          </div>
        </div>
      )}
    </StartupContext.Provider>
  );
}
