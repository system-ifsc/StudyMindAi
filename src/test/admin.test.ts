// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
import { handleAdmin } from "@/lib/admin.server";
import { handleLocalApi } from "@/lib/local/api.server";
import { closeLocalDatabase, localDatabase } from "@/lib/local/database.server";
import { verifyLocalBearer } from "@/lib/local/auth.server";
import { createLocalRepo } from "@/lib/repo/local.server";
import { createLocalAdminRepo } from "@/lib/repo/admin-local.server";
let directory: string;
const password = "Admin-test-password-123";
type Account = { id: string; token: string; email: string };
let owner: Account, student: Account, other: Account;
async function auth(body: unknown) {
  return handleLocalApi(
    new Request("http://localhost:8080/api/local", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify(body),
    }),
  );
}
async function login(email: string) {
  const response = await auth({ op: "auth:login", email, password });
  const { data } = await response.json();
  return { id: data.user.id, token: data.session.access_token, email } as Account;
}
async function call(body: unknown, account?: Account, origin = "http://localhost:8080") {
  return handleAdmin(
    new Request("http://localhost:8080/api/admin", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(account ? { Authorization: `Bearer ${account.token}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}
beforeAll(async () => {
  mkdirSync("data", { recursive: true });
  directory = mkdtempSync(resolve("data/admin-test-"));
  vi.stubEnv("LOCAL_DATA_DIR", directory);
  vi.stubEnv("VITE_BACKEND", "local");
  vi.stubEnv("ADMIN_EMAILS", "owner@admin.example");
  const register = async (email: string) => {
    expect(
      (await auth({ op: "auth:signup", email, password, name: email.split("@")[0] })).status,
    ).toBe(200);
    const token = mail.send.mock.calls.at(-1)![2];
    await auth({ op: "auth:confirm-email", token });
    return login(email);
  };
  owner = await register("owner@admin.example");
  student = await register("student@admin.example");
  other = await register("other@admin.example");
});
afterAll(() => {
  closeLocalDatabase();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});
describe("administração autenticada e isolada", () => {
  it("não dá acesso a visitantes, contas comuns ou origens externas", async () => {
    expect((await call({ action: "accounts" })).status).toBe(401);
    expect(
      (await call({ action: "accounts", role: "admin", email: owner.email }, student)).status,
    ).toBe(403);
    expect((await call({ action: "accounts" }, owner, "https://other.example")).status).toBe(403);
    expect((await (await call({ action: "status" }, student)).json()).data.admin).toBe(false);
    expect((await (await call({ action: "status" }, owner)).json()).data.admin).toBe(true);
  });
  it("não permite autoelevação por metadados do perfil", async () => {
    const db = localDatabase();
    const profile = await createLocalRepo(student.id).getProfile();
    db.prepare("UPDATE users SET profile=? WHERE id=?").run(
      JSON.stringify({ ...profile, role: "admin", email: owner.email }),
      student.id,
    );
    expect((await call({ action: "accounts" }, student)).status).toBe(403);
  });
  it("presença só atualiza a conta autenticada e expira após 90 segundos", async () => {
    expect((await call({ action: "presence", id: owner.id }, student)).status).toBe(200);
    const db = localDatabase();
    expect(db.prepare("SELECT user_id FROM user_presence").all()).toEqual([
      { user_id: student.id },
    ]);
    let result = (await (await call({ action: "accounts", filter: "online" }, owner)).json()).data;
    expect(result.users.map((row: { id: string }) => row.id)).toEqual([student.id]);
    db.prepare("UPDATE user_presence SET last_seen=? WHERE user_id=?").run(
      new Date(Date.now() - 91000).toISOString(),
      student.id,
    );
    result = (await (await call({ action: "accounts", filter: "online" }, owner)).json()).data;
    expect(result.total).toBe(0);
  });
  it("lista, pesquisa e pagina sem expor credenciais", async () => {
    const response = await call({ action: "accounts", search: "student@" }, owner);
    const result = await response.json();
    expect(result.data.total).toBe(1);
    expect(result.data.overview.total).toBe(3);
    expect(result.data.users[0]).toMatchObject({ id: student.id, admin: false, confirmed: true });
    expect(Object.keys(result.data.users[0]).sort()).toEqual([
      "admin",
      "banned_until",
      "confirmed",
      "created_at",
      "email",
      "id",
      "last_seen",
      "name",
    ]);
    expect(JSON.stringify(result)).not.toContain("password");
    const secondPage = await (await call({ action: "accounts", page: 2 }, owner)).json();
    expect(secondPage.data.users).toEqual([]);
  });
  it("banimento revoga sessões e impede login, e desbloquear permite novo login", async () => {
    const response = await call(
      { action: "ban", id: student.id, days: 7, reason: "Teste de bloqueio" },
      owner,
    );
    expect(response.status).toBe(200);
    expect(verifyLocalBearer(student.token)).toBeNull();
    expect((await auth({ op: "auth:login", email: student.email, password })).status).toBe(403);
    const banned = await (await call({ action: "accounts", filter: "banned" }, owner)).json();
    expect(banned.data.users.map((row: { id: string }) => row.id)).toEqual([student.id]);
    expect(
      (await call({ action: "unban", id: student.id, reason: "Teste de desbloqueio" }, owner))
        .status,
    ).toBe(200);
    student = await login(student.email);
    expect(verifyLocalBearer(student.token)).toBeTruthy();
  });
  it("protege o próprio administrador e os demais e-mails autorizados", async () => {
    expect(
      (await call({ action: "ban", id: owner.id, days: 7, reason: "Teste" }, owner)).status,
    ).toBe(403);
    vi.stubEnv("ADMIN_EMAILS", `${owner.email},${other.email}`);
    expect(
      (
        await call(
          { action: "delete", id: other.id, confirmation: "APAGAR", reason: "Teste" },
          owner,
        )
      ).status,
    ).toBe(403);
    vi.stubEnv("ADMIN_EMAILS", owner.email);
    expect(verifyLocalBearer(owner.token)).toBeTruthy();
  });
  it("valida motivo, duração, UUID e confirmação no servidor", async () => {
    expect(
      (await call({ action: "ban", id: student.id, days: -2, reason: "Teste" }, owner)).status,
    ).toBe(400);
    expect((await call({ action: "revoke", id: student.id, reason: " " }, owner)).status).toBe(400);
    expect(
      (
        await call(
          { action: "delete", id: student.id, reason: "Teste", confirmation: "apagar" },
          owner,
        )
      ).status,
    ).toBe(400);
    expect((await call({ action: "detail", id: "invalid" }, owner)).status).toBe(400);
  });
  it("edita o perfil e inspeciona somente os registros da conta selecionada", async () => {
    const one = createLocalRepo(student.id),
      two = createLocalRepo(other.id);
    await one.insert("goals", { title: "Meta do estudante", done: false, target_date: null });
    await two.insert("goals", { title: "Meta de outra conta", done: false, target_date: null });
    expect(
      (
        await call(
          {
            action: "profile",
            id: student.id,
            name: "Nome atualizado",
            objective: "Objetivo atualizado",
            reason: "Correção solicitada",
          },
          owner,
        )
      ).status,
    ).toBe(200);
    const detail = await (await call({ action: "detail", id: student.id }, owner)).json();
    expect(detail.data.profile.display_name).toBe("Nome atualizado");
    expect(detail.data.counts.goals).toBe(1);
    const records = await (
      await call({ action: "records", id: student.id, table: "goals" }, owner)
    ).json();
    expect(records.data.rows).toHaveLength(1);
    expect(records.data.rows[0].title).toBe("Meta do estudante");
    const exported = await (
      await call({ action: "export", id: student.id, reason: "Atendimento ao usuário" }, owner)
    ).json();
    expect(exported.data.records.goals).toHaveLength(1);
    expect(JSON.stringify(exported)).not.toContain("Meta de outra conta");
  });
  it("encerra sessões existentes e mantém a possibilidade de entrar novamente", async () => {
    expect(
      (await call({ action: "revoke", id: student.id, reason: "Solicitação de segurança" }, owner))
        .status,
    ).toBe(200);
    expect(verifyLocalBearer(student.token)).toBeNull();
    student = await login(student.email);
  });
  it("registra consultas e alterações na auditoria", async () => {
    const result = await (await call({ action: "audit" }, owner)).json();
    expect(result.data.rows.some((row: { action: string }) => row.action === "ban:completed")).toBe(
      true,
    );
    expect(result.data.rows.every((row: { actor: string }) => row.actor === owner.id)).toBe(true);
    const failedAudit = createLocalAdminRepo();
    failedAudit.audit = async () => {
      throw new Error("audit unavailable");
    };
    const before = await createLocalRepo(student.id).getProfile();
    const request = new Request("http://localhost:8080/api/admin", {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({
        action: "profile",
        id: student.id,
        name: "Não alterar",
        objective: "",
        reason: "Teste de falha",
      }),
    });
    expect((await handleAdmin(request, failedAudit)).status).toBe(503);
    expect(await createLocalRepo(student.id).getProfile()).toEqual(before);
  });
  it("exclui os dados da conta indicada e preserva outras contas", async () => {
    expect(
      (
        await call(
          {
            action: "delete",
            id: student.id,
            confirmation: "APAGAR",
            reason: "Solicitação do titular",
          },
          owner,
        )
      ).status,
    ).toBe(200);
    expect(
      localDatabase().prepare("SELECT id FROM users WHERE id=?").get(student.id),
    ).toBeUndefined();
    expect((await createLocalRepo(other.id).list("goals"))[0]?.title).toBe("Meta de outra conta");
    expect((await call({ action: "detail", id: student.id }, owner)).status).toBe(404);
  });
  it("feedback da plataforma só fica disponível aos administradores", async () => {
    localDatabase()
      .prepare(
        "INSERT INTO app_feedback(id,user_id,name,email,category,message) VALUES(?,?,?,?,?,?)",
      )
      .run(
        crypto.randomUUID(),
        other.id,
        "Outro",
        other.email,
        "Sugestão",
        "Melhorar o calendário",
      );
    expect((await call({ action: "feedback" }, other)).status).toBe(403);
    const result = await (await call({ action: "feedback" }, owner)).json();
    expect(result.data.total).toBe(1);
    expect(result.data.rows[0].message).toBe("Melhorar o calendário");
  });
  it("somente admin concede créditos a qualquer conta e muda planos com auditoria", async () => {
    const { createCreditsRepo } = await import("@/lib/repo/credits.server");
    const payload = {
      action: "credit_grant",
      id: other.id,
      amount: 1234,
      request_id: crypto.randomUUID(),
      reason: "Concessão administrativa",
    };
    expect((await call(payload, other)).status).toBe(403);
    expect((await call(payload, owner)).status).toBe(200);
    expect((await call(payload, owner)).status).toBe(200);
    expect((await createCreditsRepo(other.id).balance()).bonusRemaining).toBe(1234);
    expect(
      (await call({ ...payload, request_id: crypto.randomUUID(), amount: 0 }, owner)).status,
    ).toBe(400);
    expect(
      (await call({ ...payload, id: owner.id, request_id: crypto.randomUUID(), amount: 20 }, owner))
        .status,
    ).toBe(200);
    expect((await createCreditsRepo(owner.id).balance()).bonusRemaining).toBe(20);
    expect(
      (
        await call(
          {
            action: "plan",
            id: owner.id,
            plan: "premium_plus",
            expires_at: null,
            reason: "Plano administrativo",
          },
          owner,
        )
      ).status,
    ).toBe(200);
    expect((await createCreditsRepo(owner.id).balance()).plan).toBe("premium_plus");
    const audit = localDatabase()
      .prepare("SELECT reason FROM admin_audit WHERE action='credit_grant:completed' AND target=?")
      .get(other.id);
    expect(audit?.["reason"]).toContain("1234");
  });
  it("sem configuração não há acesso administrativo", async () => {
    vi.stubEnv("ADMIN_EMAILS", "");
    expect((await call({ action: "accounts" }, owner)).status).toBe(403);
    vi.stubEnv("ADMIN_EMAILS", owner.email);
  });
});
