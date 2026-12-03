import { TABLES } from "@/lib/core/types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isAdminEmail } from "@/lib/core/admin";
import { createCloudRepo } from "./cloud";
import type { AdminRepo, AdminAccount, AdminAccounts, AdminAudit, AdminFeedback } from "./admin";
import type { Database } from "@/integrations/supabase/types";

function check(error: { message: string } | null) {
  if (error)
    throw new Error(
      "Não foi possível concluir a operação administrativa. Verifique as migrações e o serviço do banco.",
    );
}
async function removeFiles(client: SupabaseClient, id: string) {
  const bucket = client.storage.from("study-materials");
  const paths: string[] = [];
  async function walk(prefix: string) {
    for (let offset = 0; ; offset += 100) {
      const result = await bucket.list(prefix, {
        limit: 100,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      check(result.error);
      if (!result.data) throw new Error("Não foi possível listar os arquivos.");
      for (const row of result.data) {
        if (row.id) paths.push(`${prefix}/${row.name}`);
        else await walk(`${prefix}/${row.name}`);
      }
      if (result.data.length < 100) break;
    }
  }
  await walk(id);
  for (let start = 0; start < paths.length; start += 100)
    check((await bucket.remove(paths.slice(start, start + 100))).error);
}
export function createCloudAdminRepo(): AdminRepo {
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key)
    throw new Error("Configure o serviço administrativo no servidor para usar o painel.");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const mark = (user: AdminAccount): AdminAccount => ({
    ...user,
    admin: isAdminEmail(user.email, process.env["ADMIN_EMAILS"] || ""),
  });
  return {
    async feedback(page) {
      const result = await client
        .from("app_feedback")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * 30, page * 30 - 1);
      check(result.error);
      return { rows: (result.data || []) as AdminFeedback[], total: result.count || 0 };
    },
    async presence(id) {
      check(
        (
          await client
            .from("user_presence")
            .upsert({ user_id: id, last_seen: new Date().toISOString() })
        ).error,
      );
    },
    async accounts(search, filter, page) {
      const { data, error } = await client.rpc("admin_accounts", {
        q: search,
        state: filter,
        p_page: page,
      });
      check(error);
      const result = data as AdminAccounts;
      return { ...result, users: result.users.map(mark) };
    },
    async account(id) {
      const { data, error } = await client.auth.admin.getUserById(id);
      check(error);
      if (!data.user) throw new Error("Conta não encontrada.");
      const { data: presence, error: presenceError } = await client
        .from("user_presence")
        .select("last_seen")
        .eq("user_id", id)
        .maybeSingle();
      check(presenceError);
      const user = data.user;
      return mark({
        id,
        email: user.email || "",
        name: user.user_metadata?.["name"] || "Estudante",
        confirmed: Boolean(user.email_confirmed_at),
        created_at: user.created_at || null,
        last_seen: presence?.last_seen || null,
        banned_until: user.banned_until || null,
        admin: false,
      });
    },
    userRepo: (id) => createCloudRepo(id, client as SupabaseClient<Database>),
    async counts(id) {
      return Object.fromEntries(
        await Promise.all(
          TABLES.map(async (table) => {
            const result = await client
              .from(table)
              .select("id", { count: "exact", head: true })
              .eq("user_id", id);
            check(result.error);
            return [table, result.count || 0];
          }),
        ),
      );
    },
    async records(id, table, page) {
      const result = await client
        .from(table)
        .select("*", { count: "exact" })
        .eq("user_id", id)
        .order("id", { ascending: true })
        .range((page - 1) * 25, page * 25 - 1);
      check(result.error);
      return { rows: (result.data || []) as Record<string, unknown>[], total: result.count || 0 };
    },
    async ban(id, until) {
      const duration = until
        ? `${Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / 3600000))}h`
        : "none";
      check((await client.auth.admin.updateUserById(id, { ban_duration: duration })).error);
      check((await client.rpc("admin_revoke_sessions", { target_id: id })).error);
    },
    async revoke(id) {
      check((await client.rpc("admin_revoke_sessions", { target_id: id })).error);
    },
    async remove(id) {
      await removeFiles(client, id);
      check((await client.auth.admin.deleteUser(id)).error);
    },
    async audit(entry) {
      check((await client.from("admin_audit").insert(entry)).error);
    },
    async audits(page) {
      const { data, error, count } = await client
        .from("admin_audit")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * 30, page * 30 - 1);
      check(error);
      return { rows: (data || []) as AdminAudit[], total: count || 0 };
    },
  };
}
