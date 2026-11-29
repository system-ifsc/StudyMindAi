import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Videos } from "@/components/sections/Videos";
import { DataProvider } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";
import type { Repo } from "@/lib/repo/types";
const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/media-upload", () => ({ uploadLesson: upload }));
function mount(mode: Repo["mode"] = "real") {
  const repo: Repo = { ...createMemoryRepo(demoSeed), mode };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DataProvider repo={repo}>
        <Videos />
      </DataProvider>
    </QueryClientProvider>,
  );
  return repo;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("avisa antes do envio quando falta transcritor e ainda permite salvar legendas", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ configured: false, mediaUploads: false }))),
  );
  const repo = mount();
  await screen.findByText(/não está configurada neste servidor/);
  fireEvent.change(screen.getByLabelText("Arquivo da aula"), {
    target: { files: [new File(["media"], "aula.mp4")] },
  });
  expect(upload).not.toHaveBeenCalled();
  expect(await screen.findByRole("alert")).toHaveTextContent(/Importe legendas/);
  fireEvent.change(screen.getByLabelText("Transcrição ou legendas"), {
    target: { value: "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nUma aula real." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Usar transcrição" }));
  await screen.findByText(/Pronto para estudar/);
  expect(
    (await repo.list("materials")).some((m) => m.content === "[00:00:01] Uma aula real."),
  ).toBe(true);
});
it("envia vídeo somente quando o servidor confirma suporte e salva a transcrição retornada", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ configured: false, mediaUploads: true }))),
      ),
  );
  upload.mockResolvedValue("[00:00:02] Conteúdo reconhecido.");
  const repo = mount();
  await waitFor(() =>
    expect(screen.queryByText(/Verificando a transcrição/)).not.toBeInTheDocument(),
  );
  const file = new File(["media"], "Aula.mp4");
  fireEvent.change(screen.getByLabelText("Arquivo da aula"), { target: { files: [file] } });
  await waitFor(() =>
    expect(screen.getByLabelText("Transcrição ou legendas")).toHaveValue(
      "[00:00:02] Conteúdo reconhecido.",
    ),
  );
  expect(upload).toHaveBeenCalledWith(file, expect.any(AbortSignal), expect.any(Function));
  fireEvent.click(screen.getByRole("button", { name: "Usar transcrição" }));
  await screen.findByText(/Pronto para estudar/);
  expect((await repo.list("materials")).find((m) => m.name === "Aula")?.content).toContain(
    "Conteúdo reconhecido",
  );
});
it("permite verificar novamente após falha de conexão sem iniciar upload", async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ mediaUploads: true }))),
    );
  vi.stubGlobal("fetch", fetch);
  mount();
  await screen.findByText(/Não foi possível verificar/);
  fireEvent.click(screen.getByRole("button", { name: "Verificar novamente" }));
  await waitFor(() =>
    expect(screen.queryByText(/Não foi possível verificar/)).not.toBeInTheDocument(),
  );
  expect(upload).not.toHaveBeenCalled();
});
it("demonstração não consulta o servidor nem envia vídeos", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  mount("demo");
  await screen.findByText(/Na demonstração, importe legendas/);
  fireEvent.change(screen.getByLabelText("Arquivo da aula"), {
    target: { files: [new File(["media"], "aula.mp4")] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(/desativada na demonstração/);
  expect(fetch).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});
