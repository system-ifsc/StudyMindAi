import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it } from "vitest";
import { DataProvider, useInsert, useTable } from "@/hooks/use-data";
import { createMemoryRepo } from "@/lib/repo/memory";
import { demoSeed } from "@/lib/repo/demo-seed";

afterEach(cleanup);
function Subjects() {
  const query = useTable("subjects");
  return <div>{query.data?.map((s) => s.name).join(",") ?? "Carregando"}</div>;
}
it("não exibe dados em cache da conta anterior ao trocar o repositório", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const repo = (name: string) =>
    createMemoryRepo(() => ({ ...demoSeed(), subjects: [{ id: "subject", name, color: "blue" }] }));
  const first = repo("Conta A"),
    second = repo("Conta B");
  const tree = (current: typeof first) => (
    <QueryClientProvider client={client}>
      <DataProvider repo={current}>
        <Subjects />
      </DataProvider>
    </QueryClientProvider>
  );
  const view = render(tree(first));
  await screen.findByText("Conta A");
  view.rerender(tree(second));
  expect(screen.queryByText("Conta A")).toBeNull();
  await screen.findByText("Conta B");
});

it("preserva sessões e cartões sem referências órfãs após excluir disciplina e atividade", async () => {
  const seed = demoSeed();
  const subjectId = seed.subjects[2]!.id;
  const task = seed.tasks.find((r) => r.subject_id === subjectId)!;
  seed.study_sessions[0]!.subject_id = subjectId;
  seed.study_sessions[0]!.task_id = task.id;
  const repo = createMemoryRepo(() => seed);
  await repo.remove("subjects", subjectId);
  expect((await repo.list("tasks")).find((r) => r.id === task.id)?.subject_id).toBeNull();
  expect((await repo.list("flashcards"))[0]!.subject_id).toBeNull();
  expect((await repo.list("study_sessions"))[0]!.subject_id).toBeNull();
  await repo.remove("tasks", task.id);
  expect((await repo.list("study_sessions"))[0]!.task_id).toBeNull();
  expect(await repo.list("study_sessions")).toHaveLength(seed.study_sessions.length);
});

it("salva dois materiais manuais com identidades distintas e preserva o primeiro", async () => {
  const seed = demoSeed();
  seed.profile.education = {
    level: "secondary",
    year: 2,
    course_name: "Ensino médio",
    extra_subjects: [],
  };
  const repo = createMemoryRepo(() => seed);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result, unmount } = renderHook(() => useInsert("materials"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <DataProvider repo={repo}>{children}</DataProvider>
      </QueryClientProvider>
    ),
  });
  const initial = (await repo.list("materials")).length;
  await act(async () => {
    await result.current.mutateAsync({
      name: "Primeiro resumo",
      kind: "txt",
      content: "Um",
      subject_id: null,
    });
    await result.current.mutateAsync({
      name: "Segundo resumo",
      kind: "txt",
      content: "Dois",
      subject_id: null,
    });
  });
  const rows = await repo.list("materials");
  expect(rows).toHaveLength(initial + 2);
  const first = rows.find((r) => r.name === "Primeiro resumo")!;
  const second = rows.find((r) => r.name === "Segundo resumo")!;
  expect(first.academic_key).toContain(`manual|${first.id}`);
  expect(second.academic_key).toContain(`manual|${second.id}`);
  expect(first.academic_key).not.toBe(second.academic_key);
  expect(first.content).toBe("Um");
  unmount();
  client.clear();
});
