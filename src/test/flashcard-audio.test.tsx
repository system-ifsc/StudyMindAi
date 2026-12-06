import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { FlashcardPractice } from "@/components/sections/FlashcardPractice";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
const audio = vi.hoisted(() => ({ toggle: vi.fn(), stop: vi.fn() }));
vi.mock("@/hooks/use-study-ai", () => ({
  useStudyAI: () => ({ status: "ready", podcastAudio: true, busy: false, error: "" }),
}));
vi.mock("@/hooks/use-podcast-audio", () => ({
  usePodcastAudio: () => ({ ...audio, preparing: false, playing: false, paused: false, error: "" }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("usa áudio IA em Soletrar quando o navegador não dispõe de vozes", async () => {
  vi.stubGlobal("speechSynthesis", { getVoices: () => [], cancel: vi.fn() });
  const repo = createMemoryRepo(demoSeed);
  const cards = await repo.list("flashcards");
  await act(async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DataProvider repo={repo}>
          <FlashcardPractice cards={cards} initialMode="spell" />
        </DataProvider>
      </QueryClientProvider>,
    );
  });
  fireEvent.click(screen.getByRole("button", { name: "Iniciar sessão" }));
  fireEvent.click(screen.getByRole("button", { name: "Ouvir palavra ou resposta" }));
  expect(audio.toggle).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/primeira geração usa créditos/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
