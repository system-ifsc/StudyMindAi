import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { Flashcards } from "@/components/sections/Flashcards";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

// Exercise the real Repo contract and query invalidation through the whole screen.
afterEach(cleanup);
it(
  "permite criar, buscar, editar, favoritar, exportar e excluir cartões pela central",
  { timeout: 20000 },
  async () => {
    const repo = createMemoryRepo(demoSeed);
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DataProvider repo={repo}>
          <Flashcards />
        </DataProvider>
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Adicionar cartão" }, { timeout: 10000 });
    const selection = screen.getByLabelText("Conjunto de flashcards") as HTMLSelectElement;
    fireEvent.change(selection, { target: { value: selection.options[1]!.value } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar cartão" }));
    fireEvent.change(screen.getByLabelText("Frente (pergunta)"), {
      target: { value: "Pergunta exclusiva" },
    });
    fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
      target: { value: "Resposta exclusiva" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar cartões" }), {
      target: { value: "Pergunta exclusiva" },
    });
    const row = (await screen.findByText("Pergunta exclusiva")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Editar cartão" }));
    fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
      target: { value: "Resposta corrigida" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await screen.findByText("Resposta corrigida");
    fireEvent.click(within(row).getByRole("button", { name: "Favoritar" }));
    await within(row).findByRole("button", { name: "Remover favorito" });
    fireEvent.click(screen.getByRole("button", { name: "Somente favoritos" }));
    expect(screen.getByText("Pergunta exclusiva")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Importar / exportar" }));
    expect(screen.getByRole("button", { name: "Exportar JSON" })).toBeEnabled();
    fireEvent.click(within(row).getByRole("button", { name: "Excluir cartão" }));
    fireEvent.click(within(row).getByRole("button", { name: "Cancelar exclusão" }));
    expect(screen.getByText("Pergunta exclusiva")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Excluir cartão" }));
    fireEvent.click(within(row).getByRole("button", { name: "Confirmar exclusão" }));
    await waitFor(() => expect(screen.queryByText("Pergunta exclusiva")).not.toBeInTheDocument());
    expect((await repo.list("flashcards")).some((c) => c.front === "Pergunta exclusiva")).toBe(
      false,
    );
  },
);

it("registra a sessão ao voltar aos modos depois de responder", async () => {
  const repo = createMemoryRepo(demoSeed);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DataProvider repo={repo}>
        <Flashcards />
      </DataProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Estudar: Flashcards" }));
  fireEvent.click(await screen.findByRole("button", { name: "Iniciar sessão" }));
  fireEvent.click(screen.getByRole("button", { name: "Virar cartão" }));
  fireEvent.click(screen.getByRole("button", { name: "Sei" }));
  await screen.findByText("Resposta correta!");
  fireEvent.click(screen.getByRole("button", { name: "← Voltar aos modos" }));
  await screen.findByRole("button", { name: "Estudar: Flashcards" });
  expect(
    (await repo.list("study_sessions")).filter((s) => s.title === "Flashcards · Flashcards"),
  ).toHaveLength(1);
});
