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
    if (body.action === "plan_status")
      return {
        plan: "free",
        allowance: 15,
        used: 2,
        remaining: 13,
        renewsAt: "2027-01-01T00:00:00Z",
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

function bulkAccounts() {
  const second = {
    ...student,
    id: "22222222-2222-4222-8222-222222222222",
    email: "second@example.com",
  };
  const admin = {
    ...student,
    id: "33333333-3333-4333-8333-333333333333",
    email: "admin@example.com",
    admin: true,
  };
  const original = mocks.request.getMockImplementation()!;
  mocks.request.mockImplementation(async (body) =>
    body.action === "accounts"
      ? {
          users: [student, second, admin],
          total: 3,
          overview: { total: 3, online: 0, banned: 0, unconfirmed: 0, sessions: 0, materials: 0 },
        }
      : original(body),
  );
  return { second };
}
it("seleciona a página sem administradores e bane cada conta com o motivo escolhido", async () => {
  const { second } = bulkAccounts();
  show();
  await screen.findByLabelText("Selecionar student@example.com");
  expect(screen.getByLabelText("Selecionar admin@example.com")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Selecionar contas desta página"));
  expect(screen.getByText("2 selecionada(s)")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Banir selecionadas" }));
  fireEvent.change(screen.getByLabelText("Motivo da ação"), {
    target: { value: "Moderação em lote" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar ação" }));
  await waitFor(() => {
    expect(mocks.request).toHaveBeenCalledWith({
      action: "ban",
      id: student.id,
      days: 7,
      reason: "Moderação em lote",
    });
    expect(mocks.request).toHaveBeenCalledWith({
      action: "ban",
      id: second.id,
      days: 7,
      reason: "Moderação em lote",
    });
    expect(screen.queryByText("2 selecionada(s)")).not.toBeInTheDocument();
  });
});
it("exclusão em lote exige APAGAR e cancelamento não exclui contas", async () => {
  bulkAccounts();
  show();
  await screen.findByLabelText("Selecionar student@example.com");
  fireEvent.click(screen.getByLabelText("Selecionar contas desta página"));
  fireEvent.click(screen.getByRole("button", { name: "Excluir selecionadas" }));
  fireEvent.change(screen.getByLabelText("Motivo da ação"), {
    target: { value: "Limpeza em lote" },
  });
  expect(screen.getByRole("button", { name: "Confirmar ação" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "APAGAR" },
  });
  expect(screen.getByRole("button", { name: "Confirmar ação" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(mocks.request.mock.calls.some(([body]) => body.action === "delete")).toBe(false);
});
it("mantém apenas falhas selecionadas e não repete operações concluídas", async () => {
  const { second } = bulkAccounts();
  const original = mocks.request.getMockImplementation()!;
  let attempts = 0;
  mocks.request.mockImplementation(async (body) => {
    if (body.action === "ban") {
      if (body.id === second.id && ++attempts === 1) throw new Error("temporário");
      return {};
    }
    return original(body);
  });
  show();
  await screen.findByLabelText("Selecionar student@example.com");
  fireEvent.click(screen.getByLabelText("Selecionar contas desta página"));
  fireEvent.click(screen.getByRole("button", { name: "Banir selecionadas" }));
  fireEvent.change(screen.getByLabelText("Motivo da ação"), {
    target: { value: "Moderação em lote" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar ação" }));
  await screen.findByRole("alert");
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar ação" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Confirmar ação" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(
    mocks.request.mock.calls.filter(([body]) => body.action === "ban" && body.id === student.id),
  ).toHaveLength(1);
  expect(
    mocks.request.mock.calls.filter(([body]) => body.action === "ban" && body.id === second.id),
  ).toHaveLength(2);
});

it("atribui um plano com motivo e prazo sem oferecer alteração pelo perfil", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByText("Free: 13 de 15 créditos disponíveis.");
  const apply = screen.getByRole("button", { name: "Aplicar plano" });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox", { name: "Novo plano" }), {
    target: { value: "premium_plus" },
  });
  fireEvent.change(screen.getByLabelText("Válido até (opcional, UTC)"), {
    target: { value: "2027-03-01" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Motivo da alteração do plano" }), {
    target: { value: "Licença confirmada" },
  });
  fireEvent.click(apply);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith({
      action: "plan",
      id: student.id,
      plan: "premium_plus",
      expires_at: "2027-03-01T23:59:59.000Z",
      reason: "Licença confirmada",
    }),
  );
});

it("permite informar quantidade livre de créditos extras com motivo", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Gerenciar" }));
  await screen.findByText("Free: 13 de 15 créditos disponíveis.");
  const add = screen.getByRole("button", { name: "Adicionar créditos" });
  expect(add).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton", { name: "Quantidade de créditos" }), {
    target: { value: "5000" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Motivo da concessão de créditos" }), {
    target: { value: "Bônus de estudos" },
  });
  fireEvent.click(add);
  await waitFor(() =>
    expect(mocks.request).toHaveBeenCalledWith({
      action: "credit_grant",
      id: student.id,
      amount: 5000,
      request_id: expect.any(String),
      reason: "Bônus de estudos",
    }),
  );
});
