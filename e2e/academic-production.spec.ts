import { test, expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
for (const c of [
  {
    institution: "IFSC",
    campus: "Lages",
    course: "Técnico em Mecatrônica",
    modality: "Concomitante",
    pdf: true,
    expected: 6,
    subject: "Cálculo Técnico",
    hours: "80 horas-relógio",
  },
  {
    institution: "UFSC",
    campus: "Araranguá",
    course: "Engenharia de Computação",
    modality: "Presencial",
    pdf: false,
    expected: 5,
    subject: "Circuitos Digitais",
    hours: "72 horas-aula",
  },
])
  test(`PPC real ${c.institution}: login, pesquisa, revisão, importação e persistência`, async ({
    page,
  }, testInfo) => {
    test.skip(
      process.env["E2E_SUPABASE"] !== "1",
      "Requer autorização explícita para teste externo no Supabase real.",
    );
    const admin = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
      { auth: { persistSession: false } },
    );
    const email = `ppc-browser-${crypto.randomUUID()}@example.test`,
      password = crypto.randomUUID() + "Aa1!";
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(created.error).toBeNull();
    const id = created.data.user!.id;
    try {
      await page.goto("/login");
      await page.getByLabel("E-mail", { exact: true }).fill(email);
      await page.getByLabel("Senha", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Vamos montar sua rotina" })).toBeVisible();
      await page.getByLabel("Curso", { exact: true }).selectOption({ label: "Mecatrônica" });
      await page.getByLabel("Objetivo principal", { exact: true }).fill("Estudar o PPC oficial");
      await page.getByRole("button", { name: "Ir para o painel", exact: true }).click();
      await page.getByRole("button", { name: "Pular tutorial", exact: true }).click();
      await page.goto("/app/configuracoes");
      await page.getByLabel("Instituição", { exact: true }).fill(c.institution);
      await page.getByLabel("Câmpus", { exact: true }).fill(c.campus);
      await page.getByLabel("Curso (nome oficial)", { exact: true }).fill(c.course);
      await page.getByLabel("Modalidade", { exact: true }).fill(c.modality);
      if (c.pdf)
        await page
          .getByLabel("Ou envie o PDF", { exact: false })
          .setInputFiles("data/ppc-real/ifsc.pdf");
      const responseReady = page.waitForResponse(
        (response) =>
          response.url().includes("/api/assistant") &&
          response.request().method() === "POST" &&
          response.request().postDataJSON()?.action === "academic_search",
      );
      await page.getByRole("button", { name: "Pesquisar e analisar PPC", exact: true }).click();
      const events = (await (await responseReady).text())
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      const search = events.find((event) => event.type === "result")?.result;
      expect(search?.documents?.length).toBeGreaterThan(0);
      await expect(page.getByText(new RegExp(`${c.subject} · ${c.hours}`))).toBeVisible({
        timeout: 60000,
      });
      await page
        .getByRole("button", { name: "Conferi esta versão: aplicar fase 1", exact: true })
        .click();
      await expect(page.getByText(/Perfil acadêmico aplicado/)).toBeVisible();
      const subjects = await admin.from("subjects").select("id").eq("user_id", id);
      expect(subjects.error).toBeNull();
      expect(subjects.data).toHaveLength(c.expected);
      await page.reload();
      await expect(
        page.getByText(`Atual: ${c.course} · ${c.campus} · fase 1`, { exact: false }),
      ).toBeVisible();
      await page.goto("/app/planejador");
      await expect(page.getByText(/Estudo sugerido do PPC:/).first()).toBeVisible();
      await page.goto("/app/materiais");
      await expect(page.getByText(new RegExp(`PPC .*${c.subject}`)).first()).toBeVisible();
      await writeFile(
        `data/ppc-real/browser-${testInfo.project.name}-${c.institution.toLowerCase()}.json`,
        JSON.stringify(
          {
            realSupabase: true,
            institution: c.institution,
            mode: c.pdf ? "upload" : "automatic",
            cached: Boolean(search.cached),
            imported: c.expected,
            official: search.documents[0].official,
            source: search.documents[0].source_url,
            passed: true,
          },
          null,
          2,
        ),
      );
    } finally {
      const materials = await admin.from("materials").delete().eq("user_id", id);
      const subjects = await admin.from("subjects").delete().eq("user_id", id);
      const removed = await admin.auth.admin.deleteUser(id);
      expect(materials.error).toBeNull();
      expect(subjects.error).toBeNull();
      expect(removed.error).toBeNull();
    }
  });
