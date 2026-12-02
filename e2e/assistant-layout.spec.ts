import { test, expect } from "@playwright/test";

test("campo de mensagem permanece fixo enquanto a conversa rola", async ({ page }) => {
  await page.goto("/demo/assistente");
  await expect(page.locator(".startup-screen")).toBeHidden({ timeout: 60000 });
  const transcript = page.getByRole("log", { name: "Conversa de estudo" });
  const input = page.getByRole("textbox", { name: "Pergunta", exact: true });
  await expect(input).toBeVisible();
  // Synthetic DOM content stresses layout only; no demo messages or AI responses are saved.
  await transcript.evaluate((log) => {
    const content = document.createElement("div");
    content.style.minHeight = "12000px";
    content.textContent = "Conteúdo extenso para verificar a rolagem da conversa.";
    log.append(content);
  });
  for (const [width, height] of [
    [1440, 900],
    [768, 800],
    [390, 740],
    [320, 640],
  ]) {
    await page.setViewportSize({ width: width!, height: height! });
    await expect(input).toBeInViewport();
    await expect
      .poll(() => transcript.evaluate((log) => log.scrollHeight > log.clientHeight))
      .toBe(true);
    await transcript.evaluate((log) => {
      log.scrollTop = 0;
    });
    const before = await input.boundingBox();
    await transcript.evaluate((log) => {
      log.scrollTop = log.scrollHeight;
    });
    const after = await input.boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(1);
    expect(after!.y + after!.height).toBeLessThanOrEqual(height!);
    const dock = await page.locator(".mobile-dock").boundingBox();
    if (dock) expect(after!.y + after!.height).toBeLessThan(dock.y);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width!);
  }
});

test("mantém a escrita acessível ao reduzir a altura da tela", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/demo/assistente");
  const input = page.getByRole("textbox", { name: "Pergunta", exact: true });
  await expect(input).toBeVisible();
  await input.fill("Mensagem de teste\n".repeat(30));
  await page.setViewportSize({ width: 390, height: 560 });
  await expect(input).toBeInViewport();
  const box = await input.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(560);
  await page.screenshot({ path: testInfo.outputPath("campo-fixo.png") });
});
