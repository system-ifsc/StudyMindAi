import { test, expect } from "@playwright/test";
import { modes } from "../src/components/sections/flashcard-modes";

test.beforeEach(async ({ page }) => {
  await page.goto("/demo/flashcards");
  await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 60000 });
});

test("todos os modos abrem a prática sem exigir IA", async ({ page }) => {
  for (const name of Object.values(modes).map((mode) => `Estudar: ${mode}`)) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("button", { name: "← Voltar aos modos" })).toBeVisible();
    await page.getByRole("button", { name: "← Voltar aos modos" }).click();
  }
});

test("a página inicial mostra podcast e modos sem a biblioteca removida", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Criar podcast", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meus cartões", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adicionar cartão", exact: true })).toHaveCount(0);
  await expect(page.getByText(/O planejador de revisão é determinístico/)).toHaveCount(0);
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  const select = page.getByLabel("Conjunto de flashcards");
  const value = await select.locator("option").nth(1).getAttribute("value");
  await select.selectOption(value!);
  await expect(select).toHaveValue(value!);
  await page.getByRole("button", { name: "Iniciar sessão", exact: true }).click();
  await expect(page.getByText("Cartão 1 de 1", { exact: true })).toBeVisible();
});

test("cards cabem no celular, tablet e desktop", async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
});

test("Blocos permite arrastar no desktop e encaixar por toque no celular", async ({
  page,
}, info) => {
  await page.getByRole("button", { name: "Estudar: Blocos", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar sessão", exact: true }).click();
  const piece = page.getByRole("button", { name: /^Selecionar peça 1,/ });
  const cell = page.getByRole("button", { name: "Linha 1, coluna 1, vazia" });
  if (info.project.name === "mobile") {
    await piece.tap();
    await cell.tap();
  } else {
    await piece.scrollIntoViewIfNeeded();
    const source = (await piece.boundingBox())!;
    const target = (await cell.boundingBox())!;
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
    await page.mouse.up();
  }
  await expect(page.getByText(/Cartão 1 de/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Selecionar peça 2,/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /ocupada$/ }).first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(page.viewportSize()!.width);
  await page
    .locator(".block-game")
    .screenshot({ path: `test-results/block-board-${info.project.name}.png` });
});

test("podcast abre seu estúdio e funciona no celular sem simular IA", async ({ page }) => {
  await page.getByRole("button", { name: "Criar podcast", exact: true }).click();
  await expect(page.getByLabel("Tema do episódio")).toBeVisible();
  await page.getByLabel("Tema do episódio").fill("HTML");
  await expect(page.getByRole("button", { name: "Sistema solar", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Tema do episódio")).toHaveValue("HTML");
  await expect(page.getByRole("button", { name: "Criar meu podcast" })).toBeDisabled();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "← Voltar aos flashcards" }).click();
  await expect(page.getByRole("button", { name: "Criar podcast", exact: true })).toBeVisible();
});

test("cria um conjunto no modo, estuda apenas seus cartões e retoma os erros", async ({ page }) => {
  await page.getByRole("button", { name: "Estudar: Escrever", exact: true }).click();
  await page.getByRole("button", { name: "Criar conjunto manualmente" }).click();
  await page.getByLabel("Título do conjunto").fill("Novo conjunto isolado");
  await page.getByLabel("Pergunta 1", { exact: true }).fill("Qual é a resposta exclusiva?");
  await page.getByLabel("Resposta 1", { exact: true }).fill("Resposta exclusiva do conjunto");
  await page.getByRole("button", { name: "Pré-visualizar conjunto" }).click();
  await page.getByRole("button", { name: "Confirmar e salvar conjunto" }).click();
  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  await expect(page.getByText("Cartão 1 de 1", { exact: true })).toBeVisible();
  await page.getByLabel("Sua resposta").fill("Outra resposta");
  await page.getByRole("button", { name: "Mostrar resposta e me avaliar" }).click();
  await expect(page.getByText("Resposta exclusiva do conjunto", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preciso revisar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Concluir e salvar sessão" })).toBeVisible();
  // Returning must save the session without requiring a separate completion click.
  await page.getByRole("button", { name: "← Voltar aos modos" }).click();
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  await expect(page.getByText("Cartão 1 de 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Virar cartão" }).click();
  await page.getByRole("button", { name: "Sei", exact: true }).click();
  await page.getByRole("button", { name: "Concluir e salvar sessão" }).click();
  await expect(page.getByText(/Sessão concluída: 1\/1 acertos/)).toBeVisible();
});
