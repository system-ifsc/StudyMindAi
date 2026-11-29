import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
test.beforeEach(() =>
  test.skip(process.env["E2E_PUBLISHED"] !== "1", "Validação externa opt-in do domínio publicado."),
);
test("site publicado: saúde, login e demonstração preservados", async ({ page }, info) => {
  const health = await page.request.get("/api/health");
  expect(health.status()).toBe(200);
  expect((await health.json()).status).toBe("ok");
  await page.goto("/login");
  await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
  await page.goto("/demo/configuracoes");
  await expect(page.getByRole("heading", { name: "Configurações", exact: true })).toBeVisible();
  await mkdir("data/ppc-real", { recursive: true });
  await writeFile(
    `data/ppc-real/published-${info.project.name}.json`,
    JSON.stringify(
      {
        url: page.url(),
        health: 200,
        login: true,
        demo: true,
        ppcUiPresent:
          (await page
            .getByRole("heading", { name: "Personalização acadêmica por PPC", exact: true })
            .count()) > 0,
        checkedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
});
test("site publicado inclui a versão acadêmica por PPC", async ({ page }) => {
  await page.goto("/demo/configuracoes");
  await expect(
    page.getByRole("heading", { name: "Personalização acadêmica por PPC", exact: true }),
  ).toBeVisible();
});
