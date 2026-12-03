import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ client: null as QueryClient | null }));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ options: { context: { queryClient: mocks.client } } }),
  useRouterState: () => false,
}));
import { StartupScreen } from "@/components/brand/StartupScreen";
function AdminQueries({ enabled }: { enabled: boolean }) {
  useQuery({ queryKey: ["admin-detail", null], queryFn: () => new Promise(() => {}), enabled });
  return <button>Gerenciar conta</button>;
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it.each([false, true])("só aguarda consultas que estão carregando: enabled=%s", async (enabled) => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.client = client;
  const view = render(
    <QueryClientProvider client={client}>
      <StartupScreen>
        <AdminQueries enabled={enabled} />
      </StartupScreen>
    </QueryClientProvider>,
  );
  fireEvent.load(window);
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  await act(async () => {
    vi.advanceTimersByTime(450);
  });
  await act(async () => {
    vi.advanceTimersByTime(850);
  });
  expect(Boolean(screen.queryByRole("status", { name: "Carregando StudyMind AI" }))).toBe(enabled);
  expect(screen.getByText("Gerenciar conta").closest("[inert]") !== null).toBe(enabled);
  view.unmount();
  client.clear();
});
