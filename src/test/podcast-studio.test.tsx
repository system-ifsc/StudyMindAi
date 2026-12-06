import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
import { PodcastStudio } from "@/components/sections/PodcastStudio";
const ai = vi.hoisted(() => ({
  status: "ready",
  podcastAudio: false,
  busy: false,
  demo: false,
  error: "",
  request: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/hooks/use-study-ai", () => ({ useStudyAI: () => ai }));
const speech = {
  cancel: vi.fn(),
  speak: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  getVoices: () => [{ lang: "pt-BR", voiceURI: "pt-test", name: "Português de teste" }],
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};
beforeEach(() => {
  ai.status = "ready";
  ai.podcastAudio = false;
  ai.request.mockResolvedValue({
    output: {
      type: "text",
      title: "HTML",
      content:
        "## Introdução\nApresentador: Vamos conhecer HTML.\nTutor: HTML estrutura páginas da web.",
    },
  });
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function setup(materials: import("@/lib/core/types").Material[] = []) {
  const repo = createMemoryRepo(() => ({ ...demoSeed(), materials }));
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <DataProvider repo={repo}>
        <PodcastStudio />
      </DataProvider>
    </QueryClientProvider>,
  );
  return repo;
}
it("gera por tema, reproduz, pausa, salva e reabre um episódio", async () => {
  const repo = setup();
  await screen.findByText(/Informática para Internet/);
  expect(screen.queryByRole("button", { name: "Sistema solar" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("heading", { name: "HTML" });
  expect(ai.request).toHaveBeenCalledWith(
    expect.objectContaining({
      tool: "podcast",
      topic: "HTML",
      reading_minutes: 3,
      difficulty: "simple",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  expect(speech.speak).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Pausar podcast" }));
  expect(speech.pause).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  expect(speech.resume).toHaveBeenCalledTimes(1);

  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  expect(await repo.list("materials")).toEqual([
    expect.objectContaining({ folder: "Podcasts", name: "HTML" }),
  ]);
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  fireEvent.change(screen.getByRole("textbox", { name: "Buscar episódios" }), {
    target: { value: "inexistente" },
  });
  expect(screen.getByText(/Nenhum episódio encontrado/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Buscar episódios" }), {
    target: { value: "html" },
  });
  fireEvent.click(screen.getAllByRole("button", { name: /HTML.*Abrir episódio/ }).at(-1)!);
  expect(screen.getByRole("button", { name: "Salvo na biblioteca" })).toBeDisabled();
});
it("mostra IA indisponível sem gerar conteúdo", async () => {
  ai.status = "off";
  setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  expect(screen.getByRole("button", { name: "Criar meu podcast" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("IA está indisponível");
  expect(ai.request).not.toHaveBeenCalled();
});
it("apresenta falha de geração e permite tentar novamente", async () => {
  ai.request.mockRejectedValue(new Error("Provedor temporariamente indisponível"));
  setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Provedor temporariamente indisponível"),
  );
  expect(screen.getByRole("button", { name: "Criar meu podcast" })).toBeEnabled();
});
it("permite ouvir com a voz do dispositivo se a reprodução por IA estiver indisponível", async () => {
  ai.podcastAudio = true;
  setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  fireEvent.click(await screen.findByRole("button", { name: "Ouvir com voz do dispositivo" }));
  expect(speech.speak).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "Voltar ao áudio IA" })).toBeInTheDocument();
});

async function savedEpisode() {
  const repo = setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  await screen.findByRole("button", { name: "Apagar episódio: HTML", hidden: true });
  return repo;
}
it("cancela sem apagar e confirma a exclusão do episódio em reprodução", async () => {
  const repo = await savedEpisode();
  const [material] = await repo.list("materials");
  await repo.uploadMaterialFile(
    material!.id,
    new File(["test audio"], "podcast.wav", { type: "audio/wav" }),
  );
  const [audioFile] = await repo.list("material_files");
  const remove = vi.spyOn(repo, "remove");
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio: HTML" }));
  expect(screen.getByRole("alertdialog")).toHaveTextContent("HTML");
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(await repo.list("materials")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Ouvir" }));
  expect(screen.getByRole("button", { name: "Pausar podcast" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio: HTML" }));
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(await repo.list("materials")).toHaveLength(0);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(await repo.list("material_files")).toHaveLength(0);
  await expect(repo.downloadMaterialFile(audioFile!.id)).rejects.toThrow("Arquivo não encontrado");
  expect(speech.cancel).toHaveBeenCalled();
  expect(screen.queryByRole("heading", { name: "HTML" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Apagar episódio: HTML" })).not.toBeInTheDocument();
});
it("mantém o episódio quando a exclusão falha e permite tentar novamente", async () => {
  const repo = await savedEpisode();
  vi.spyOn(repo, "remove").mockRejectedValueOnce(new Error("Falha ao apagar. Tente novamente."));
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio: HTML" }));
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Falha ao apagar");
  expect(await repo.list("materials")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Apagar episódio" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(await repo.list("materials")).toHaveLength(0);
});

it("abre e fecha ajustes, preserva as seleções e gera com duração e nível escolhidos", async () => {
  setup();
  await screen.findByText(/Informática para Internet/);
  const toggle = screen.getByRole("button", { name: "Ajustar duração e nível" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  fireEvent.change(screen.getByLabelText("Duração aproximada"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Nível da explicação"), { target: { value: "advanced" } });
  fireEvent.click(toggle);
  expect(screen.queryByRole("region", { name: "Duração e nível" })).not.toBeInTheDocument();
  expect(screen.getByText("Conversa aprofundada · 8 min · Quero aprofundar")).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.getByLabelText("Duração aproximada")).toHaveValue("8");
  expect(screen.getByLabelText("Nível da explicação")).toHaveValue("advanced");
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  expect(ai.request).toHaveBeenCalledWith(
    expect.objectContaining({ reading_minutes: 8, difficulty: "advanced" }),
  );
});

it("gera resumo breve com uma voz e preserva duração compatível ao trocar o formato", async () => {
  setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.click(screen.getByRole("button", { name: "Ajustar duração e nível" }));
  fireEvent.click(screen.getByRole("radio", { name: /Resumo breve/ }));
  expect(screen.getByLabelText("Duração aproximada")).toHaveValue("1");
  fireEvent.change(screen.getByLabelText("Duração aproximada"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("radio", { name: /Debate/ }));
  expect(screen.getByLabelText("Duração aproximada")).toHaveValue("3");
  fireEvent.click(screen.getByRole("radio", { name: /Resumo breve/ }));
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  expect(ai.request).toHaveBeenCalledWith(
    expect.objectContaining({ podcast_format: "brief", reading_minutes: 1 }),
  );
});
it("gera com fontes selecionadas e foco personalizado sem exigir tema", async () => {
  const material = {
    id: crypto.randomUUID(),
    kind: "md" as const,
    name: "Aula de HTML",
    content: "HTML estrutura páginas e permite organizar títulos.",
  };
  setup([material]);
  await screen.findByText(/Informática para Internet/);
  fireEvent.click(screen.getByRole("button", { name: "Minhas fontes" }));
  expect(screen.getByRole("button", { name: "Criar meu podcast" })).toBeDisabled();
  fireEvent.click(await screen.findByRole("checkbox", { name: material.name }));
  fireEvent.click(screen.getByRole("button", { name: "Ajustar duração e nível" }));
  fireEvent.click(screen.getByRole("radio", { name: /Análise crítica/ }));
  fireEvent.change(screen.getByLabelText("O que os apresentadores devem destacar? (opcional)"), {
    target: { value: "Compare os exemplos da aula" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  expect(ai.request).toHaveBeenCalledWith(
    expect.objectContaining({
      material_ids: [material.id],
      podcast_format: "critique",
      podcast_focus: "Compare os exemplos da aula",
    }),
  );
  expect(ai.request.mock.calls[0]?.[0]).not.toHaveProperty("topic");
});
it("pausa o episódio para responder uma pergunta usando o roteiro salvo", async () => {
  const repo = await savedEpisode();
  const [episode] = await repo.list("materials");
  ai.request.mockResolvedValueOnce({ text: "HTML organiza o conteúdo com elementos." });
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  fireEvent.change(screen.getByLabelText("Sua pergunta"), {
    target: { value: "O que são elementos?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Perguntar sobre o episódio" }));
  expect(await screen.findByText("HTML organiza o conteúdo com elementos.")).toBeInTheDocument();
  expect(speech.pause).toHaveBeenCalledTimes(1);
  expect(ai.request).toHaveBeenLastCalledWith(
    expect.objectContaining({ action: "chat", material_id: episode!.id }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  expect(speech.resume).toHaveBeenCalledTimes(1);
});

it("mantém criação, reprodução e biblioteca no mesmo espaço sem mostrar tudo junto", async () => {
  await savedEpisode();
  fireEvent.click(screen.getByRole("button", { name: "Ouvir podcast" }));
  const cancelled = speech.cancel.mock.calls.length;
  expect(screen.queryByRole("textbox", { name: "Tema do episódio" })).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Reprodutor do podcast" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Criar" }));
  expect(speech.cancel).toHaveBeenCalledTimes(cancelled);
  expect(screen.getByLabelText("Tema do episódio")).toHaveValue("HTML");
  expect(screen.queryByRole("region", { name: "Reprodutor do podcast" })).not.toBeInTheDocument();
  expect(screen.queryByRole("radio", { name: /Conversa aprofundada/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  expect(screen.getByRole("button", { name: /HTML.*Abrir episódio/ })).toBeVisible();
  expect(screen.queryByLabelText("Tema do episódio")).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /HTML.*Abrir episódio/ }));
  expect(screen.getByRole("region", { name: "Reprodutor do podcast" })).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Buscar episódios" })).not.toBeInTheDocument();
});
it("mostra um caminho para criar o primeiro episódio na biblioteca vazia", async () => {
  setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  expect(screen.getByText("Sua biblioteca começa aqui")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Criar meu primeiro episódio" }));
  expect(screen.getByLabelText("Tema do episódio")).toBeVisible();
});

it("salva mais de um episódio no mesmo curso com identidades distintas", async () => {
  const repo = setup();
  await screen.findByText(/Informática para Internet/);
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "HTML" } });
  fireEvent.click(screen.getByRole("button", { name: "Criar meu podcast" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  fireEvent.click(screen.getByRole("button", { name: "Criar" }));
  fireEvent.change(screen.getByLabelText("Tema do episódio"), { target: { value: "CSS" } });
  fireEvent.click(screen.getByRole("button", { name: "Gerar novo episódio" }));
  await screen.findByRole("button", { name: "Salvo na biblioteca" });
  const episodes = (await repo.list("materials")).filter((m) => m.folder === "Podcasts");
  expect(episodes).toHaveLength(2);
  expect(new Set(episodes.map((m) => m.academic_key)).size).toBe(2);
  fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
  expect(screen.getAllByRole("button", { name: /HTML.*Abrir episódio/ })).toHaveLength(2);
});
