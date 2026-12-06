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

test("organiza cartões em conjuntos e mantém a criação no conjunto escolhido", async ({ page }) => {
  const checkbox = page.getByRole("checkbox", { name: /^Selecionar cartão:/ }).first();
  await checkbox.check();
  await page.getByLabel("Nome do conjunto de destino").fill("Organização de teste");
  await page.getByRole("button", { name: "Mover cartões selecionados", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Conjunto: Organização de teste", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Abrir conjunto Organização de teste", exact: true })
    .click();
  await expect(page.getByRole("checkbox", { name: /^Selecionar cartão:/ })).toHaveCount(1);
  await page.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
  await expect(page.getByLabel("Coleção", { exact: true })).toHaveValue("Organização de teste");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Estudar: Flashcards", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar sessão", exact: true }).click();
  await expect(page.getByText("Cartão 1 de 1", { exact: true })).toBeVisible();
});

test("cards cabem no celular, tablet e desktop", async ({ page }) => {
  await page.getByRole("button", { name: "Adicionar cartão", exact: true }).waitFor();
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/flashcards-layout-${width}.png` });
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

test("biblioteca cria, edita, importa, exporta e exclui sem perder a seleção", async ({ page }) => {
  await page.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
  await page.getByLabel("Frente (pergunta)").fill("Pergunta navegador");
  await page.getByLabel("Verso (resposta)").fill("Resposta navegador");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("textbox", { name: "Buscar cartões" }).fill("Pergunta navegador");
  const row = page.getByRole("listitem").filter({ hasText: "Pergunta navegador" });
  await row.getByRole("button", { name: "Editar cartão" }).click();
  await page.getByLabel("Verso (resposta)").fill("Resposta atualizada");
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(row).toContainText("Resposta atualizada");
  await row.getByRole("button", { name: "Favoritar", exact: true }).click();
  await expect(row.getByRole("button", { name: "Remover favorito" })).toBeVisible();
  await page.getByRole("button", { name: "Importar / exportar" }).click();
  await page.getByLabel("Cartões para importar").fill("Importação navegador\tResposta importada");
  await page.getByRole("button", { name: "Prévia do texto" }).click();
  await page.getByRole("button", { name: "Confirmar importação" }).click();
  await expect(page.getByRole("button", { name: "Importado", exact: true })).toBeDisabled();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar JSON" }).click();
  expect((await downloadEvent).suggestedFilename()).toBe("flashcards.json");
  await row.getByRole("button", { name: "Excluir cartão", exact: true }).click();
  await row.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("textbox", { name: "Buscar cartões" }).fill("Importação navegador");
  await expect(page.getByText("Resposta importada", { exact: true }).last()).toBeVisible();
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
  await page.getByRole("button", { name: "Histórico de revisões", exact: true }).click();
  const history = page.getByRole("region", { name: "Histórico de revisões" });
  await expect(history).toContainText("Qual é a resposta exclusiva?");
  await expect(history).toContainText("Não sei");
  await page.getByRole("button", { name: /^Revisar cartões errados/ }).click();
  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  await expect(page.getByText("Cartão 1 de 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Virar cartão" }).click();
  await page.getByRole("button", { name: "Sei", exact: true }).click();
  await page.getByRole("button", { name: "Concluir e salvar sessão" }).click();
  await expect(page.getByText(/Sessão concluída: 1\/1 acertos/)).toBeVisible();
});

test("permite colar JSON e importar cartões para estudar", async ({ page }) => {
  await page.getByRole("button", { name: "Importar / exportar" }).click();
  await page.getByLabel("Formato do texto").selectOption("json");
  await page
    .getByLabel("Cartões para importar")
    .fill(
      JSON.stringify([
        { front: "Pergunta JSON", back: "Resposta JSON", collection: "Importação JSON" },
      ]),
    );
  await page.getByRole("button", { name: "Prévia do texto" }).click();
  await page.getByRole("button", { name: "Confirmar importação" }).click();
  await expect(page.getByRole("button", { name: "Importado", exact: true })).toBeDisabled();
  await page
    .getByLabel("Conjunto de flashcards")
    .selectOption({ label: "Importação JSON · 1 cartões · 0% dominado" });
  await page.getByRole("button", { name: "Estudar: Blocos", exact: true }).click();
  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  await page.getByRole("button", { name: /^Selecionar peça 1,/ }).click();
  await page.getByRole("button", { name: "Linha 1, coluna 1, vazia" }).click();
  await page.getByLabel("Sua resposta").fill("Errada");
  await page.getByRole("button", { name: "Conferir localmente" }).click();
  await page.getByRole("button", { name: "Continuar jogando" }).click();
  await page.getByRole("button", { name: /^Selecionar peça 2,/ }).click();
  await page.getByRole("button", { name: "Linha 5, coluna 5, vazia" }).click();
  await page.getByLabel("Sua resposta").fill("Resposta JSON");
  await page.getByRole("button", { name: "Conferir localmente" }).click();
  await expect(page.getByText("Resposta correta!", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continuar jogando" }).click();
  await expect(page.getByRole("group", { name: "Tabuleiro 8 por 8" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Selecionar peça 3,/ })).toBeEnabled();
});

test("fechar o editor salva a edição pendente e excluir um conjunto vazio volta a todos os cartões", async ({
  page,
}) => {
  await expect(
    page.getByRole("button", { name: "Editar cartão", exact: true }).first(),
  ).toBeVisible();
  const initial = await page.getByRole("button", { name: "Editar cartão", exact: true }).count();
  await page.getByRole("button", { name: "Criar conjunto", exact: true }).click();
  await page.getByLabel("Título do conjunto").fill("Conjunto temporário de regressão");
  await page.getByLabel("Pergunta 1", { exact: true }).fill("Cartão temporário de regressão");
  await page.getByLabel("Resposta 1", { exact: true }).fill("Resposta original");
  await page.getByRole("button", { name: "Pré-visualizar conjunto" }).click();
  await page.getByRole("button", { name: "Confirmar e salvar conjunto" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const selection = page.getByLabel("Conjunto de flashcards");
  await selection.selectOption({
    label: "Conjunto temporário de regressão · 1 cartões · 0% dominado",
  });
  await page.getByRole("button", { name: "Editar cartão", exact: true }).click();
  await page.getByLabel("Verso (resposta)").fill("Alteração salva ao fechar");
  await page.getByRole("dialog").getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Alteração salva ao fechar", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Excluir cartão", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar exclusão", exact: true }).click();
  await expect(selection).toHaveValue("");
  await expect(page.getByRole("button", { name: "Editar cartão", exact: true })).toHaveCount(
    initial,
  );
  await expect(page.getByText("Nenhum cartão encontrado.", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Adicionar cartão", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});
