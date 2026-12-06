import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { StartupPending, StartupScreen } from "@/components/brand/StartupScreen";

afterEach(cleanup);

it("mantém o HTML acessível antes da hidratação, inclusive em WebView", () => {
  const html = renderToString(
    <StartupScreen>
      <button>Entrar na plataforma</button>
    </StartupScreen>,
  );
  expect(html).toContain("Entrar na plataforma");
  expect(html).not.toContain("inert");
  expect(html).not.toContain("startup-screen");
  expect(html).not.toContain("aria-busy");
});

it("não encobre a plataforma quando uma consulta ou seção permanece carregando", () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function PendingQuery() {
    useQuery({ queryKey: ["stalled"], queryFn: () => new Promise(() => {}) });
    return <button>Gerenciar conta</button>;
  }
  const view = render(
    <QueryClientProvider client={client}>
      <StartupScreen>
        <StartupPending>
          <PendingQuery />
        </StartupPending>
      </StartupScreen>
    </QueryClientProvider>,
  );
  expect(screen.getByRole("button", { name: "Gerenciar conta" }).closest("[inert]")).toBeNull();
  expect(document.querySelector(".startup-screen")).toBeNull();
  expect(document.body.style.overflow).not.toBe("hidden");
  view.unmount();
  client.clear();
});
