import { modes, type Mode } from "@/components/sections/flashcard-modes";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { FlashcardPractice } from "@/components/sections/FlashcardPractice";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
vi.mock("@/hooks/use-study-ai", () => ({
  useStudyAI: () => ({ status: "off", busy: false, error: "", demo: true }),
}));
afterEach(cleanup);
async function setup(mode: Mode = "cards") {
  const repo = createMemoryRepo(demoSeed);
  const cards = await repo.list("flashcards");
  await act(async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DataProvider repo={repo}>
          <FlashcardPractice cards={cards} initialMode={mode} />
        </DataProvider>
      </QueryClientProvider>,
    );
  });
  return { repo, cards };
}
it(
  "voltar a um cartão avaliado preserva o resultado e não duplica revisões",
  { timeout: 15000 },
  async () => {
    const { repo } = await setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Virar cartão" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Quase" }));
    });
    await screen.findByText("Continue praticando este cartão.");
    const after = await repo.list("flashcards");
    const reviews = after.flatMap((c) => c.reviews ?? []);
    expect(reviews.at(-1)?.grade).toBe(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Próximo cartão" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cartão anterior" }));
    });
    expect(screen.getByText("Continue praticando este cartão.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sei" })).not.toBeInTheDocument();
    expect((await repo.list("flashcards")).flatMap((c) => c.reviews ?? [])).toEqual(reviews);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Encerrar e salvar sessão" }));
    });
    await screen.findByText(/Sessão concluída: 0\/1/);
    await waitFor(async () =>
      expect(
        (await repo.list("study_sessions")).filter((session) =>
          session.title.startsWith("Flashcards ·"),
        ),
      ).toHaveLength(1),
    );
  },
);
it("verdadeiro ou falso registra a resposta sem depender de IA", { timeout: 15000 }, async () => {
  const { repo } = await setup("truth");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Falso" }));
  });
  await screen.findByText("Resposta correta!");
  const reviews = (await repo.list("flashcards")).flatMap((c) => c.reviews ?? []);
  expect(reviews).toHaveLength(1);
  expect(reviews[0]?.grade).toBe(2);
});

it.each(Object.keys(modes) as Mode[])("abre somente o modo %s", async (mode) => {
  await setup(mode);
  expect(screen.getByRole("heading", { name: modes[mode] })).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Modos de estudo" })).not.toBeInTheDocument();
  for (const title of Object.values(modes)) {
    expect(screen.queryByRole("button", { name: title })).not.toBeInTheDocument();
  }
});
