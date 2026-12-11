import { test, expect } from "@playwright/test";

test("inicia apenas com a criação por IA sem editor ou slides fictícios", async ({ page }) => {
  await page.goto("/demo/slide");
  await expect(page.getByRole("button", { name: "Gerar slides com IA" })).toBeDisabled();
  await expect(page.getByText(/A geração com IA está disponível em uma conta real/)).toBeVisible();
  await expect(page.locator(".slide-workspace")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Uma ideia para compartilhar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Apresentar", exact: true })).toHaveCount(0);
  await page.getByLabel("Qual é o tema?").fill("Biologia celular");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});
