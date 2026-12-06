import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ client: null as QueryClient | null, routing: false }));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ options: { context: { queryClient: mocks.client } } }),
  useRouterState: () => mocks.routing,
}));
import { StartupPending, StartupScreen } from "@/components/brand/StartupScreen";
function AdminQueries({ enabled }: { enabled: boolean }) {
  useQuery({ queryKey: ["admin-detail", null], queryFn: () => new Promise(() => {}), enabled });
  return <button>Gerenciar conta</button>;
}
afterEach(() => {
  cleanup();
  mocks.routing = false;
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

it("libera o app mesmo com consulta, rota, seção e carregamento da página pendentes", async () => {
  vi.useFakeTimers();
  const readyState = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
  mocks.routing = true;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.client = client;
  render(
    <QueryClientProvider client={client}>
      <StartupScreen>
        <StartupPending>
          <AdminQueries enabled />
        </StartupPending>
      </StartupScreen>
    </QueryClientProvider>,
  );
  await act(async () => {
    vi.advanceTimersByTime(8000);
  });
  await act(async () => {
    vi.advanceTimersByTime(450);
  });
  await act(async () => {
    vi.advanceTimersByTime(850);
  });
  expect(screen.queryByRole("status", { name: "Carregando StudyMind AI" })).toBeNull();
  expect(screen.getByText("Gerenciar conta").closest("[inert]")).toBeNull();
  expect(document.body.style.overflow).not.toBe("hidden");
  cleanup();
  client.clear();
  readyState.mockRestore();
});
