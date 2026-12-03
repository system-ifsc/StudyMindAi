import { test, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID, scryptSync, createHash } from "node:crypto";
import { resolve } from "node:path";

test("exclui a conta pela tela, encerra o acesso e preserva outra conta", async ({ page }) => {
  const health = await page.request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  // Only the isolated SQLite database started by playwright.config.ts is used.
  const db = new DatabaseSync(resolve("test-results/server-data/studymind.sqlite"));
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  const id = randomUUID(),
    otherId = randomUUID();
  const email = `delete-e2e-${id}@example.invalid`;
  const password = randomBytes(24).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const encoded = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
  const profile = (owner: string) =>
    JSON.stringify({
      id: owner,
      display_name: "Exclusão de teste",
      course: "Informática para Internet",
      objective: "Teste",
      weekly_hours: 5,
      availability: [60, 60, 60, 60, 60, 0, 0],
      onboarded: true,
      tutorial_completed: true,
    });
  const insert = db.prepare(
    "INSERT INTO users(id,email,name,password,recovery,profile,email_confirmed) VALUES(?,?,?,?,?,?,1)",
  );
  insert.run(id, email, "Exclusão de teste", encoded, "test-only", profile(id));
  insert.run(
    otherId,
    `other-${otherId}@example.invalid`,
    "Outra conta",
    encoded,
    "test-only",
    profile(otherId),
  );
  const material = randomUUID();
  db.prepare("INSERT INTO records(owner,table_name,id,data) VALUES(?,?,?,?)").run(
    id,
    "materials",
    material,
    JSON.stringify({
      id: material,
      name: "Material privado",
      kind: "txt",
      content: "Conteúdo do teste",
      subject_id: null,
    }),
  );
  db.prepare("INSERT INTO files(owner,id,bytes) VALUES(?,?,?)").run(
    id,
    material,
    Buffer.from("private"),
  );
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(
    `account:${createHash("sha256").update(email).digest("hex")}`,
    Date.now(),
  );
  try {
    expect(
      (await page.request.post("/api/local", { data: { op: "auth:login", email, password } })).ok(),
    ).toBeTruthy();
    await page.goto("/app/configuracoes");
    await page.getByRole("button", { name: /^Apagar conta Exclua/ }).click();
    await page.getByRole("button", { name: "Apagar minha conta", exact: true }).click();
    await page.getByLabel("Digite APAGAR para confirmar").fill("  apagar  ");
    await expect(
      page.getByRole("button", { name: "Apagar conta definitivamente", exact: true }),
    ).toBeEnabled();
    await page.getByLabel("Digite APAGAR para confirmar").press("Enter");
    await expect(page).toHaveURL(/\/login\?deleted=1$/);
    await expect(
      page.getByRole("status").filter({ hasText: "Sua conta foi apagada." }),
    ).toBeVisible();
    expect(db.prepare("SELECT id FROM users WHERE id=?").get(id)).toBeUndefined();
    for (const table of [
      "sessions",
      "records",
      "files",
      "auth_email_tokens",
      "ai_usage",
      "transcription_cache",
    ]) {
      expect(db.prepare(`SELECT count(*) n FROM ${table} WHERE owner=?`).get(id)).toEqual({ n: 0 });
    }
    expect(db.prepare("SELECT id FROM users WHERE id=?").get(otherId)).toBeTruthy();
    expect((await page.request.post("/api/local", { data: { op: "profile" } })).status()).toBe(401);
    expect(
      (
        await page.request.post("/api/local", { data: { op: "auth:login", email, password } })
      ).status(),
    ).toBe(401);
  } finally {
    for (const owner of [id, otherId]) {
      for (const table of [
        "ai_usage",
        "academic_candidates",
        "media_uploads",
        "transcription_cache",
        "media_usage",
      ])
        db.prepare(`DELETE FROM ${table} WHERE owner=?`).run(owner);
      db.prepare("DELETE FROM users WHERE id=?").run(owner);
    }
    db.prepare("DELETE FROM attempts WHERE key=?").run(
      `account:${createHash("sha256").update(email).digest("hex")}`,
    );
    db.close();
  }
});
