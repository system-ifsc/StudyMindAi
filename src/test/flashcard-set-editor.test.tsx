import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { FlashcardSetEditor } from "@/components/sections/FlashcardSetEditor";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

afterEach(cleanup);
it("mantém o conjunto como rascunho até confirmar a prévia e persiste a ordem", async () => {
  const repo = createMemoryRepo(demoSeed);
  const before = (await repo.list("flashcards")).length;
  const close = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DataProvider repo={repo}>
        <FlashcardSetEditor subjects={[]} close={close} />
      </DataProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Título do conjunto"), {
    target: { value: "Novo conjunto" },
  });
  fireEvent.change(screen.getByLabelText("Pergunta 1"), { target: { value: "Primeira?" } });
  fireEvent.change(screen.getByLabelText("Resposta 1"), { target: { value: "Primeira resposta" } });
  fireEvent.click(screen.getByText("Adicionar cartão"));
  fireEvent.change(screen.getByLabelText("Pergunta 2"), { target: { value: "Segunda?" } });
  fireEvent.change(screen.getByLabelText("Resposta 2"), { target: { value: "Segunda resposta" } });
  fireEvent.click(screen.getAllByText("Mover para cima")[1]!);
  fireEvent.click(screen.getByText("Pré-visualizar conjunto"));
  expect((await repo.list("flashcards")).length).toBe(before);
  fireEvent.click(screen.getByText("Confirmar e salvar conjunto"));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  const saved = (await repo.list("flashcards"))
    .filter((c) => c.collection === "Novo conjunto")
    .sort((a, b) => a.position! - b.position!);
  expect(saved.map((c) => c.front)).toEqual(["Segunda?", "Primeira?"]);
});
