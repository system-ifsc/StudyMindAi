import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
import { Slide } from "@/components/sections/Slide";
import { newSlideDeck } from "@/lib/core/slides";
const ai = vi.hoisted(() => ({
  status: "ready",
  busy: false,
  demo: false,
  error: "",
  request: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/hooks/use-study-ai", () => ({ useStudyAI: () => ai }));
beforeEach(() => {
  ai.status = "ready";
  ai.demo = false;
  ai.request.mockResolvedValue({
    output: {
      type: "slides",
      deck: {
        ...newSlideDeck(),
        title: "Biologia",
        slides: [
          { title: "A célula", body: "Membrana e núcleo", notes: "Explique as estruturas." },
        ],
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function setup() {
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials: [] }));
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <DataProvider repo={repo}>
        <Slide />
      </DataProvider>
    </QueryClientProvider>,
  );
  return repo;
}
it("solicita slides por tema, abre no editor e salva a apresentação gerada", async () => {
  const repo = setup();
  fireEvent.change(screen.getByLabelText("Qual é o tema?"), {
    target: { value: "Biologia celular" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gerar slides com IA" }));
  await screen.findByRole("heading", { name: "A célula" });
  expect(ai.request).toHaveBeenCalledWith({
    action: "generate",
    tool: "slides",
    count: 6,
    topic: "Biologia celular",
  });
  expect(screen.getByLabelText("Notas do apresentador", { exact: false })).toHaveValue(
    "Explique as estruturas.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await waitFor(async () => expect((await repo.list("materials"))[0]?.name).toBe("Biologia"));
});
it("preserva o rascunho quando o provedor retorna uma apresentação inválida", async () => {
  ai.request.mockResolvedValue({ output: { type: "slides", deck: { slides: [] } } });
  setup();
  fireEvent.change(screen.getByLabelText("Qual é o tema?"), { target: { value: "Biologia" } });
  fireEvent.click(screen.getByRole("button", { name: "Gerar slides com IA" }));
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("heading", { name: "Uma ideia para compartilhar" }),
  ).not.toBeInTheDocument();
});
it("desabilita geração no demo sem chamar a API", () => {
  ai.demo = true;
  ai.status = "off";
  setup();
  expect(screen.getByRole("button", { name: "Gerar slides com IA" })).toBeDisabled();
  expect(
    screen.getByText(/A geração com IA está disponível em uma conta real/),
  ).toBeInTheDocument();
  expect(ai.request).not.toHaveBeenCalled();
});

it("mostra apenas a criação por IA antes de uma apresentação existir", () => {
  setup();
  expect(screen.queryByText("SEUS SLIDES")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Uma ideia para compartilhar" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Gerar slides com IA" })).toBeInTheDocument();
});
