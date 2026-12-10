import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  repo: { mode: "real", deleteAccount: vi.fn() },
  signOut: vi.fn(),
}));
vi.mock("@/lib/auth/client", () => ({ auth: { signOut: mocks.signOut } }));
vi.mock("@/hooks/use-tutorial", () => ({ useTutorial: () => vi.fn() }));
vi.mock("@/hooks/use-data", () => ({
  useRepo: () => mocks.repo,
  useProfile: () => ({ data: null }),
  useSave: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: null, isLoading: false }),
  useQueryClient: () => ({ clear: vi.fn(), cancelQueries: vi.fn() }),
}));
vi.mock("@/components/sections/AcademicProfile", () => ({ AcademicProfile: () => null }));
vi.mock("@/components/sections/Preferences", () => ({
  PreferencesSettings: ({
    sections,
  }: {
    sections: { key: string; content: React.ReactNode }[];
  }) => (
    <>
      {sections.map((section) => (
        <div key={section.key}>{section.content}</div>
      ))}
    </>
  ),
}));
import { Settings } from "@/components/sections/Settings";
beforeEach(() => {
  mocks.repo.mode = "real";
  vi.clearAllMocks();
});
afterEach(cleanup);
it("exige digitar APAGAR e permite cancelar sem excluir", () => {
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "Apagar minha conta" }));
  const confirm = screen.getByRole("button", { name: "Apagar conta definitivamente" });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "apaga" },
  });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "APAGAR" },
  });
  expect(confirm).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Manter minha conta" }));
  expect(mocks.repo.deleteAccount).not.toHaveBeenCalled();
});
it("mostra falhas sem encerrar a sessão nem fechar a confirmação", async () => {
  mocks.repo.deleteAccount.mockRejectedValueOnce(new Error("Tente novamente mais tarde."));
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "Apagar minha conta" }));
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "APAGAR" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Apagar conta definitivamente" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Tente novamente mais tarde."),
  );
  expect(mocks.repo.deleteAccount).toHaveBeenCalledWith("APAGAR");
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
});
it("não oferece exclusão de conta na demonstração", () => {
  mocks.repo.mode = "demo";
  render(<Settings />);
  expect(screen.queryByRole("button", { name: "Apagar minha conta" })).not.toBeInTheDocument();
});

it("aceita a confirmação em minúsculas e com espaços, enviando a palavra canônica", async () => {
  mocks.repo.deleteAccount.mockRejectedValueOnce(new Error("Falha simulada para manter a tela"));
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "Apagar minha conta" }));
  fireEvent.change(screen.getByLabelText("Digite APAGAR para confirmar"), {
    target: { value: "  apagar  " },
  });
  expect(screen.getByRole("button", { name: "Apagar conta definitivamente" })).toBeEnabled();
  fireEvent.submit(screen.getByLabelText("Digite APAGAR para confirmar").closest("form")!);
  await waitFor(() => expect(mocks.repo.deleteAccount).toHaveBeenCalledWith("APAGAR"));
});
