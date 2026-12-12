import type { ReactNode } from "react";

/** Section fallbacks render in place; they must never block the whole platform. */
export function StartupPending({ children }: { children: ReactNode }) {
  return children;
}

/** Keep server-rendered content accessible even if client hydration fails. */
export function StartupScreen({ children }: { children: ReactNode }) {
  return <div className="app-opening">{children}</div>;
}
