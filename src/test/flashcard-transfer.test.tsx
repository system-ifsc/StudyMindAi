import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { FlashcardTransfer } from "@/components/sections/FlashcardTransfer";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
afterEach(cleanup);
it.each(["csv", "json"])(
  "importa texto %s e retoma uma falha sem duplicar cartões",
  async (format) => {
    const repo = createMemoryRepo(() => ({ ...demoSeed(), flashcards: [] }));
    const original = repo.insert.bind(repo);
    let calls = 0;
    repo.insert = async (table, row) => {
      if (table === "flashcards" && ++calls === 2) throw new Error("Falha temporária");
      return original(table, row);
    };
    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <DataProvider repo={repo}>
            <FlashcardTransfer cards={[]} subject={null} />
          </DataProvider>
        </QueryClientProvider>,
      );
    });
    fireEvent.change(screen.getByLabelText("Formato do texto"), { target: { value: format } });
    const cards = [
      { front: "Primeiro", back: "Um" },
      { front: "Segundo", back: "Dois" },
    ];
    fireEvent.change(screen.getByLabelText("Cartões para importar"), {
      target: {
        value: format === "json" ? JSON.stringify(cards) : "front,back\nPrimeiro,Um\nSegundo,Dois",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Prévia do texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar importação" }));
    await screen.findByRole("alert");
    expect(await repo.list("flashcards")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar importação" }));
    await screen.findByRole("button", { name: "Importado" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await repo.list("flashcards")).toHaveLength(2);
  },
);
