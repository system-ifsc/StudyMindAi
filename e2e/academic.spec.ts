import { test, expect } from "@playwright/test";
test("perfil PPC responsivo e isolado na demonstração", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/assistant") && r.method() === "POST") calls++;
  });
  await page.goto("/demo/configuracoes");
  await page.getByRole("button", { name: /Personalização acadêmica/ }).click();
  await expect(page.getByText("Personalização acadêmica por PPC", { exact: true })).toBeVisible();
  await page.getByLabel("Instituição", { exact: true }).fill("Universidade de teste");
  await page.getByLabel("Câmpus", { exact: true }).fill("Câmpus A");
  await expect(page.getByRole("button", { name: "Pesquisar e analisar PPC" })).toBeDisabled();
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(calls).toBe(0);
});

import { existsSync } from "node:fs";
test("cadastro, PDF oficial real, revisão, importação, avanço de fase e persistência", async ({
  page,
}) => {
  test.skip(
    !existsSync("data/ppc-real/ifsc.pdf"),
    "Requer o PDF oficial baixado para os testes reais; não usa fixture inventada.",
  );
  await page.goto("/cadastro");
  await page.getByLabel("Nome", { exact: true }).fill("PPC E2E");
  await page.getByLabel("E-mail", { exact: true }).fill(`ppc-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Senha", { exact: true }).fill("SenhaE2E-2026!");
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  const recovery = page.getByRole("button", { name: "Guardei meu código. Continuar", exact: true });
  await expect(
    recovery.or(page.getByRole("heading", { name: "Vamos montar sua rotina" })),
  ).toBeVisible();
  if (await recovery.isVisible()) await recovery.click();
  await page.getByLabel("Curso", { exact: true }).selectOption({ label: "Mecatrônica" });
  await page
    .getByLabel("Objetivo principal", { exact: true })
    .fill("Estudar conforme o PPC oficial");
  await page.getByRole("button", { name: "Ir para o painel", exact: true }).click();
  await page.getByRole("button", { name: "Pular tutorial", exact: true }).click();
  await page.goto("/app/configuracoes");
  await page.getByRole("button", { name: /Personalização acadêmica/ }).click();
  await page.getByLabel("Instituição", { exact: true }).fill("IFSC");
  await page.getByLabel("Câmpus", { exact: true }).fill("Lages");
  await page.getByLabel("Curso (nome oficial)", { exact: true }).fill("Técnico em Mecatrônica");
  await page.getByLabel("Modalidade", { exact: true }).fill("Concomitante");
  await page.getByLabel("Ou envie o PDF", { exact: false }).setInputFiles("data/ppc-real/ifsc.pdf");
  await page.getByRole("button", { name: "Pesquisar e analisar PPC", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Conferi esta versão: aplicar fase 1", exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(/Cálculo Técnico · 80 horas-relógio/)).toBeVisible();
  await page
    .getByRole("button", { name: "Conferi esta versão: aplicar fase 1", exact: true })
    .click();
  await expect(page.getByText(/Perfil acadêmico aplicado/)).toBeVisible();
  const profile = await page.request.post("/api/local", { data: { op: "profile" } });
  const academic = (await profile.json()).data.academic;
  expect(academic.identity.phase).toBe(1);
  expect(academic.document.official).toBe(false);
  const subjects1 = await page.request.post("/api/local", {
    data: { op: "list", table: "subjects" },
  });
  const rows1 = (await subjects1.json()).data;
  expect(rows1.filter((s: { academic_phase?: number }) => s.academic_phase === 1)).toHaveLength(6);
  await page.getByLabel("Fase, semestre ou módulo").fill("2");
  await page
    .getByRole("button", { name: "Conferi esta versão: aplicar fase 2", exact: true })
    .click();
  await expect(page.getByText(/Perfil acadêmico aplicado/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Personalização acadêmica/ }).click();
  await expect(page.getByText(/Atual: Técnico em Mecatrônica · Lages · fase 2/)).toBeVisible();
  const subjects2 = await page.request.post("/api/local", {
    data: { op: "list", table: "subjects" },
  });
  const rows2 = (await subjects2.json()).data;
  expect(rows2.filter((s: { academic_phase?: number }) => s.academic_phase === 1)).toHaveLength(6);
  expect(rows2.filter((s: { academic_phase?: number }) => s.academic_phase === 2)).toHaveLength(6);
  await page.goto("/app/planejador");
  await expect(page.getByText(/Estudo sugerido do PPC:/).first()).toBeVisible();
  await page.goto("/app/materiais");
  await expect(page.getByText(/PPC .*Desenho CAD/).first()).toBeVisible();
});
