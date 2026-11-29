import { test, expect } from "@playwright/test";

test("menu recolhido preserva logo, ícones e acesso em telas baixas", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto("/demo/painel");
  await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 90000 });
  await page.getByRole("button", { name: "Abrir ou recolher menu" }).click();
  const sidebar = page.locator('.group[data-collapsible="icon"] [data-sidebar="sidebar"]');
  await expect(sidebar).toBeVisible();
  const logo = sidebar.getByRole("link", { name: "StudyMind AI — início" });
  await expect(logo.locator("span").first()).toHaveCSS("width", "36px");
  await expect(logo.locator("span").nth(1)).toBeHidden();
  const buttons = sidebar.locator('[data-sidebar="menu-button"]');
  for (const button of await buttons.all()) {
    await button.scrollIntoViewIfNeeded();
    const bounds = await button.boundingBox();
    const parent = await sidebar.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(parent!.x);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(parent!.x + parent!.width);
    await expect(button).toBeInViewport();
  }
  await buttons.last().click();
  await expect(page).toHaveURL(/\/demo\/configuracoes/);
  await page.getByRole("button", { name: "Abrir ou recolher menu" }).click();
  await expect(
    page.getByRole("link", { name: "StudyMind AI — início" }).locator("span").nth(1),
  ).toBeVisible();
});

test("telas de estudo cabem no celular, tablet e desktop", async ({ page }) => {
  test.setTimeout(180000);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const section of [
      "painel",
      "planejador",
      "foco",
      "flashcards",
      "materiais",
      "assistente",
      "configuracoes",
    ]) {
      await page.goto(`/demo/${section}`);
      await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 90000 });
      await expect(page.locator(".app-content")).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
    if (width < 768) {
      await page.getByRole("button", { name: "Mais opções" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("link", { name: "Disciplinas", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/demo\/disciplinas/);
    }
  }
});
