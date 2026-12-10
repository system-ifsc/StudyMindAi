import { test, expect, type Page } from "@playwright/test";

async function account(page: Page) {
  expect((await (await page.request.get("/api/health")).json()).storage).toBe("reachable");
  const created = await page.request.post("/api/local", {
    data: {
      op: "auth:signup",
      name: "Auditoria local",
      email: `audit-${crypto.randomUUID()}@example.test`,
      password: "Audit-local-2026!",
    },
  });
  expect(created.ok()).toBeTruthy();
  expect(
    (
      await page.request.post("/api/local", {
        data: { op: "profile:update", patch: { onboarded: true, tutorial_completed: true } },
      })
    ).ok(),
  ).toBeTruthy();
}
async function list(page: Page, table: string) {
  const response = await page.request.post("/api/local", { data: { op: "list", table } });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}

test("tempo e respostas sobrevivem à saída pelo menu e à atualização sem duplicar", async ({
  page,
}) => {
  await account(page);
  for (const [front, back] of [
    ["Qual a capital de Minas Gerais?", "Belo Horizonte"],
    ["Quanto é dois mais dois?", "4"],
  ]) {
    expect(
      (
        await page.request.post("/api/local", {
          data: {
            op: "insert",
            table: "flashcards",
            row: {
              id: crypto.randomUUID(),
              front,
              back,
              subject_id: null,
              due_date: "2020-01-01",
              interval_days: 0,
              ease: 2.5,
              reps: 0,
            },
          },
        })
      ).ok(),
    ).toBeTruthy();
  }
  await page.goto("/app/flashcards");
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar sessão", exact: true }).click();
  await page.getByRole("button", { name: "Virar cartão", exact: true }).click();
  await page.getByRole("button", { name: "Sei", exact: true }).click();
  await expect(page.getByRole("button", { name: "Próximo cartão" })).toBeVisible();
  await page.getByRole("button", { name: "Próximo cartão" }).click();
  await page.locator('a[href="/app/desempenho"]:visible').first().click();
  await expect(page.getByRole("heading", { name: "Desempenho", exact: true })).toBeVisible();
  await expect.poll(async () => (await list(page, "study_sessions")).length).toBe(1);
  await page.goto("/app/flashcards");
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Continuar sessão", exact: true }).click();
  await expect(page.getByText("Cartão 2 de 2", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Continuar sessão", exact: true }).click();
  await expect(page.getByText("Cartão 2 de 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Encerrar e salvar sessão", exact: true }).click();
  await expect(page.getByText(/Sessão concluída/)).toBeVisible();
  const sessions = await list(page, "study_sessions");
  expect(sessions).toHaveLength(1);
  expect(sessions[0].minutes).toBe(1);
  expect(
    (await list(page, "flashcards")).flatMap((c: { reviews?: unknown[] }) => c.reviews ?? []),
  ).toHaveLength(1);
});

test("materiais longos e telas de estudo cabem nas nove larguras da auditoria", async ({
  page,
}) => {
  test.setTimeout(300000);
  await account(page);
  await page.request.post("/api/local", {
    data: {
      op: "insert",
      table: "materials",
      row: {
        name: "Podcast — Fotossíntese",
        kind: "md",
        content: "# Fotossíntese\n\nAs plantas convertem energia luminosa em energia química.",
      },
    },
  });
  for (const width of [320, 360, 375, 390, 475, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of [
      "materiais",
      "flashcards",
      "exercicios",
      "assistente",
      "videos",
      "planejador",
      "desempenho",
      "metas",
      "calendario",
    ]) {
      await page.goto(`/app/${section}`);
      await expect(page.locator(".app-content")).toBeVisible();
      await expect(page.locator(".startup-screen")).toBeHidden();
      if (section === "materiais")
        await page.getByRole("button", { name: "Podcast — Fotossíntese md", exact: true }).click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: `${section} em ${width}px`,
        })
        .toBeLessThanOrEqual(width);
    }
  }
});
