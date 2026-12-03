import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { backendMode } from "@/lib/auth-config";
import { verifyLocalBearer } from "@/lib/local/auth.server";
import { createLocalRepo } from "@/lib/repo/local.server";
import { createCloudRepo } from "@/lib/repo/cloud";
import type { Database } from "@/integrations/supabase/types";

export const assistantJson = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      Vary: "Authorization",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function assistantUser(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return null;
  if (backendMode() === "local") {
    const session = verifyLocalBearer(token);
    return session ? { user: session.user, repo: createLocalRepo(session.user.id) } : null;
  }
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await client.auth.getUser(token);
  if (!data.user || (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now()))
    return null;
  const access = await (client as SupabaseClient).rpc("account_access_allowed");
  // Older installations have no administrative revocations until this migration is applied.
  if (access.error ? access.error.code !== "PGRST202" : access.data !== true) return null;
  return { user: data.user, repo: createCloudRepo(data.user.id, client) };
}
export async function assistantBody(request: Request, maxBytes = 12_000_000): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("EMPTY_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("BODY_LIMIT");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const requests = new Map<string, number[]>();
export function assistantRate(user: string, group: "academic" | "video" | "chat") {
  const now = Date.now();
  for (const [key, times] of requests)
    if (!times.some((at) => now - at < 60_000)) requests.delete(key);
  const key = `${user}:${group}`,
    recent = (requests.get(key) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= (group === "chat" ? 20 : 4)) return false;
  recent.push(now);
  if (requests.size >= 5000) requests.delete(requests.keys().next().value!);
  requests.set(key, recent);
  return true;
}
