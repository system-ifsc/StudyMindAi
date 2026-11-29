import { test, expect, type Page } from "@playwright/test";

async function api(page: Page, data: unknown) {
  const response = await page.request.post("/api/local", { data });
  expect(response.ok(), await response.text()).toBeTruthy();
  return (await response.json()).data;
}

test.beforeEach(async ({ page }) => {
  const health = await page.request.get("/api/health");
  expect((await health.json()).storage).toBe("reachable");
  await api(page, {
    op: "auth:signup",
    name: "Estudante UI",
    email: `workspace-${crypto.randomUUID()}@example.test`,
    password: "TesteLocal-2026!",
  });
  await api(page, {
    op: "profile:update",
    patch: { onboarded: true, tutorial_completed: true, course: "Informática para Internet" },
  });
});

async function open(page: Page, section: string) {
  await page.goto(`/app/${section}`);
  await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 60000 });
}

test("registra dificuldade, revisita erros e mantém histórico após recarregar", async ({
  page,
}) => {
  await api(page, {
    op: "insert",
    table: "flashcards",
    row: {
      front: "O que SELECT faz?",
      back: "Seleciona dados.",
      subject_id: null,
      due_date: "2020-01-01",
      interval_days: 0,
      ease: 2.5,
      reps: 0,
    },
  });
  await open(page, "flashcards");
  await page.getByRole("button", { name: "Mostrar resposta", exact: true }).first().click();
  await page.getByRole("button", { name: "Errei", exact: true }).click();
  await expect(page.getByText("Tudo revisado por hoje")).toBeVisible();
  await page.getByRole("button", { name: "Revisar cartões errados", exact: true }).click();
  await page.getByRole("button", { name: "Mostrar resposta", exact: true }).first().click();
  await page.getByRole("button", { name: "Bom", exact: true }).click();
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText(/· Errei/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText(/· Bom/)).toBeVisible();
  const cards = await api(page, { op: "list", table: "flashcards" });
  expect(cards[0].reviews).toHaveLength(2);
});

test("biblioteca preserva pasta, favorito e conteúdo, com filtros combinados", async ({ page }) => {
  await api(page, {
    op: "insert",
    table: "materials",
    row: { name: "Aula de SQL", kind: "md", content: "SELECT consulta dados." },
  });
  await open(page, "materiais");
  await page.getByRole("button", { name: "Favoritar: Aula de SQL", exact: true }).click();
  await page.getByRole("button", { name: "Aula de SQL md", exact: true }).click();
  await page.getByLabel("Pasta", { exact: true }).fill("Unidade 1");
  await page.getByRole("button", { name: "Salvar pasta", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Favoritos", exact: true }).click();
  await page.getByLabel("Filtrar por pasta").selectOption("Unidade 1");
  await page.getByLabel("Buscar materiais").fill("SQL");
  await expect(page.getByRole("button", { name: "Aula de SQL md", exact: true })).toBeVisible();
  const rows = await api(page, { op: "list", table: "materials" });
  expect(rows[0]).toMatchObject({
    favorite: true,
    folder: "Unidade 1",
    content: "SELECT consulta dados.",
  });
});

test("simulado oculta gabarito durante a rodada e registra respostas", async ({ page }) => {
  await open(page, "exercicios");
  await page.getByRole("button", { name: /Modo simulado/ }).click();
  await page.getByRole("button", { name: /Começar \(/ }).click();
  await expect(page.getByRole("progressbar", { name: "Progresso dos exercícios" })).toBeVisible();
  await page.getByRole("radio").first().click();
  await expect(page.getByText("Correto!", { exact: true })).toBeHidden();
  await expect(page.getByText("Não foi dessa vez.", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Próxima", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Questão 2 de/ })).toBeVisible();
  const answers = await api(page, { op: "list", table: "quiz_answers" });
  expect(answers).toHaveLength(1);
});

test("importa legenda com tempos reais, reutiliza transcrição e explica indisponibilidade da IA", async ({
  page,
}) => {
  await open(page, "videos");
  await page
    .getByText("Opções avançadas: conferir texto ou importar legendas", { exact: true })
    .click();
  await page.getByLabel("Título da aula").fill("Aula com legendas");
  await page
    .getByLabel("Transcrição ou legendas")
    .fill(
      "WEBVTT\n\n00:00:02.000 --> 00:00:05.000\nSELECT consulta dados.\n\n00:00:06.000 --> 00:00:09.000\nWHERE filtra registros.",
    );
  await page.getByRole("button", { name: "Salvar texto revisado", exact: true }).click();
  await expect(page.getByText("Pronto para estudar.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Salvar texto revisado", exact: true }).click();
  await expect(page.getByText("Transcrição já salva.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gerar com IA", exact: true })).toBeDisabled();
  const rows = await api(page, { op: "list", table: "materials" });
  expect(rows).toHaveLength(1);
  expect(rows[0].content).toContain("[00:00:02] SELECT");
  await page.reload();
  await page.getByRole("button", { name: "Aula com legendas", exact: true }).click();
  await expect(page.getByText("Transcrição · Aula com legendas", { exact: true })).toBeVisible();
});

test("assistente usa streaming simulado, regenera sem duplicar pergunta e persiste histórico", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/assistant", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    requests++;
    const text = `Resposta de teste ${requests}: SELECT consulta dados.`;
    return route.fulfill({
      contentType: "application/x-ndjson",
      body:
        JSON.stringify({ type: "delta", text }) +
        "\n" +
        JSON.stringify({ type: "result", text, sources: [] }) +
        "\n",
    });
  });
  await open(page, "assistente");
  await page.getByLabel("Pergunta", { exact: true }).fill("Explique SQL");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(
    page.getByText("Resposta de teste 1: SELECT consulta dados.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Regenerar", exact: true }).click();
  await expect(
    page.getByText("Resposta de teste 2: SELECT consulta dados.", { exact: true }),
  ).toBeVisible();
  const messages = await api(page, { op: "list", table: "study_messages" });
  expect(messages.filter((m: { role: string }) => m.role === "user")).toHaveLength(1);
  expect(messages.filter((m: { role: string }) => m.role === "assistant")).toHaveLength(2);
});

test("telas não transbordam na largura do dispositivo e mantêm tema escuro", async ({ page }) => {
  for (const section of ["flashcards", "exercicios", "materiais", "assistente", "videos"]) {
    await open(page, section);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Ativar tema escuro", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByLabel("Transcrição ou legendas")).toBeVisible();
});
