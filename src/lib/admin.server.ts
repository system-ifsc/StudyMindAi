import { createCreditsRepo } from "@/lib/repo/credits.server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { backendMode } from "@/lib/auth-config";
import { localSession, verifyLocalBearer, LocalError } from "@/lib/local/auth.server";
import { localDatabase } from "@/lib/local/database.server";
import {
  adminRequestSchema,
  adminTargetError,
  isAdminEmail,
  adminOnlyAccount,
} from "@/lib/core/admin";
import { TABLES } from "@/lib/core/types";
import { createLocalAdminRepo } from "@/lib/repo/admin-local.server";
import { createCloudAdminRepo } from "@/lib/repo/admin-cloud.server";
import type { AdminRepo } from "@/lib/repo/admin";

const headers = {
  "Cache-Control": "no-store",
  Vary: "Authorization, Cookie",
  "X-Content-Type-Options": "nosniff",
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
const rates = new Map<string, { start: number; count: number }>();
export async function adminIdentity(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (backendMode() === "local") {
    const session = token ? verifyLocalBearer(token) : localSession(request);
    if (!session) return null;
    const row = localDatabase()
      .prepare("SELECT email_confirmed FROM users WHERE id=?")
      .get(session.user.id);
    return row?.["email_confirmed"] ? session.user : null;
  }
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!token || !url || !key) return null;
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (
    error ||
    !data.user?.email_confirmed_at ||
    (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now())
  )
    return null;
  const access = await client.rpc("account_access_allowed");
  if (access.error)
    throw new LocalError("Serviço administrativo indisponível. Verifique as migrações.", 503);
  if (access.data !== true) return null;
  return data.user;
}
export async function handleAdmin(request: Request, suppliedRepo?: AdminRepo) {
  let repo: AdminRepo | undefined;
  let audit: { actor: string; target: string; action: string; reason: string } | undefined;
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== (process.env["APP_ORIGIN"] || new URL(request.url).origin))
      throw new LocalError("Origem não permitida.", 403);
    const user = await adminIdentity(request);
    if (!user) throw new LocalError("Entre novamente na sua conta.", 401);
    const now = Date.now();
    const rate = rates.get(user.id);
    if (!rate || now - rate.start >= 60000) {
      for (const [key, value] of rates) if (now - value.start >= 60000) rates.delete(key);
      rates.set(user.id, { start: now, count: 1 });
    } else if (++rate.count > 120)
      throw new LocalError("Muitas operações. Aguarde um minuto.", 429);
    const reader = request.body?.getReader();
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    if (reader)
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.length;
          if (bytes > 16000) {
            await reader.cancel();
            throw new LocalError("Requisição grande demais.", 413);
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
    const body = adminRequestSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    const admin = isAdminEmail(user.email, process.env["ADMIN_EMAILS"] || "");
    if (body.action === "status")
      return json({
        data: {
          admin,
          adminOnly: adminOnlyAccount(
            user.email,
            process.env["ADMIN_EMAILS"] || "",
            process.env["ADMIN_ONLY_EMAILS"] || "",
          ),
        },
      });
    if (body.action !== "presence" && !admin)
      throw new LocalError("Acesso exclusivo de administradores.", 403);
    repo =
      suppliedRepo || (backendMode() === "local" ? createLocalAdminRepo() : createCloudAdminRepo());
    if (body.action === "presence") {
      await repo.presence(user.id);
      return json({ data: null });
    }
    if (body.action === "accounts")
      return json({ data: await repo.accounts(body.search, body.filter, body.page) });
    if (body.action === "feedback") return json({ data: await repo.feedback(body.page) });
    if (body.action === "audit") return json({ data: await repo.audits(body.page) });
    const target = await repo.account(body.id);
    const actor = user.id;
    const targetRepo = repo.userRepo(target.id);
    const log = async (action: string, reason: string) =>
      repo!.audit({ actor, target: target.id, action, reason });
    if (body.action === "plan_status") {
      await log("plan_status", "Consulta de plano e créditos");
      return json({ data: await createCreditsRepo(target.id).balance() });
    }
    if (body.action === "detail") {
      await log("detail", "Consulta administrativa do perfil e indicadores");
      const profile = await targetRepo.getProfile();
      const counts = await repo.counts(target.id);
      return json({ data: { user: target, profile, counts } });
    }
    if (body.action === "records") {
      await log("records", `Consulta de ${body.table}, página ${body.page}`);
      return json({ data: await repo.records(target.id, body.table, body.page) });
    }
    if (body.action === "download") {
      await log("download", `Download administrativo do arquivo ${body.file_id}`);
      return new Response(await targetRepo.downloadMaterialFile(body.file_id), { headers });
    }
    if (body.action === "export") {
      await log("export", body.reason);
      const profile = await targetRepo.getProfile();
      const records = Object.fromEntries(
        await Promise.all(TABLES.map(async (table) => [table, await targetRepo.list(table)])),
      );
      return json({
        data: {
          version: "admin-records-1",
          exported_at: new Date().toISOString(),
          profile,
          records,
        },
      });
    }
    const protectedTarget = adminTargetError(actor, target);
    if (protectedTarget && body.action !== "plan" && body.action !== "credit_grant")
      throw new LocalError(protectedTarget, 403);
    audit = {
      actor,
      target: target.id,
      action: body.action,
      reason:
        body.action === "plan"
          ? `${body.reason} | plano=${body.plan}; expiração=${body.expires_at ?? "sem prazo"}`
          : body.action === "credit_grant"
            ? `${body.reason} | créditos=+${body.amount}; concessão=${body.request_id}`
            : body.reason,
    };
    // Refuse the operation if its intention cannot first be recorded.
    await repo.audit({ ...audit, action: `${body.action}:requested` });
    switch (body.action) {
      case "credit_grant":
        await createCreditsRepo(target.id).grant(body.amount, body.request_id);
        break;
      case "plan":
        await createCreditsRepo(target.id).setPlan(body.plan, body.expires_at);
        break;
      case "ban":
        await repo.ban(target.id, new Date(now + body.days * 86400000).toISOString());
        break;
      case "unban":
        await repo.ban(target.id, null);
        break;
      case "revoke":
        await repo.revoke(target.id);
        break;
      case "delete":
        await repo.remove(target.id);
        break;
      case "profile":
        await targetRepo.updateProfile({ display_name: body.name, objective: body.objective });
        break;
    }
    await repo.audit({ ...audit, action: `${body.action}:completed` });
    audit = undefined;
    return json({ data: null });
  } catch (error) {
    if (audit && repo)
      await repo.audit({ ...audit, action: `${audit.action}:failed` }).catch(() => undefined);
    if (error instanceof LocalError) return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return json({ error: "Confira os campos e a confirmação da operação." }, 400);
    console.error("Admin operation failed", error instanceof Error ? error.name : "unknown");
    return json(
      {
        error:
          "Não foi possível concluir. Verifique o serviço e as migrações do painel e tente novamente.",
      },
      503,
    );
  }
}
