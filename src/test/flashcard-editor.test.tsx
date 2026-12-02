import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { FlashcardEditor } from "@/components/sections/FlashcardEditor";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

afterEach(cleanup);
it("salva automaticamente um cartão válido e reaproveita o ID nas próximas edições", async () => {
  const repo = createMemoryRepo(demoSeed);
  const original = (await repo.list("flashcards")).length;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <FlashcardEditor
          card={null}
          subjects={[]}
          collection="Teste"
          subject={null}
          close={() => {}}
        />
      </DataProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Frente (pergunta)"), {
    target: { value: "Pergunta nova" },
  });
  fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
    target: { value: "Resposta nova" },
  });
  await waitFor(async () => expect((await repo.list("flashcards")).length).toBe(original + 1), {
    timeout: 4000,
  });
  const saved = (await repo.list("flashcards")).find((c) => c.front === "Pergunta nova")!;
  fireEvent.change(screen.getByLabelText("Verso (resposta)"), {
    target: { value: "Resposta alterada" },
  });
  await waitFor(
    async () => expect((await repo.get("flashcards", saved.id))?.back).toBe("Resposta alterada"),
    { timeout: 4000 },
  );
  expect((await repo.list("flashcards")).length).toBe(original + 1);
});
