import { chromium, devices, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const stage = process.argv[2] || "after";
if (!/^[a-z-]+$/.test(stage)) throw new Error("Etapa inválida");
const baseURL = process.env.UI_BASE_URL || "http://127.0.0.1:8191";
await mkdir("docs/ui-report/screenshots", { recursive: true });
for (const mobile of [false, true]) {
  const browser = await chromium.launch({ headless: true, channel: "chromium" });
  try {
    const context = await browser.newContext({
      baseURL,
      ...(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 1000 } }),
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const post = async (data) => {
      const response = await page.request.post("/api/local", {
        data,
        headers: { origin: baseURL },
      });
      const result = await response.json();
      if (!response.ok()) throw new Error(JSON.stringify(result));
      return result.data;
    };
    await post({
      op: "auth:signup",
      name: "Estudante",
      email: `ui-${crypto.randomUUID()}@example.test`,
      password: "SenhaLocal-2026!",
    });
    await post({
      op: "profile:update",
      patch: { onboarded: true, tutorial_completed: true, course: "Informática para Internet" },
    });
    const id = crypto.randomUUID();
    await post({
      op: "insert",
      table: "subjects",
      row: { id, name: "Banco de dados", color: "indigo" },
    });
    await post({
      op: "insert",
      table: "materials",
      row: {
        name: "Introdução ao SQL",
        kind: "md",
        subject_id: id,
        content:
          "# Banco de dados\n\nSQL é uma linguagem para consultar e organizar dados.\n\n## Consultas\nSELECT escolhe colunas. WHERE filtra registros. Use chaves primárias para identificar cada linha.",
      },
    });
    await post({
      op: "insert",
      table: "flashcards",
      row: {
        subject_id: id,
        front: "Para que serve a cláusula WHERE?",
        back: "Para filtrar registros que atendem a uma condição.",
        due_date: "2026-01-01",
        interval_days: 0,
        ease: 2.5,
        reps: 0,
      },
    });
    for (const section of [
      "painel",
      "flashcards",
      "exercicios",
      "materiais",
      "assistente",
      "videos",
    ]) {
      await page.goto(`/app/${section}`);
      await page.locator(".startup-screen").waitFor({ state: "hidden", timeout: 60000 });
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page
        .getByRole("status", { name: "Carregando StudyMind AI", exact: true })
        .waitFor({ state: "hidden", timeout: 60000 });
      await page
        .getByRole("status", { name: "Carregando", exact: true })
        .waitFor({ state: "hidden" })
        .catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `docs/ui-report/screenshots/${stage}-${mobile ? "mobile" : "desktop"}-${section}.png`,
        fullPage: true,
      });
      console.log(`${stage} ${mobile ? "mobile" : "desktop"} ${section}`);
    }
    if (stage === "quality-after") {
      await page.goto("/app/flashcards");
      await page.getByRole("button", { name: "Mostrar resposta", exact: true }).first().click();
      await page.screenshot({
        path: `docs/ui-report/screenshots/${stage}-${mobile ? "mobile" : "desktop"}-flashcards-resposta.png`,
        fullPage: true,
      });
      await page.goto("/app/exercicios");
      await page.getByRole("button", { name: /Começar \(/ }).click();
      await page.getByRole("radio").first().check();
      await expect(page.getByRole("button", { name: "Próxima", exact: true })).toBeEnabled();
      await page.screenshot({
        path: `docs/ui-report/screenshots/${stage}-${mobile ? "mobile" : "desktop"}-exercicios-questao.png`,
        fullPage: true,
      });
    }
    await context.close();
  } finally {
    await browser.close();
  }
}
