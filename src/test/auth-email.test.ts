// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
import { handleLocalApi } from "@/lib/local/api.server";
import { localDatabase, closeLocalDatabase } from "@/lib/local/database.server";
let directory: string;
const email = "student@example.test",
  password = "Original-password-123";
async function call(body: object, cookie?: string) {
  return handleLocalApi(
    new Request("http://localhost:8080/api/local", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:8080",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}
async function signup() {
  const response = await call({ op: "auth:signup", email, password, name: "Estudante" });
  expect(response.status).toBe(200);
  return { response, token: mail.send.mock.calls.at(-1)![2] as string };
}
beforeEach(() => {
  vi.stubEnv("LOGIN_ALLOWED_EMAILS", "");
  directory = mkdtempSync(resolve("data/auth-email-test-"));
  vi.stubEnv("LOCAL_DATA_DIR", directory);
  vi.stubEnv("VITE_BACKEND", "local");
  vi.stubEnv("APP_ORIGIN", "http://localhost:8080");
  mail.send.mockReset().mockResolvedValue(undefined);
});
it("restringe login, sessões existentes e cadastro pela lista do servidor", async () => {
  const { token } = await signup();
  await call({ op: "auth:confirm-email", token });
  const login = await call({ op: "auth:login", email, password });
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  vi.stubEnv("LOGIN_ALLOWED_EMAILS", "admin@example.test,second@example.test");
  expect((await call({ op: "auth:login", email, password })).status).toBe(403);
  expect((await call({ op: "profile" }, cookie)).status).toBe(401);
  expect(
    (await call({ op: "auth:signup", email: "admin@example.test", password, name: "Admin" }))
      .status,
  ).toBe(403);
  vi.stubEnv("LOGIN_ALLOWED_EMAILS", `admin@example.test,${email}`);
  expect((await call({ op: "auth:login", email, password })).status).toBe(200);
});
afterEach(() => {
  closeLocalDatabase();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});
it("só permite login após confirmar o e-mail e não reutiliza confirmação", async () => {
  const { response, token } = await signup();
  expect(response.headers.get("set-cookie")).toBeNull();
  expect((await response.json()).data.session).toBeNull();
  expect((await call({ op: "auth:login", email, password })).status).toBe(403);
  const digest = createHash("sha256").update(token).digest("hex");
  expect(localDatabase().prepare("SELECT token_hash FROM auth_email_tokens").get()).toEqual({
    token_hash: digest,
  });
  expect((await call({ op: "auth:confirm-email", token })).status).toBe(200);
  expect((await call({ op: "auth:confirm-email", token })).status).toBe(400);
  expect((await call({ op: "auth:login", email, password })).status).toBe(200);
});
it("recupera por link, revoga sessões e rejeita reutilização e senha antiga", async () => {
  const { token } = await signup();
  await call({ op: "auth:confirm-email", token });
  const login = await call({ op: "auth:login", email, password });
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  expect((await call({ op: "auth:request-reset", email })).status).toBe(200);
  const reset = mail.send.mock.calls.at(-1)![2];
  expect((await call({ op: "auth:confirm-email", token: reset })).status).toBe(400);
  expect(
    (await call({ op: "auth:reset-password", token: reset, password: "New-password-123" })).status,
  ).toBe(200);
  expect((await call({ op: "profile" }, cookie)).status).toBe(401);
  expect(
    (await call({ op: "auth:reset-password", token: reset, password: "Another-password-123" }))
      .status,
  ).toBe(400);
  expect((await call({ op: "auth:login", email, password })).status).toBe(401);
  expect((await call({ op: "auth:login", email, password: "New-password-123" })).status).toBe(200);
});
it("recusa links expirados e permite reenviar confirmação", async () => {
  const { token } = await signup();
  localDatabase().prepare("UPDATE auth_email_tokens SET expires_at=0").run();
  expect((await call({ op: "auth:confirm-email", token })).status).toBe(400);
  expect((await call({ op: "auth:resend-confirmation", email })).status).toBe(200);
  expect(
    (await call({ op: "auth:confirm-email", token: mail.send.mock.calls.at(-1)![2] })).status,
  ).toBe(200);
});
it("não revela a existência de uma conta ao solicitar recuperação", async () => {
  const response = await call({ op: "auth:request-reset", email: "unknown@example.test" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: { sent: true } });
  expect(mail.send).not.toHaveBeenCalled();
});
it("não deixa cadastro bloqueado nem anuncia sucesso se o e-mail falhar", async () => {
  mail.send.mockRejectedValueOnce(new Error("SMTP unavailable"));
  expect((await call({ op: "auth:signup", email, password, name: "Estudante" })).status).toBe(503);
  expect(
    localDatabase().prepare("SELECT count(*) AS n FROM users WHERE email=?").get(email),
  ).toEqual({ n: 0 });
  await signup();
});
