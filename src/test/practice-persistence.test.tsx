import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { z } from "zod";
import { DataProvider } from "@/hooks/use-data";
import { usePracticePersistence } from "@/hooks/use-practice-persistence";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
import type { Repo } from "@/lib/repo/types";

const originalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
beforeEach(() => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() {
        return values.size;
      },
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
    },
  });
});
const schema = z.object({ answer: z.string() });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
  if (originalStorage) Object.defineProperty(window, "localStorage", originalStorage);
});
function wrapper(repo: Repo) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <DataProvider repo={repo}>{children}</DataProvider>
    </QueryClientProvider>
  );
}
it("salva periodicamente, exclui inatividade e recupera somente a mesma conta", async () => {
  const repo = { ...createMemoryRepo(demoSeed), mode: "real" as const };
  const profile = await repo.getProfile();
  const run = { id: crypto.randomUUID(), start: Date.now(), attempts: 1 };
  const hook = renderHook(
    ({ active }) =>
      usePracticePersistence("test", active, run, { answer: "Resposta em andamento" }, schema),
    { wrapper: wrapper(repo), initialProps: { active: false } },
  );
  await waitFor(() => expect(window.localStorage.length).toBe(0));
  // Wait for the actual profile query, before fake timers freeze the memory backend delay.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  vi.useFakeTimers();
  act(() => {
    hook.result.current.configure(null, "Flashcards · Teste");
    hook.result.current.begin();
  });
  hook.rerender({ active: true });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(16_000);
  });
  expect(window.localStorage.getItem(`studymind:practice:v1:real:${profile.id}:test`)).toContain(
    "Resposta em andamento",
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(600_000);
  });
  expect(hook.result.current.seconds).toBe(60);
  await act(async () => {
    await hook.result.current.checkpoint();
  });
  vi.useRealTimers();
  expect((await repo.list("study_sessions")).filter((s) => s.client_id === run.id)).toHaveLength(1);
  hook.unmount();
  const recovered = renderHook(
    () =>
      usePracticePersistence(
        "test",
        false,
        { id: "", start: 0, attempts: 0 },
        { answer: "" },
        schema,
      ),
    { wrapper: wrapper(repo) },
  );
  await waitFor(() =>
    expect(recovered.result.current.draft?.data.answer).toBe("Resposta em andamento"),
  );
  recovered.unmount();
  const other: Repo = {
    ...repo,
    getProfile: async () => ({ ...profile, id: crypto.randomUUID() }),
  };
  const isolated = renderHook(
    () =>
      usePracticePersistence(
        "test",
        false,
        { id: "", start: 0, attempts: 0 },
        { answer: "" },
        schema,
      ),
    { wrapper: wrapper(other) },
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(isolated.result.current.draft).toBeNull();
});
