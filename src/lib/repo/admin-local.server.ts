import type { TableName } from "@/lib/core/types";
import { randomUUID } from "node:crypto";
import { localDatabase, transaction } from "@/lib/local/database.server";
import { LocalError } from "@/lib/local/auth.server";
import { isAdminEmail, ONLINE_WINDOW_MS } from "@/lib/core/admin";
import { createLocalRepo } from "./local.server";
import type { AdminRepo, AdminAccount, AdminOverview, AdminAudit, AdminFeedback } from "./admin";

export function createLocalAdminRepo(): AdminRepo {
  const db = localDatabase();
  const select = `SELECT u.id,u.email,coalesce(json_extract(u.profile,'$.display_name'),u.name) name,u.email_confirmed confirmed,u.created_at,u.banned_until,p.last_seen FROM users u LEFT JOIN user_presence p ON p.user_id=u.id`;
  const map = (row: Record<string, unknown>): AdminAccount => ({
    id: String(row["id"]),
    email: String(row["email"]),
    name: String(row["name"]),
    confirmed: Boolean(row["confirmed"]),
    created_at: row["created_at"] as string | null,
    banned_until: row["banned_until"] as string | null,
    last_seen: row["last_seen"] as string | null,
    admin: isAdminEmail(String(row["email"]), process.env["ADMIN_EMAILS"] || ""),
  });
  return {
    async feedback(page) {
      return {
        rows: db
          .prepare(
            "SELECT id,user_id,name,email,category,message,created_at FROM app_feedback ORDER BY created_at DESC LIMIT 30 OFFSET ?",
          )
          .all((page - 1) * 30) as unknown as AdminFeedback[],
        total: (db.prepare("SELECT count(*) n FROM app_feedback").get() as { n: number }).n,
      };
    },
    async presence(id) {
      db.prepare(
        "INSERT INTO user_presence(user_id,last_seen) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET last_seen=excluded.last_seen",
      ).run(id, new Date().toISOString());
    },
    async accounts(search, filter, page) {
      const now = new Date().toISOString(),
        online = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
      const active = "(u.banned_until IS NULL OR u.banned_until<=?)";
      const filters = {
        all: "1=1",
        online: `p.last_seen>? AND ${active}`,
        banned: "u.banned_until>?",
        unconfirmed: "u.email_confirmed=0",
      };
      const extra = filter === "online" ? [online, now] : filter === "banned" ? [now] : [];
      const where = `WHERE (?='' OR instr(lower(u.email),lower(?))>0 OR instr(lower(coalesce(json_extract(u.profile,'$.display_name'),u.name)),lower(?))>0) AND ${filters[filter]}`;
      const args = [search, search, search, ...extra];
      const users = db
        .prepare(`${select} ${where} ORDER BY u.rowid DESC LIMIT 20 OFFSET ?`)
        .all(...args, (page - 1) * 20)
        .map(map);
      const total = (
        db
          .prepare(
            `SELECT count(*) n FROM users u LEFT JOIN user_presence p ON p.user_id=u.id ${where}`,
          )
          .get(...args) as { n: number }
      ).n;
      const overview = db
        .prepare(
          `SELECT count(*) total, coalesce(sum(p.last_seen>? AND ${active}),0) online, coalesce(sum(u.banned_until>?),0) banned, coalesce(sum(u.email_confirmed=0),0) unconfirmed FROM users u LEFT JOIN user_presence p ON p.user_id=u.id`,
        )
        .get(online, now, now) as unknown as AdminOverview;
      overview.sessions = (
        db.prepare("SELECT count(*) n FROM records WHERE table_name='study_sessions'").get() as {
          n: number;
        }
      ).n;
      overview.materials = (
        db.prepare("SELECT count(*) n FROM records WHERE table_name='materials'").get() as {
          n: number;
        }
      ).n;
      return { users, total, overview };
    },
    async account(id) {
      const row = db.prepare(`${select} WHERE u.id=?`).get(id);
      if (!row) throw new LocalError("Conta não encontrada.", 404);
      return map(row);
    },
    userRepo: createLocalRepo,
    async counts(id) {
      const rows = db
        .prepare("SELECT table_name,count(*) n FROM records WHERE owner=? GROUP BY table_name")
        .all(id) as { table_name: TableName; n: number }[];
      return Object.fromEntries(rows.map((row) => [row.table_name, row.n]));
    },
    async records(id, table, page) {
      const rows = db
        .prepare(
          "SELECT data FROM records WHERE owner=? AND table_name=? ORDER BY rowid LIMIT 25 OFFSET ?",
        )
        .all(id, table, (page - 1) * 25) as { data: string }[];
      return {
        rows: rows.map((row) => JSON.parse(row.data)),
        total: (
          db
            .prepare("SELECT count(*) n FROM records WHERE owner=? AND table_name=?")
            .get(id, table) as { n: number }
        ).n,
      };
    },
    async ban(id, until) {
      transaction(() => {
        db.prepare("UPDATE users SET banned_until=? WHERE id=?").run(until, id);
        db.prepare("DELETE FROM sessions WHERE owner=?").run(id);
        db.prepare("DELETE FROM user_presence WHERE user_id=?").run(id);
      });
    },
    async revoke(id) {
      transaction(() => {
        db.prepare("DELETE FROM sessions WHERE owner=?").run(id);
        db.prepare("DELETE FROM user_presence WHERE user_id=?").run(id);
      });
    },
    async remove(id) {
      await createLocalRepo(id).deleteAccount!("APAGAR");
    },
    async audit(entry) {
      db.prepare(
        "INSERT INTO admin_audit(id,actor,target,action,reason,created_at) VALUES(?,?,?,?,?,?)",
      ).run(
        randomUUID(),
        entry.actor,
        entry.target,
        entry.action,
        entry.reason,
        new Date().toISOString(),
      );
    },
    async audits(page) {
      return {
        rows: db
          .prepare(
            "SELECT id,actor,target,action,reason,created_at FROM admin_audit ORDER BY created_at DESC,rowid DESC LIMIT 30 OFFSET ?",
          )
          .all((page - 1) * 30) as unknown as AdminAudit[],
        total: (db.prepare("SELECT count(*) n FROM admin_audit").get() as { n: number }).n,
      };
    },
  };
}
