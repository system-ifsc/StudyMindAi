import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ mode: "real", admin: true, request: vi.fn(), fetch: vi.fn() }));
vi.mock("@/hooks/use-data", () => ({
  useRepo: () => ({ mode: mocks.mode }),
  useProfile: () => ({ data: { id: "owner" }, isPending: false }),
}));
vi.mock("@/hooks/use-admin", () => ({
  useAdminAccess: () => ({ data: { admin: mocks.admin }, isPending: false }),
}));
vi.mock("@/lib/repo/admin-client", () => ({
  adminRequest: mocks.request,
  adminFetch: mocks.fetch,
}));
import { Admin } from "@/components/sections/Admin";
const student = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Estudante",
  email: "student@example.com",
  confirmed: true,
  admin: false,
  created_at: null,
  last_seen: null,
  banned_until: null,
};
function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Admin />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.mode = "real";
  mocks.admin = true;
  mocks.request.mockImplementation(async (body) => {
    if (body.action === "accounts")
      return {
        users: [student],
        total: 1,
        overview: { total: 1, online: 0, banned: 0, unconfirmed: 0, sessions: 2, materials: 3 },
      };
    if (body.action === "detail")
      return {
        user: student,
        profile: { display_name: "Estudante", objective: "Aprender", course: "Computação" },
        counts: { goals: 1 },
      };
    if (body.action === "records") return { rows: [{ id: "goal", title: "Minha meta" }], total: 1 };
    if (body.action === "feedback")
      return {
        rows: [
          {
            id: "feedback",
            user_id: student.id,
            name: "Estudante",
            email: student.email,
            category: "Sugestão",
            message: "Melhorar os exercícios",
            created_at: new Date().toISOString(),
          },
        ],
        total: 1,
      };
    return null;
  });
});
afterEach(cleanup);
it("não consulta o servidor na demonstração ou quando falta permissão", () => {
  mocks.mode = "demo";
  const first = show();
  expect(screen.getByText("Administração indisponível na demonstração.")).toBeInTheDocument();
  expect(mocks.request).not.toHaveBeenCalled();
  first.unmount();
  mocks.mode = "real";
  mocks.admin = false;
  show();
  expect(screen.getByText("Acesso restrito")).toBeInTheDocument();
  expect(mocks.request).not.toHaveBeenCalled();
});
it("consulta dados da conta selecionada e exige motivo para banir", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByText("Computação");
  fireEvent.click(screen.getByRole("button", { name: "Banir conta" }));
  const confirm = screen.getByRole("button", { name: "Confirmar ação" });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Motivo da ação"), {
    target: { value: "Teste de moderação" },
  });
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith({
      action: "ban",
      id: student.id,
      days: 7,
      reason: "Teste de moderação",
    }),
  );
});
it("exige APAGAR e permite cancelar exclusão sem chamar o servidor", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByText("Computação");
  fireEvent.click(screen.getByRole("button", { name: "Excluir conta" }));
  fireEvent.change(screen.getByLabelText("Motivo da ação"), {
    target: { value: "Pedido do usuário" },
  });
  const confirm = screen.getByRole("button", { name: "Confirmar ação" });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "APAGAR" },
  });
  expect(confirm).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(mocks.request.mock.calls.some(([body]) => body.action === "delete")).toBe(false);
});
it("exibe feedback enviado pelos usuários", async () => {
  show();
  await screen.findByRole("button", { name: "Gerenciar" });
  fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
  expect(await screen.findByText("Melhorar os exercícios")).toBeInTheDocument();
});
