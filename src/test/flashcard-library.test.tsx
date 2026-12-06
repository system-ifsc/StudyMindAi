import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { Flashcards } from "@/components/sections/Flashcards";
import { useState } from "react";
import { FlashcardLibrary } from "@/components/sections/FlashcardLibrary";
import { DataProvider, useTable } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

// Exercise the reusable library directly; it is no longer part of the flashcards home.
function LibraryScreen() {
  const cards = useTable("flashcards");
  const subjects = useTable("subjects");
  const [selected, setSelected] = useState("");
  if (cards.isPending || subjects.isPending) return <p>Carregando…</p>;
  const all = cards.data ?? [];
  const visible = selected
    ? all.filter((card) => JSON.stringify([card.subject_id, card.collection ?? ""]) === selected)
    : all;
  return (
    <FlashcardLibrary
      cards={visible}
      allCards={all}
      selectedSet={selected}
      onSetChange={setSelected}
      subjects={subjects.data ?? []}
      collection={selected ? (visible[0]?.collection ?? "") : ""}
      subject={selected ? (visible[0]?.subject_id ?? null) : null}
    />
  );
}
afterEach(cleanup);
it("separa conjuntos e move apenas os cartões selecionados sem perder revisões", async () => {
  const seed = demoSeed();
  const first = { ...seed.flashcards[0]!, collection: "Biologia", subject_id: null };
  const second = { ...seed.flashcards[1]!, collection: "Matemática", subject_id: null };
  const repo = createMemoryRepo(() => ({ ...seed, flashcards: [first, second] }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DataProvider repo={repo}>
        <LibraryScreen />
      </DataProvider>
    </QueryClientProvider>,
  );
  const biology = await screen.findByRole("region", { name: "Conjunto: Biologia" });
  expect(within(biology).getByText(first.front)).toBeVisible();
  expect(within(biology).queryByText(second.front)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: `Selecionar cartão: ${first.front}` }));
  fireEvent.change(screen.getByLabelText("Nome do conjunto de destino"), {
    target: { value: "Química" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Mover cartões selecionados" }));
  await screen.findByRole("region", { name: "Conjunto: Química" });
  const moved = await repo.get("flashcards", first.id);
  expect(moved?.collection).toBe("Química");
  expect(moved?.back).toBe(first.back);
  expect(moved?.reviews).toEqual(first.reviews);
  expect((await repo.get("flashcards", second.id))?.collection).toBe("Matemática");
});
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
          <LibraryScreen />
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

async function singleCardLibrary() {
  const seed = demoSeed();
  const card = seed.flashcards[0]!;
  const repo = createMemoryRepo(() => ({ ...seed, flashcards: [card] }));
  await act(async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DataProvider repo={repo}>
          <LibraryScreen />
        </DataProvider>
      </QueryClientProvider>,
    );
  });
  fireEvent.click(await screen.findByRole("button", { name: "Editar cartão" }));
  return { repo, card };
}
it("salva a última edição ao fechar antes do temporizador automático", async () => {
  const { repo, card } = await singleCardLibrary();
  fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
    target: { value: "Edição imediatamente antes de fechar" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect((await repo.get("flashcards", card.id))?.back).toBe(
    "Edição imediatamente antes de fechar",
  );
});
it("mantém o editor aberto em falha de gravação e permite repetir o fechamento", async () => {
  const { repo, card } = await singleCardLibrary();
  const original = repo.update.bind(repo);
  let fail = true;
  repo.update = async (table, id, patch) => {
    if (fail) throw new Error("Rede temporariamente indisponível");
    await original(table, id, patch);
  };
  fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
    target: { value: "Correção preservada" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await screen.findByText(/Não salvo: Rede temporariamente indisponível/);
  expect(screen.getByRole("dialog")).toBeVisible();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect((await repo.get("flashcards", card.id))?.back).toBe("Correção preservada");
});
it("não descarta um cartão inválido silenciosamente ao fechar", async () => {
  const { repo, card } = await singleCardLibrary();
  fireEvent.change(screen.getByLabelText("Verso (resposta)"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  await screen.findByText(/Corrija os campos ou descarte/);
  fireEvent.click(screen.getByRole("button", { name: "Descartar alterações pendentes" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect((await repo.get("flashcards", card.id))?.back).toBe(card.back);
});
