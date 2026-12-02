import { test, expect } from "@playwright/test";
import { modes } from "../src/components/sections/flashcard-modes";

test.beforeEach(async ({ page }) => {
  await page.goto("/demo/flashcards");
  await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 60000 });
});

test("outros métodos mostram Em breve sem chamar IA", async ({ page }) => {
  const aiRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/assistant")) aiRequests.push(request.url());
  });
  for (const name of Object.values(modes).map((mode) => `Estudar: ${mode}`)) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Em breve" })).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  expect(aiRequests).toEqual([]);
});

test("cards cabem no celular, tablet e desktop", async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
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
  await page.getByRole("button", { name: "Voltar aos estudos" }).click();
  await expect(page.getByRole("button", { name: "Criar podcast", exact: true })).toBeVisible();
});
