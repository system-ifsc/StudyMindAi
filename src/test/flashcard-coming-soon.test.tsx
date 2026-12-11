import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { Flashcards } from "@/components/sections/Flashcards";
import { modes } from "@/components/sections/flashcard-modes";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

afterEach(cleanup);

it.each(Object.values(modes))("abre a prática real para %s", async (name) => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={createMemoryRepo(demoSeed)}>
        <Flashcards />
      </DataProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: `Estudar: ${name}` });
  fireEvent.click(screen.getByRole("button", { name: `Estudar: ${name}` }));
  expect(await screen.findByRole("region", { name: `Chat de ${name}` })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Abrir atividade" }));
  expect(await screen.findByRole("button", { name: "Criar conjunto manualmente" })).toBeVisible();
  expect(
    await screen.findByRole(
      "button",
      {
        name: name === "Associar" ? "Começar associação" : "Iniciar sessão",
      },
      { timeout: 15000 },
    ),
  ).toBeVisible();
  expect(screen.queryByText("Em breve")).not.toBeInTheDocument();
});

it.each(Object.values(modes))("permite abrir %s sem cartões e criar conteúdo", async (name) => {
  const repo = createMemoryRepo(() => ({ ...demoSeed(), flashcards: [] }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <Flashcards />
      </DataProvider>
    </QueryClientProvider>,
  );
  const button = await screen.findByRole("button", { name: `Estudar: ${name}` });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("button", { name: "Abrir atividade" }));
  fireEvent.click(await screen.findByRole("button", { name: "Criar conjunto manualmente" }));
  fireEvent.change(screen.getByLabelText("Título do conjunto"), {
    target: { value: "Meu conjunto" },
  });
  fireEvent.change(screen.getByLabelText("Pergunta 1"), { target: { value: "Quanto é 2 + 2?" } });
  fireEvent.change(screen.getByLabelText("Resposta 1"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Pré-visualizar conjunto" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar e salvar conjunto" }));
  expect(
    await screen.findByRole(
      "button",
      {
        name: name === "Associar" ? "Começar associação" : "Iniciar sessão",
      },
      { timeout: 15000 },
    ),
  ).toBeInTheDocument();
  expect(await repo.list("flashcards")).toHaveLength(1);
});
