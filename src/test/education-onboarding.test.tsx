import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  get: vi.fn(),
  insert: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@/lib/repo", () => ({ createRepo: () => mocks }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    ...options,
    useRouteContext: () => ({ user: { id: "student" } }),
  }),
  useNavigate: () => mocks.navigate,
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/navigation/BackLink", () => ({ BackLink: () => null }));
import { Route } from "@/routes/_authenticated/onboarding";
const Page = (Route as unknown as { component: () => ReactNode }).component;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getProfile.mockResolvedValue({
    display_name: "Estudante",
    course: "",
    objective: "Aprender",
    availability: [60, 60, 60, 60, 60, 0, 0],
  });
  mocks.get.mockResolvedValue(null);
  mocks.insert.mockResolvedValue(undefined);
  mocks.updateProfile.mockResolvedValue(undefined);
});
afterEach(cleanup);
it("exige semestre no cadastro técnico e salva a seleção sem inventar disciplinas", async () => {
  render(<Page />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /Ir para o painel/ })).toBeEnabled(),
  );
  expect(screen.getByLabelText("Semestre atual")).toBeRequired();
  fireEvent.change(screen.getByLabelText("Curso"), { target: { value: "Mecatrônica" } });
  fireEvent.change(screen.getByLabelText("Semestre atual"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: /Ir para o painel/ }));
  await waitFor(() =>
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        education: { level: "technical", year: 2, course_name: "Mecatrônica", extra_subjects: [] },
        onboarded: true,
      }),
    ),
  );
  expect(mocks.insert).not.toHaveBeenCalled();
});
it("cria todas as matérias comuns do ensino médio e as específicas informadas", async () => {
  render(<Page />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /Ir para o painel/ })).toBeEnabled(),
  );
  fireEvent.change(screen.getByLabelText("O que você estuda?"), { target: { value: "secondary" } });
  fireEvent.change(screen.getByLabelText("Ano escolar"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(/Outras matérias/), { target: { value: "Espanhol" } });
  fireEvent.click(screen.getByRole("button", { name: /Ir para o painel/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
  const names = mocks.insert.mock.calls.map((call) => call[1].name);
  expect(names).toEqual(
    expect.arrayContaining([
      "Língua Portuguesa",
      "Matemática",
      "Arte",
      "Educação Física",
      "Língua Inglesa",
      "Biologia",
      "Física",
      "Química",
      "História",
      "Geografia",
      "Filosofia",
      "Sociologia",
      "Educação Digital / Computação",
      "Espanhol",
    ]),
  );
});
