import { mkdir, writeFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  expect((await (await page.request.get("/api/health")).json()).storage).toBe("reachable");
  const response = await page.request.post("/api/local", {
    data: {
      op: "auth:signup",
      name: "Qualidade",
      email: `quality-${crypto.randomUUID()}@example.test`,
      password: "LocalTest-2026!",
    },
  });
  expect(response.ok()).toBeTruthy();
  await page.request.post("/api/local", {
    data: {
      op: "profile:update",
      patch: { onboarded: true, tutorial_completed: true, course: "Informática para Internet" },
    },
  });
});

test("auditoria WCAG das telas principais nos temas claro e escuro", async ({ page }, info) => {
  test.setTimeout(180000);
  const material = crypto.randomUUID();
  for (const [table, row] of [
    [
      "flashcards",
      {
        front: "O que SELECT faz?",
        back: "Seleciona dados.",
        subject_id: null,
        due_date: "2020-01-01",
        interval_days: 0,
        ease: 2.5,
        reps: 0,
      },
    ],
    [
      "materials",
      {
        id: material,
        name: "Material de acessibilidade",
        kind: "md",
        content: "# SQL\n\nSELECT consulta dados.\n\n- Seleção\n- Filtros",
      },
    ],
  ] as const)
    expect(
      (await page.request.post("/api/local", { data: { op: "insert", table, row } })).ok(),
    ).toBeTruthy();
  const results = [];
  for (const dark of [false, true])
    for (const section of [
      "painel",
      "flashcards",
      "exercicios",
      "materiais",
      "assistente",
      "videos",
    ]) {
      await page.goto(`/app/${section}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".startup-screen")).toBeHidden();
      const toggle = page.getByRole("button", {
        name: dark ? "Ativar tema escuro" : "Ativar tema claro",
        exact: true,
      });
      if (await toggle.isVisible()) await toggle.click();
      await expect(page.locator("html")).toHaveClass(dark ? /dark/ : /^(?!.*\bdark\b)/);
      if (section === "flashcards")
        await page.getByRole("button", { name: "Mostrar resposta", exact: true }).first().click();
      if (section === "materiais")
        await page
          .getByRole("button", { name: "Material de acessibilidade md", exact: true })
          .click();
      if (section === "assistente")
        await page.getByRole("button", { name: "Contexto do estudo", exact: true }).click();
      const report = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      results.push({ section, dark, violations: report.violations });
    }
  await mkdir("docs/quality-review", { recursive: true });
  await writeFile(
    `docs/quality-review/accessibility-${info.project.name}.json`,
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        engine: "axe-core",
        tags: ["wcag2a", "wcag2aa", "wcag21aa"],
        results,
      },
      null,
      2,
    ),
  );
  await info.attach("wcag-results.json", {
    body: JSON.stringify(results, null, 2),
    contentType: "application/json",
  });
  expect(
    results.flatMap((row) =>
      row.violations.map((v) => ({
        section: row.section,
        dark: row.dark,
        id: v.id,
        nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
      })),
    ),
  ).toEqual([]);
});

test("exercícios e revisão podem ser usados pelo teclado", async ({ page }, info) => {
  await page.goto("/app/exercicios");
  await page.getByRole("button", { name: /Começar \(/ }).click();
  const first = page.getByRole("radio").first();
  await first.focus();
  await first.press("Space");
  await expect(first).toBeChecked();
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  await info.attach("exercise-accessibility.json", {
    body: JSON.stringify(accessibility.violations),
    contentType: "application/json",
  });
  expect(accessibility.violations).toEqual([]);
  const selected = first.locator("..");
  const background = await selected.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  await selected.hover();
  const hovered = await selected.evaluate(async (element) => {
    element.getBoundingClientRect();
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  });
  expect(hovered).toBe(background);
  await expect(page.getByRole("button", { name: "Próxima", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Próxima", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Questão 2 de/ })).toBeVisible();
});

test("documento longo usa parte explícita e preserva o original", async ({ page }) => {
  const id = crypto.randomUUID(),
    content = "Primeira parte. ".repeat(4000) + "[00:20:00] Segunda parte da aula.";
  await page.request.post("/api/local", {
    data: {
      op: "insert",
      table: "materials",
      row: {
        id,
        name: "Aula longa",
        kind: "md",
        content,
        folder: "Vídeos e aulas",
        source_type: "transcript",
      },
    },
  });
  let requested: Record<string, unknown> | undefined;
  await page.route("**/api/assistant", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true } });
    requested = route.request().postDataJSON();
    return route.fulfill({
      json: {
        output: {
          type: "text",
          title: "Resumo controlado",
          content: "Este é um resumo simulado para verificar seleção e persistência.",
        },
      },
    });
  });
  await page.goto("/app/videos");
  await page.getByRole("button", { name: "Aula longa", exact: true }).click();
  await page.getByLabel("Trecho da fonte", { exact: true }).selectOption("1");
  await page.getByRole("button", { name: "Gerar com IA", exact: true }).click();
  await expect(page.getByText("Resumo controlado", { exact: true })).toBeVisible();
  expect(requested?.["material_range"]).toEqual({ start: 50000, end: content.length });
  const original = await page.request.post("/api/local", {
    data: { op: "get", table: "materials", id },
  });
  expect((await original.json()).data.content).toBe(content);
});

test("aula maior é enviada em partes; transcrição controlada é salva sem duplicar", async ({
  page,
}) => {
  const id = crypto.randomUUID();
  let received = 0,
    chunks = 0,
    total = 0;
  const transcript = "[00:00:02] SELECT consulta registros.\n[00:02:00] WHERE filtra resultados.";
  await page.route("**/api/assistant", async (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({
        json: { configured: false, transcription: true, mediaUploads: true },
      });
    if (request.headers()["content-type"]?.startsWith("multipart/form-data")) {
      const form = await new Request(request.url(), {
        method: "POST",
        headers: { "content-type": request.headers()["content-type"]! },
        body: new Uint8Array(request.postDataBuffer()!),
      }).formData();
      expect(Number(form.get("offset"))).toBe(received);
      const part = form.get("chunk") as File;
      expect(part.size).toBeLessThanOrEqual(2 * 1024 * 1024);
      received += part.size;
      chunks++;
      return route.fulfill({ json: { id, received, total, status: "uploading" } });
    }
    const body = request.postDataJSON();
    if (body.action === "video_upload_start") {
      total = body.size;
      return route.fulfill({ json: { id, received, total, status: "uploading" } });
    }
    return route.fulfill({ json: { id, received, total, status: "done", transcript } });
  });
  await page.goto("/app/videos");
  await page.getByLabel("Arquivo da aula").setInputFiles({
    name: "Aula maior.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(9 * 1024 * 1024),
  });
  await expect(page.getByLabel("Transcrição ou legendas")).toHaveValue(transcript);
  expect(chunks).toBe(5);
  expect(received).toBe(total);
  await expect(page.getByText("Pronto para estudar.", { exact: false })).toBeVisible();
  await page
    .getByText("Opções avançadas: conferir texto ou importar legendas", { exact: true })
    .click();
  await page.getByRole("button", { name: "Salvar texto revisado", exact: true }).click();
  await expect(page.getByText("Transcrição já salva.", { exact: false })).toBeVisible();
});
