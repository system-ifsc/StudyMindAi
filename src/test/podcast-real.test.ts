// @vitest-environment node
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
import { handleLocalApi } from "@/lib/local/api.server";
import { closeLocalDatabase } from "@/lib/local/database.server";
import { createLocalRepo } from "@/lib/repo/local.server";
const fixtureMode = process.env["PODCAST_FIXTURE_TEST"] === "1";
it.skipIf(process.env["PODCAST_REAL_TEST"] !== "1" && !fixtureMode)(
  "gera podcast real, salva e reproduz pelo navegador",
  async () => {
    await mkdir("test-results/podcast-real", { recursive: true });
    const dir = await mkdtemp(resolve("test-results/podcast-real/data-"));
    vi.stubEnv("VITE_BACKEND", "local");
    vi.stubEnv("LOCAL_DATA_DIR", dir);
    let server: ChildProcess | undefined;
    let browser: import("playwright").Browser | undefined;
    let debugPage: import("playwright").Page | undefined;
    try {
      const origin = "http://127.0.0.1:8199";
      const call = (body: unknown) =>
        handleLocalApi(
          new Request(origin + "/api/local", {
            method: "POST",
            headers: { "Content-Type": "application/json", origin },
            body: JSON.stringify(body),
          }),
        );
      const credentials = { email: "podcast-real@example.test", password: "PodcastReal-2026!" };
      expect((await call({ op: "auth:signup", ...credentials, name: "Teste de podcast" })).ok).toBe(
        true,
      );
      expect(
        (await call({ op: "auth:confirm-email", token: mail.send.mock.calls.at(-1)![2] })).ok,
      ).toBe(true);
      const session = (await (await call({ op: "auth:login", ...credentials })).json()).data
        .session;
      const repo = createLocalRepo(session.user.id);
      await repo.updateProfile({
        onboarded: true,
        tutorial_completed: true,
        course: "Informática para Internet",
      });
      server = spawn(process.execPath, [".output/server/index.mjs"], {
        env: { ...process.env, PORT: "8199", HOST: "127.0.0.1", APP_ORIGIN: origin },
        stdio: "ignore",
      });
      for (let i = 0; i < 60; i++) {
        try {
          if ((await fetch(origin)).ok) break;
        } catch {
          /* Server is still starting. */
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      const { chromium, expect: check } = await import("@playwright/test");
      browser = await chromium.launch({
        ...(process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]
          ? { executablePath: process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"] }
          : {}),
        headless: true,
      });
      const page = await browser.newPage({ reducedMotion: "reduce" });
      debugPage = page;
      if (fixtureMode) {
        const wav = Buffer.alloc(44 + 24000 * 2 * 10);
        wav.write("RIFF", 0);
        wav.writeUInt32LE(wav.length - 8, 4);
        wav.write("WAVEfmt ", 8);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(24000, 24);
        wav.writeUInt32LE(48000, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write("data", 36);
        wav.writeUInt32LE(wav.length - 44, 40);
        for (let sample = 0; sample < 240000; sample++)
          wav.writeInt16LE(
            Math.round(Math.sin((sample * 2 * Math.PI * 220) / 24000) * 3000),
            44 + sample * 2,
          );
        await page.route("**/api/assistant", async (route) => {
          if (route.request().method() === "GET")
            return route.fulfill({ json: { configured: true, podcastAudio: true } });
          const body = route.request().postDataJSON();
          if (body.action === "generate")
            return route.fulfill({
              json: {
                output: {
                  type: "text",
                  title: "HTML na prática: da primeira tag à sua página",
                  content:
                    "Apresentador: Como uma página ganha sua estrutura? Tutor: O HTML organiza títulos, parágrafos e links. Cada elemento tem uma função e ajuda a tornar o conteúdo mais acessível. Experimente criar um título e escrever um pequeno parágrafo abaixo dele.\n\n".repeat(
                      7,
                    ),
                },
              },
            });
          if (body.action === "chat")
            return route.fulfill({
              json: { text: "Um elemento HTML organiza uma parte do conteúdo da página." },
            });
          if (body.action === "podcast_audio")
            return route.fulfill({ contentType: "audio/wav", body: wav });
          return route.continue();
        });
      }
      await page.goto(origin + "/login");
      await page.getByLabel("E-mail", { exact: true }).fill(credentials.email);
      await page.getByLabel("Senha", { exact: true }).fill(credentials.password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await check(page).toHaveURL(/\/app\//, { timeout: 30000 });
      await page.goto(origin + "/app/flashcards");
      await page.getByRole("button", { name: "Criar podcast", exact: true }).click();
      await page.getByRole("button", { name: "Ajustar duração e nível" }).click();
      await page.getByRole("radio", { name: /Resumo breve/ }).check();
      await check(page.getByLabel("Duração aproximada")).toHaveValue("1");
      await page.getByRole("radio", { name: /Conversa aprofundada/ }).check();
      await page.getByLabel("Duração aproximada").selectOption("5");
      await page.getByLabel("Nível da explicação").selectOption("standard");
      await page.getByRole("button", { name: "Ajustar duração e nível" }).click();
      await check(
        page.getByText("Conversa aprofundada · 5 min · Já conheço um pouco"),
      ).toBeVisible();
      await page
        .getByLabel("Tema do episódio")
        .fill("Introdução ao HTML: tags, estrutura de uma página e links");
      await page.getByRole("button", { name: "Criar meu podcast", exact: true }).click();
      try {
        await check(page.getByRole("region", { name: "Reprodutor do podcast" })).toBeVisible({
          timeout: 90000,
        });
      } catch (e) {
        console.error("podcast generation", await page.getByRole("alert").allTextContents());
        throw e;
      }

      await check(
        page.getByRole("button", { name: "Salvo na biblioteca", exact: true }),
      ).toBeVisible();
      console.log(
        "podcast voices",
        await page.evaluate(() => speechSynthesis.getVoices().map((v) => v.lang)),
      );
      const audioResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/assistant") &&
          response.request().postDataJSON()?.action === "podcast_audio",
        { timeout: 90000 },
      );
      await page.getByRole("button", { name: "Ouvir podcast", exact: true }).click();
      const response = await audioResponse;
      expect(response.ok()).toBe(true);
      const audioBytes = await response.body();
      expect(audioBytes.subarray(0, 4).toString()).toBe("RIFF");
      expect(audioBytes.length).toBeGreaterThan(4800);
      await check(page.getByText("Preparando o áudio do episódio…")).toBeHidden({ timeout: 90000 });
      await check(page.getByRole("button", { name: "Pausar podcast", exact: true })).toBeVisible({
        timeout: 90000,
      });
      await check(page.getByRole("alert")).toHaveCount(0);
      await page.getByLabel("Velocidade de reprodução").selectOption("1.5");
      await check(page.getByLabel("Velocidade de reprodução")).toHaveValue("1.5");
      await page.getByLabel("Velocidade de reprodução").selectOption("1");
      await page.getByRole("button", { name: "Pausar podcast", exact: true }).click();
      await check(page.getByRole("button", { name: "Ouvir podcast", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Ouvir podcast", exact: true }).click();
      await check(page.getByRole("button", { name: "Pausar podcast", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Próximo trecho", exact: true }).click();
      await check(page.getByText(/Trecho 2 de/)).toBeVisible();
      await check(page.getByText("Preparando o áudio do episódio…")).toBeHidden({ timeout: 90000 });
      await check(page.getByRole("alert")).toHaveCount(0);
      await page.getByRole("button", { name: "Trecho anterior", exact: true }).click();
      await check(page.getByText(/Trecho 1 de/)).toBeVisible();
      const downloaded = page.waitForEvent("download", { timeout: 180000 });
      await page.getByRole("button", { name: "Baixar áudio completo", exact: true }).click();
      const download = await downloaded;
      const path = await download.path();
      expect(path).toBeTruthy();
      const complete = await readFile(path!);
      expect(complete.subarray(0, 4).toString()).toBe("RIFF");
      expect(complete.length).toBeGreaterThan(audioBytes.length);
      await check(page.getByRole("alert")).toHaveCount(0);
      await page.getByRole("button", { name: /^Biblioteca/ }).click();
      await page.getByRole("textbox", { name: "Buscar episódios" }).fill("inexistente");
      await check(page.getByText(/Nenhum episódio encontrado/)).toBeVisible();
      await page.getByRole("textbox", { name: "Buscar episódios" }).fill("");
      await page.getByRole("button", { name: "Ouvir", exact: true }).click();
      await page.locator(".podcast-chapters summary").click();
      await page.locator(".podcast-chapters button").nth(1).click();
      await check(page.getByText(/Trecho 2 de/)).toBeVisible();
      await page.getByRole("button", { name: "Reiniciar podcast", exact: true }).click();
      await check(page.getByText(/Trecho 1 de/)).toBeVisible();
      await page.locator(".podcast-chapters summary").click();
      await page.locator(".podcast-script summary").click();
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "Copiar resposta", exact: true }).click();
      await check(page.getByRole("button", { name: "Texto copiado", exact: true })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("HTML");
      const previewReady = page.waitForEvent("popup");
      await page.getByRole("button", { name: "Imprimir / PDF", exact: true }).click();
      const preview = await previewReady;
      await check(preview.locator("pre")).toContainText("HTML");
      await preview.close();
      await page.locator(".podcast-script summary").click();
      for (const width of [1440, 1024, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await check(page.getByRole("region", { name: "Reprodutor do podcast" })).toBeVisible();
        await page.waitForTimeout(400);
        await check
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `test-results/podcast-real/studio-${width}.png`,
          fullPage: true,
          animations: "disabled",
        });
      }
      if (fixtureMode) {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.getByLabel("Sua pergunta").fill("O que é um elemento HTML?");
        await page.getByRole("button", { name: "Perguntar sobre o episódio" }).click();
        await check(
          page.getByText("Um elemento HTML organiza uma parte do conteúdo da página."),
        ).toBeVisible();
      }
      const podcasts = (await repo.list("materials")).filter((m) => m.folder === "Podcasts");
      expect(podcasts.length).toBe(1);
      expect(podcasts[0]!.content.length).toBeGreaterThan(300);
      await writeFile(
        fixtureMode
          ? "test-results/podcast-real/fixture-report.json"
          : "test-results/podcast-real/report.json",
        JSON.stringify(
          {
            realProvider: !fixtureMode,
            simulated: fixtureMode,
            generated: true,
            saved: true,
            realAudio: !fixtureMode,
            validWav: true,
            pauseResume: true,
            navigateParts: true,
            completeWavDownload: true,
            librarySearch: true,
            copyScript: true,
            printPreview: true,
            chapters: true,
            restart: true,
            liveSpeed: true,
            formatsAndSettings: true,
            questions: fixtureMode,
            responsiveWidths: [1440, 1024, 768, 375, 320],
            mobile: true,
            alerts: await page.getByRole("alert").allTextContents(),
          },
          null,
          2,
        ),
      );
    } catch (error) {
      if (debugPage) {
        console.error("podcast real failure", await debugPage.getByRole("alert").allTextContents());
        await debugPage.screenshot({
          path: "test-results/podcast-real/failure.png",
          fullPage: true,
        });
      }
      throw error;
    } finally {
      await browser?.close();
      server?.kill();
      closeLocalDatabase();
      vi.unstubAllEnvs();
      await rm(dir, { recursive: true, force: true });
    }
  },
  360000,
);
