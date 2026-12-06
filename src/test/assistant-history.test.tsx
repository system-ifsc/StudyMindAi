import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { Assistant } from "@/components/sections/Assistant";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
vi.mock("@/lib/auth/client", () => ({
  auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) },
}));
vi.mock("@/lib/image-extract", () => ({
  extractImageText: vi.fn(async () => "Texto reconhecido da foto"),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("retoma conversa e feedback por Repo depois de desmontar a tela", async () => {
  const memory = createMemoryRepo(demoSeed);
  const repo = { ...memory, mode: "real" as const };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) =>
      Response.json(
        options?.method === "POST"
          ? {
              text: "Uma explicação real de teste.",
              sources: [
                { name: "Fonte A", id: null },
                { name: "Fonte B", id: null },
              ],
            }
          : { configured: true },
      ),
    ),
  );
  const tree = () => (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <Assistant />
      </DataProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  await waitFor(() => expect(screen.getByLabelText("Pergunta")).not.toBeDisabled());
  fireEvent.change(screen.getByLabelText("Pergunta"), { target: { value: "Explique SQL" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Enviar" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  await screen.findByText("Uma explicação real de teste.");
  await waitFor(() => expect(screen.getByRole("button", { name: "Útil" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Útil" }));
  await waitFor(async () => expect(await repo.list("study_message_feedback")).toHaveLength(1));
  view.unmount();
  render(tree());
  expect(screen.queryByRole("button", { name: "Contexto do estudo" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abrir conversas" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Explique SQL/ }));
  await screen.findByText("Uma explicação real de teste.");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Útil" })).toHaveAttribute("aria-pressed", "true"),
  );
  expect(await repo.list("study_messages")).toHaveLength(2);
  const savedSources = await repo.list("study_message_sources");
  expect(savedSources).toHaveLength(2);
  expect(new Set(savedSources.map((s) => s.id)).size).toBe(2);
  expect(screen.getByText(/\[1\] Fonte A, \[2\] Fonte B/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abrir conversas" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Nova conversa" })).not.toBeDisabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
  expect(screen.getByRole("heading", { name: "Como posso ajudar?" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abrir conversas" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Explique SQL/ }));
  await screen.findByText("Uma explicação real de teste.");
  fireEvent.click(screen.getByRole("button", { name: "Abrir conversas" }));
  fireEvent.click(screen.getByRole("button", { name: "Renomear Explique SQL" }));
  fireEvent.change(screen.getByLabelText("Nome da conversa"), { target: { value: "   " } });
  expect(screen.getByRole("button", { name: "Salvar nome" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar renomeação" }));
  expect((await repo.list("study_conversations"))[0]!.title).toBe("Explique SQL");
  fireEvent.click(screen.getByRole("button", { name: "Renomear Explique SQL" }));
  fireEvent.change(screen.getByLabelText("Nome da conversa"), {
    target: { value: "  Revisão de SQL  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Salvar nome" }));
  await screen.findByRole("button", { name: "Renomear Revisão de SQL" }, { timeout: 5000 });
  expect((await repo.list("study_conversations"))[0]!.title).toBe("Revisão de SQL");
  expect(await repo.list("study_messages")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Excluir Revisão de SQL" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(await repo.list("study_conversations")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Excluir Revisão de SQL" }));
  fireEvent.click(screen.getByRole("button", { name: /^Excluir$/ }));
  await waitFor(async () => expect(await repo.list("study_conversations")).toHaveLength(0));
  expect(await repo.list("study_messages")).toHaveLength(0);
  expect(await repo.list("study_message_sources")).toHaveLength(0);
  expect(await repo.list("study_message_feedback")).toHaveLength(0);
  await screen.findByText("Nenhuma conversa ainda.");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(screen.getByRole("heading", { name: "Como posso ajudar?" })).toBeInTheDocument();
}, 25000);

it("oferece câmera, fotos e arquivos e guarda a foto para análise visual", async () => {
  vi.stubGlobal("URL", { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() });
  const repo = { ...createMemoryRepo(demoSeed), mode: "real" as const };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) =>
      Response.json(
        options?.method === "POST"
          ? { text: "Explicação da foto.", sources: [] }
          : { configured: true },
      ),
    ),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <Assistant />
      </DataProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByLabelText("Selecionar foto")).not.toHaveAttribute("capture");
  const trigger = screen.getByRole("button", { name: "Anexar arquivo de estudo" });
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  await screen.findByRole("menuitem", { name: /Câmera/ });
  expect(screen.getByRole("menuitem", { name: /Fotos/ })).toBeInTheDocument();
  expect(screen.getByRole("menuitem", { name: /Arquivos/ })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  const file = new File(["image"], "exercicio.jpg", { type: "image/jpeg" });
  fireEvent.change(screen.getByLabelText("Selecionar foto"), { target: { files: [file] } });
  await screen.findByRole("button", { name: "Remover anexo da conversa" });
  const material = (await repo.list("materials")).find((row) => row.name === file.name);
  expect(material?.content).toContain("Imagem anexada para análise visual");
  const files = await repo.list("material_files");
  expect(
    files.some((row) => row.material_id === material?.id && row.original_name === file.name),
  ).toBe(true);
  expect(screen.queryByText(file.name)).not.toBeInTheDocument();
  expect(await screen.findByAltText(file.name)).toHaveAttribute("src", "blob:photo");
  fireEvent.change(screen.getByPlaceholderText("Envie uma mensagem…"), {
    target: { value: "Explique a foto" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Remover anexo da conversa" }),
    ).not.toBeInTheDocument(),
  );
  expect(await screen.findByAltText(file.name)).toBeInTheDocument();
  const sentSources = await repo.list("study_message_sources");
  expect(sentSources.some((source) => source.material_id === material?.id)).toBe(true);
  await screen.findByText("Explicação da foto.");
  await waitFor(() => expect(screen.getByLabelText("Pergunta")).not.toBeDisabled());
  fireEvent.change(screen.getByLabelText("Pergunta"), {
    target: { value: "Agora explique outro assunto" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  await waitFor(() =>
    expect(
      vi.mocked(fetch).mock.calls.filter(([, options]) => options?.method === "POST"),
    ).toHaveLength(2),
  );
  const requests = vi
    .mocked(fetch)
    .mock.calls.filter(([, options]) => options?.method === "POST")
    .map(([, options]) => JSON.parse(options!.body as string));
  expect(requests[0].material_id).toBe(material?.id);
  expect(requests[1].material_id).toBeNull();
  await waitFor(async () => {
    const users = (await repo.list("study_messages")).filter((message) => message.role === "user");
    expect(users).toHaveLength(2);
    const sources = await repo.list("study_message_sources");
    expect(sources.filter((source) => source.message_id === users[1]!.id)).toHaveLength(0);
  });
  expect(
    (await repo.list("study_conversations")).find(
      (conversation) => conversation.title === "Explique a foto",
    )?.material_id,
  ).toBeNull();
}, 15000);

it("mostra a imagem enviada ao reabrir a conversa", async () => {
  vi.stubGlobal("URL", { createObjectURL: () => "blob:saved-photo", revokeObjectURL: vi.fn() });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ configured: true })),
  );
  const repo = { ...createMemoryRepo(demoSeed), mode: "real" as const };
  const conversationId = crypto.randomUUID();
  const materialId = crypto.randomUUID();
  const messageId = crypto.randomUUID();
  await repo.insert("materials", {
    id: materialId,
    name: "grafico.png",
    kind: "md",
    content: "Imagem anexada.",
    subject_id: null,
  });
  await repo.uploadMaterialFile(
    materialId,
    new File(["photo"], "grafico.png", { type: "image/png" }),
  );
  await repo.insert("study_conversations", {
    id: conversationId,
    title: "Análise do gráfico",
    subject_id: null,
    material_id: null,
    task_id: null,
    mode: "tutor",
    level: "intermediate",
  });
  await repo.insert("study_messages", {
    id: messageId,
    client_id: messageId,
    conversation_id: conversationId,
    role: "user",
    content: "Explique este gráfico",
    model: null,
  });
  await repo.insert("study_message_sources", {
    id: crypto.randomUUID(),
    message_id: messageId,
    material_id: materialId,
    title: "[1] grafico.png",
    url: null,
    excerpt: "",
    page_number: null,
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <Assistant />
      </DataProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Abrir conversas" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Análise do gráfico/ }));
  expect(await screen.findByAltText("grafico.png")).toHaveAttribute("src", "blob:saved-photo");
  expect(screen.getByText("Explique este gráfico")).toBeInTheDocument();
});
