import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StartupReadiness, StartupScreen } from "@/components/brand/StartupScreen";

vi.mock("@tanstack/react-router", () => ({ useRouterState: () => false }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("preserva HTML acessível se a hidratação falhar", () => {
  const html = renderToString(
    <StartupScreen>
      <button>Entrar</button>
    </StartupScreen>,
  );
  expect(html).toContain("Entrar");
  expect(html).not.toContain("inert");
  expect(html).not.toContain('class="startup-screen"');
});

it("libera a rota quando o carregamento trava e não repete ao navegar", () => {
  const view = render(
    <StartupScreen>
      <button>Entrar</button>
    </StartupScreen>,
  );
  expect(screen.getByRole("status")).toBeTruthy();
  expect(screen.getByText("Entrar").closest("[inert]")).not.toBeNull();
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByRole("status").dataset["phase"]).toBe("leaving");
  expect(document.querySelector(".startup-app")?.getAttribute("data-startup-phase")).toBe(
    "leaving",
  );
  act(() => vi.advanceTimersByTime(650));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("button", { name: "Entrar" }).closest("[inert]")).toBeNull();
  view.rerender(
    <StartupScreen>
      <button>Painel</button>
    </StartupScreen>,
  );
  expect(screen.queryByRole("status")).toBeNull();
});

function ReadyApp() {
  const client = new QueryClient();
  return (
    <StartupScreen>
      <QueryClientProvider client={client}>
        <StartupReadiness />
        <button>Painel</button>
      </QueryClientProvider>
    </StartupScreen>
  );
}

it("encerra em 4,5 segundos quando a rota e os dados estão prontos", () => {
  render(<ReadyApp />);
  act(() => vi.advanceTimersByTime(100));
  act(() => vi.advanceTimersByTime(3750));
  expect(screen.getByRole("status").dataset["phase"]).toBe("leaving");
  expect(document.querySelector(".startup-app")?.getAttribute("data-startup-phase")).toBe(
    "leaving",
  );
  act(() => vi.advanceTimersByTime(650));
  expect(screen.queryByRole("status")).toBeNull();
});

it("dispensa a sequência animada com movimento reduzido", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  render(<ReadyApp />);
  act(() => vi.advanceTimersByTime(100));
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByRole("status")).toBeNull();
});
