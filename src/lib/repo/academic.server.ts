import { createClient } from "@supabase/supabase-js";
import { backendMode } from "@/lib/auth-config";
import { localDatabase } from "@/lib/local/database.server";
import type { AcademicDocument } from "@/lib/core/academic";
export function academicServiceClient() {
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("Cache acadêmico não configurado no servidor.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
/** Catálogo público de fontes oficiais; gravação exclusiva do backend. Dados pessoais usam Repo.updateProfile. */
export const academicCatalog = {
  async find(key?: string): Promise<AcademicDocument[]> {
    const now = new Date().toISOString();
    if (backendMode() === "local") {
      const db = localDatabase();
      const rows = key
        ? db
            .prepare("SELECT data FROM academic_documents WHERE identity_key=? AND expires_at>?")
            .all(key, now)
        : db.prepare("SELECT data FROM academic_documents WHERE expires_at>? LIMIT 200").all(now);
      return (rows as { data: string }[]).map((r) => JSON.parse(r.data));
    }
    let query = academicServiceClient()
      .from("academic_documents")
      .select("*")
      .gt("expires_at", now)
      .limit(200);
    if (key) query = query.eq("identity_key", key);
    const { data, error } = await query;
    if (error) throw new Error("Cache acadêmico indisponível.");
    return data ?? [];
  },
  async put(d: AcademicDocument) {
    if (!d.official || !d.source_url) return;
    if (backendMode() === "local") {
      localDatabase()
        .prepare(
          "INSERT INTO academic_documents(id,identity_key,source_url,expires_at,data) VALUES(?,?,?,?,?) ON CONFLICT(identity_key,source_url) DO UPDATE SET expires_at=excluded.expires_at,data=excluded.data",
        )
        .run(d.id, d.identity_key, d.source_url, d.expires_at, JSON.stringify(d));
      return;
    }
    const { error } = await academicServiceClient().from("academic_documents").upsert(
      {
        id: d.id,
        identity_key: d.identity_key,
        source_url: d.source_url,
        checked_at: d.checked_at,
        expires_at: d.expires_at,
        official: d.official,
        curriculum: d.curriculum,
        source_sha256: d.source_sha256,
        extraction_method: d.extraction_method,
      },
      { onConflict: "identity_key,source_url" },
    );
    if (error) throw new Error("Não foi possível armazenar o PPC.");
  },
};

export async function storeAcademicCandidate(owner: string, d: AcademicDocument) {
  const expires = new Date(Date.now() + 86400000).toISOString();
  const now = new Date().toISOString();
  if (backendMode() === "local") {
    localDatabase().prepare("DELETE FROM academic_candidates WHERE expires_at<=?").run(now);
    localDatabase()
      .prepare(
        "INSERT INTO academic_candidates(owner,id,data,expires_at) VALUES(?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at",
      )
      .run(owner, d.id, JSON.stringify(d), expires);
    return;
  }
  await academicServiceClient().from("academic_candidates").delete().lte("expires_at", now);
  const { error } = await academicServiceClient()
    .from("academic_candidates")
    .upsert({ user_id: owner, id: d.id, data: d, expires_at: expires });
  if (error)
    throw new Error(
      "Não foi possível guardar a análise privada do PPC. Aplique a migração acadêmica.",
    );
}
export async function getAcademicCandidate(
  owner: string,
  id: string,
): Promise<AcademicDocument | null> {
  if (backendMode() === "local") {
    const row = localDatabase()
      .prepare("SELECT data FROM academic_candidates WHERE owner=? AND id=? AND expires_at>?")
      .get(owner, id, new Date().toISOString()) as { data: string } | undefined;
    return row ? JSON.parse(row.data) : null;
  }
  const { data, error } = await academicServiceClient()
    .from("academic_candidates")
    .select("data")
    .eq("user_id", owner)
    .eq("id", id)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error("Análise acadêmica indisponível.");
  return data?.data ?? null;
}
export async function acquireAcademicLease(key: string) {
  const now = new Date().toISOString(),
    expires = new Date(Date.now() + 600000).toISOString();
  if (backendMode() === "local") {
    const db = localDatabase();
    db.prepare("DELETE FROM academic_leases WHERE expires_at<=?").run(now);
    return (
      Number(
        db
          .prepare("INSERT OR IGNORE INTO academic_leases(lock_key,expires_at) VALUES(?,?)")
          .run(key, expires).changes,
      ) > 0
    );
  }
  const client = academicServiceClient();
  await client.from("academic_leases").delete().lte("expires_at", now);
  const { error } = await client
    .from("academic_leases")
    .insert({ lock_key: key, expires_at: expires });
  if (error?.code === "23505") return false;
  if (error) throw new Error("Controle de processamento indisponível.");
  return true;
}
export async function releaseAcademicLease(key: string) {
  if (backendMode() === "local") {
    localDatabase().prepare("DELETE FROM academic_leases WHERE lock_key=?").run(key);
    return;
  }
  await academicServiceClient().from("academic_leases").delete().eq("lock_key", key);
}
