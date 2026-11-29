import { randomUUID } from "node:crypto";
import { localDatabase, transaction } from "@/lib/local/database.server";
import { MAX_LESSON_BYTES } from "@/lib/core/video";
import type { MediaRepo, MediaJob } from "./types";

/** Every query is owner-scoped; no caller-provided paths or account IDs are accepted. */
export function createMediaRepo(owner: string): MediaRepo {
  const db = localDatabase();
  const get = (id: string) => {
    const row = db
      .prepare("SELECT * FROM media_uploads WHERE id=? AND owner=? AND expires>?")
      .get(id, owner, Date.now()) as MediaJob | undefined;
    if (!row) throw new Error("Envio expirado ou não encontrado nesta conta.");
    return row;
  };
  return {
    get,
    create(name, total) {
      const id = randomUUID();
      transaction(() => {
        const now = Date.now();
        const own = db
          .prepare(
            "SELECT count(*) n, coalesce(sum(total),0) bytes FROM media_uploads WHERE owner=? AND expires>? AND status!='done'",
          )
          .get(owner, now) as { n: number; bytes: number };
        const all = db
          .prepare(
            "SELECT count(*) n, coalesce(sum(total),0) bytes FROM media_uploads WHERE expires>? AND status!='done'",
          )
          .get(now) as { n: number; bytes: number };
        if (
          own.n >= 3 ||
          all.n >= 64 ||
          own.bytes + total > MAX_LESSON_BYTES * 2 ||
          all.bytes + total > MAX_LESSON_BYTES * 8
        )
          throw new Error(
            "Espaço temporário ocupado. Conclua ou descarte envios antes de continuar.",
          );
        db.prepare("INSERT INTO media_uploads(id,owner,name,total,expires) VALUES(?,?,?,?,?)").run(
          id,
          owner,
          name,
          total,
          now + 86400000,
        );
      });
      return get(id);
    },
    update(id, patch) {
      get(id);
      const keys = Object.keys(patch).filter((k) =>
        ["received", "status", "stage", "error", "result", "completed_parts", "duration"].includes(
          k,
        ),
      );
      if (!keys.length) return;
      db.prepare(
        `UPDATE media_uploads SET ${keys.map((k) => `${k}=?`).join(",")} WHERE id=? AND owner=?`,
      ).run(...keys.map((k) => patch[k as keyof typeof patch]!), id, owner);
    },
    claim(id, from, status) {
      get(id);
      return Boolean(
        db
          .prepare(
            `UPDATE media_uploads SET status=? WHERE id=? AND owner=? AND status IN (${from.map(() => "?").join(",")})`,
          )
          .run(status, id, owner, ...from).changes,
      );
    },
    expired() {
      db.prepare("DELETE FROM transcription_cache WHERE expires<=?").run(Date.now());
      db.prepare("DELETE FROM media_usage WHERE at<?").run(Date.now() - 32 * 86400000);
      return (
        db
          .prepare("SELECT id FROM media_uploads WHERE owner=? AND expires<=? LIMIT 50")
          .all(owner, Date.now()) as { id: string }[]
      ).map((r) => r.id);
    },
    remove(id) {
      db.prepare("DELETE FROM media_uploads WHERE id=? AND owner=?").run(id, owner);
    },
    cached(key) {
      return (
        (
          db
            .prepare(
              "SELECT transcript FROM transcription_cache WHERE owner=? AND fingerprint=? AND expires>?",
            )
            .get(owner, key, Date.now()) as { transcript: string } | undefined
        )?.transcript ?? null
      );
    },
    cache(key, transcript) {
      // Bound each user's cache to 256 entries (~3 days of two-hour lessons).
      db.prepare(
        "INSERT OR REPLACE INTO transcription_cache(owner,fingerprint,transcript,expires) VALUES(?,?,?,?)",
      ).run(owner, key, transcript, Date.now() + 7 * 86400000);
      db.prepare(
        "DELETE FROM transcription_cache WHERE owner=? AND fingerprint NOT IN (SELECT fingerprint FROM transcription_cache WHERE owner=? ORDER BY expires DESC LIMIT 256)",
      ).run(owner, owner);
    },
    reserveSeconds(seconds) {
      const daily = Number(process.env["TRANSCRIPTION_DAILY_MINUTES"] || 180) * 60;
      const monthly = Number(process.env["TRANSCRIPTION_MONTHLY_MINUTES"] || 1800) * 60;
      if (
        !Number.isSafeInteger(seconds) ||
        seconds < 1 ||
        !Number.isSafeInteger(daily) ||
        daily < 60 ||
        !Number.isSafeInteger(monthly) ||
        monthly < daily
      )
        throw new Error("Limites de transcrição inválidos no servidor.");
      transaction(() => {
        const now = new Date();
        const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
        const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
        const usage = db
          .prepare(
            "SELECT coalesce(sum(seconds),0) monthly, coalesce(sum(CASE WHEN at>=? THEN seconds ELSE 0 END),0) daily FROM media_usage WHERE owner=? AND at>=?",
          )
          .get(day, owner, month) as { monthly: number; daily: number };
        if (usage.daily + seconds > daily || usage.monthly + seconds > monthly)
          throw new Error(
            "Limite diário ou mensal de minutos de transcrição atingido. Os trechos concluídos permanecem em cache.",
          );
        db.prepare("INSERT INTO media_usage(owner,at,seconds) VALUES(?,?,?)").run(
          owner,
          Date.now(),
          seconds,
        );
      });
    },
  };
}

/** Internal maintenance only; these IDs are never returned to HTTP clients. */
export function expiredMediaJobs() {
  return localDatabase()
    .prepare("SELECT id,owner FROM media_uploads WHERE expires<=? LIMIT 100")
    .all(Date.now()) as { id: string; owner: string }[];
}
