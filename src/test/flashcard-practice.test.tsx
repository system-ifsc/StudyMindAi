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

it.each(["learn", "exam", "write", "spell", "blocks", "blast"] as Mode[])(
  "avalia e salva uma resposta no modo %s",
  async (mode) => {
    const { repo, cards } = await setup(mode);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
    if (mode === "blocks") {
      fireEvent.click(screen.getByRole("button", { name: /^Selecionar peça 1,/ }));
      fireEvent.click(screen.getByRole("button", { name: "Linha 1, coluna 1, vazia" }));
    }
    const current = cards.find((c) => screen.queryByText(c.front));
    const input = screen.queryByRole("textbox", { name: "Sua resposta" });
    if (input) {
      // The spelling mode intentionally hides the front; an incorrect answer is also persisted.
      fireEvent.change(input, { target: { value: current?.back ?? "Resposta de teste" } });
      fireEvent.click(screen.getByRole("button", { name: "Conferir localmente" }));
    } else {
      expect(current).toBeDefined();
      fireEvent.click(screen.getByRole("button", { name: current!.back }));
    }
    await screen.findByRole("button", {
      name: mode === "blocks" ? "Continuar jogando" : "Próximo cartão",
    });
    expect((await repo.list("flashcards")).flatMap((c) => c.reviews ?? [])).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar e salvar sessão" }));
    await screen.findByText(/Sessão concluída:/);
    expect(
      (await repo.list("study_sessions")).some((s) => s.title === `Flashcards · ${modes[mode]}`),
    ).toBe(true);
  },
);

it("conclui todos os pares do jogo de associação", async () => {
  const { cards } = await setup("match");
  fireEvent.click(screen.getByRole("button", { name: "Começar associação" }));
  const questions = screen.getByRole("group", { name: "Perguntas para associar" });
  for (const card of cards) {
    const question = Array.from(questions.querySelectorAll("button")).find(
      (b) => b.textContent === card.front,
    );
    if (!question) continue;
    fireEvent.click(question);
    fireEvent.click(screen.getByRole("button", { name: card.back }));
  }
  expect(screen.getByText(/Rodada concluída!/)).toBeInTheDocument();
});

it("permite autoavaliar uma resposta com outras palavras sem IA e sem revisão duplicada", async () => {
  const { repo } = await setup("write");
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
  fireEvent.change(screen.getByLabelText("Sua resposta"), {
    target: { value: "Expliquei com minhas palavras" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Mostrar resposta e me avaliar" }));
  expect((await repo.list("flashcards")).flatMap((c) => c.reviews ?? [])).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Minha resposta está correta" }));
  await screen.findByText("Resposta avaliada por você.");
  const reviews = (await repo.list("flashcards")).flatMap((c) => c.reviews ?? []);
  expect(reviews).toHaveLength(1);
  expect(reviews[0]?.grade).toBe(2);
});

it("Blocos alterna encaixe e pergunta, preserva o tabuleiro após erro e salva revisões", async () => {
  const { repo, cards } = await setup("blocks");
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
  expect(screen.queryByText(cards[0]!.front)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Selecionar peça 1,/ }));
  fireEvent.click(screen.getByRole("button", { name: "Linha 1, coluna 1, vazia" }));
  const occupied = screen.getAllByRole("button", { name: /ocupada$/ }).length;
  expect(occupied).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: /^Selecionar peça 2,/ })).toBeDisabled();
  const current = cards.find((c) => screen.queryByText(c.front))!;
  const wrong = cards.find((c) => c.back !== current.back)!;
  fireEvent.click(screen.getByRole("button", { name: wrong.back }));
  fireEvent.click(await screen.findByRole("button", { name: "Continuar jogando" }));
  expect(screen.queryByText(current.front)).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /ocupada$/ })).toHaveLength(occupied);
  expect(screen.getByRole("button", { name: /^Selecionar peça 2,/ })).toBeEnabled();
  expect((await repo.get("flashcards", current.id))?.reviews).toHaveLength(1);
});

it("Soletrar permite se avaliar mesmo sem síntese de voz", async () => {
  const { repo } = await setup("spell");
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
  fireEvent.click(screen.getByRole("button", { name: "Ouvir palavra ou resposta" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Síntese de voz indisponível");
  fireEvent.click(screen.getByRole("button", { name: "Mostrar resposta e me avaliar" }));
  fireEvent.click(screen.getByRole("button", { name: "Preciso revisar" }));
  await screen.findByText("Compare sua resposta com a referência.");
  expect((await repo.list("flashcards")).flatMap((c) => c.reviews ?? [])).toHaveLength(1);
});
