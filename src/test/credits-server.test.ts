// @vitest-environment node
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { localDatabase, closeLocalDatabase } from "@/lib/local/database.server";
import { createCreditsRepo } from "@/lib/repo/credits.server";
import { reserveUsage } from "@/lib/ai/usage.server";
import { withUsageOperation } from "@/lib/ai/usage-context.server";
let directory: string;
let owner: string;
beforeEach(() => {
  mkdirSync("data", { recursive: true });
  directory = mkdtempSync(resolve("data/credits-test-"));
  vi.stubEnv("LOCAL_DATA_DIR", directory);
  vi.stubEnv("VITE_BACKEND", "local");
  vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "");
  vi.stubEnv("AI_MONTHLY_REQUEST_LIMIT", "");
  owner = randomUUID();
  localDatabase()
    .prepare("INSERT INTO users(id,email,name,password,recovery,profile) VALUES(?,?,?,?,?,?)")
    .run(owner, "credits@example.test", "Credits", "test", "test", "{}");
});
afterEach(() => {
  closeLocalDatabase();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});
it("reserva atomicamente até o saldo Free e rejeita o excedente sem saldo negativo", async () => {
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => reserveUsage(owner)));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(15);
  expect((await createCreditsRepo(owner).balance()).remaining).toBe(0);
  expect(
    localDatabase().prepare("SELECT count(*) AS n FROM ai_usage WHERE owner=?").get(owner)?.["n"],
  ).toBe(15);
});
it("cobra uma vez nas chamadas internas, mas cobra novamente uma nova ação", async () => {
  await withUsageOperation(async () => {
    await Promise.all([reserveUsage(owner), reserveUsage(owner), reserveUsage(owner)]);
    await reserveUsage(owner);
  });
  expect((await createCreditsRepo(owner).balance()).used).toBe(1);
  await withUsageOperation(() => reserveUsage(owner));
  expect((await createCreditsRepo(owner).balance()).used).toBe(2);
});
it("narração por partes e retomadas usa uma única reserva persistente", async () => {
  await reserveUsage(owner, "podcast-audio:episode-1");
  await reserveUsage(owner, "podcast-audio:episode-1");
  await reserveUsage(owner, "podcast-audio:episode-2");
  expect((await createCreditsRepo(owner).balance()).used).toBe(2);
});
it("atribui planos no servidor, preserva consumo após upgrade/downgrade e respeita expiração", async () => {
  const repo = createCreditsRepo(owner);
  await reserveUsage(owner);
  await repo.setPlan("premium_plus", null);
  expect(await repo.balance()).toMatchObject({
    plan: "premium_plus",
    allowance: 600,
    used: 1,
    remaining: 599,
  });
  await repo.setPlan("premium", null);
  expect(await repo.balance()).toMatchObject({ allowance: 200, used: 1, remaining: 199 });
  await repo.setPlan("premium", "2020-01-01T00:00:00Z");
  expect(await repo.balance()).toMatchObject({ plan: "free", used: 1, remaining: 14 });
});
it("renova no próximo mês e mantém uso isolado entre contas", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
  await reserveUsage(owner, "episode");
  expect((await createCreditsRepo(owner).balance()).used).toBe(1);
  const other = randomUUID();
  expect((await createCreditsRepo(other).balance()).used).toBe(0);
  vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
  expect((await createCreditsRepo(owner).balance()).used).toBe(0);
  await reserveUsage(owner, "episode");
  expect((await createCreditsRepo(owner).balance()).used).toBe(1);
});
it("respeita limites adicionais configurados sem ampliar o plano", async () => {
  vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
  vi.stubEnv("AI_MONTHLY_REQUEST_LIMIT", "1000");
  await reserveUsage(owner);
  await expect(reserveUsage(owner)).rejects.toThrow("USAGE_LIMIT");
  expect((await createCreditsRepo(owner).balance()).allowance).toBe(15);
});
it("adiciona créditos sem limite do plano, sem duplicar uma concessão reenviada", async () => {
  const repo = createCreditsRepo(owner),
    grantId = randomUUID();
  await repo.grant(5000, grantId);
  await repo.grant(5000, grantId);
  expect(await repo.balance()).toMatchObject({
    plan: "free",
    bonusRemaining: 5000,
    remaining: 5015,
  });
  await expect(repo.grant(10, grantId)).rejects.toThrow("já utilizado");
  await expect(repo.grant(-1, randomUUID())).rejects.toThrow("inválida");
  await expect(repo.grant(1.5, randomUUID())).rejects.toThrow("inválida");
});
it("usa a franquia antes dos extras, impede saldo negativo e preserva extras entre meses e planos", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T12:00:00Z"));
  const repo = createCreditsRepo(owner);
  await repo.grant(3, randomUUID());
  for (let i = 0; i < 15; i++) await reserveUsage(owner);
  expect(await repo.balance()).toMatchObject({ planRemaining: 0, bonusRemaining: 3, remaining: 3 });
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => reserveUsage(owner)));
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
  expect(await repo.balance()).toMatchObject({ bonusRemaining: 0, remaining: 0 });
  await repo.grant(8, randomUUID());
  await repo.setPlan("premium", null);
  expect(await repo.balance()).toMatchObject({ bonusRemaining: 8, remaining: 193 });
  vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
  expect(await repo.balance()).toMatchObject({ used: 0, bonusRemaining: 8, remaining: 208 });
});

it("usa créditos concedidos após atingir o limite diário e cobra só uma vez", async () => {
  vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
  const repo = createCreditsRepo(owner);
  await reserveUsage(owner);
  await repo.grant(190, randomUUID());
  expect(await repo.balance()).toMatchObject({ bonusRemaining: 190, planRemaining: 14 });
  await withUsageOperation(async () => {
    await Promise.all([reserveUsage(owner), reserveUsage(owner)]);
  });
  expect(await repo.balance()).toMatchObject({ bonusRemaining: 189, planRemaining: 14, used: 2 });
});
