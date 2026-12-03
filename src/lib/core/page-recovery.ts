/** Recognize stale JavaScript chunks after a deployment without retrying other errors. */
export function isStalePageModule(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .+ failed/i.test(
    message,
  );
}

export function shouldReloadPageModule(error: unknown, lastReload: number, now: number): boolean {
  return isStalePageModule(error) && (!Number.isFinite(lastReload) || now - lastReload > 60_000);
}
