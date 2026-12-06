import grantSchema from "../../../supabase/migrations/sqlite/0011_admin_credit_grants.sql?raw";
import creditSchema from "../../../supabase/migrations/sqlite/0010_plan_credits.sql?raw";
import adminSchema from "../../../supabase/migrations/sqlite/0009_admin.sql?raw";
import flashcardSchema from "../../../supabase/migrations/sqlite/0008_flashcard_organization.sql?raw";
import authEmailSchema from "../../../supabase/migrations/sqlite/0007_auth_email.sql?raw";
import qualitySchema from "../../../supabase/migrations/sqlite/0006_quality.sql?raw";
import workspaceSchema from "../../../supabase/migrations/sqlite/0005_study_workspace.sql?raw";
import academicValidationSchema from "../../../supabase/migrations/sqlite/0004_academic_validation.sql?raw";
import academicSchema from "../../../supabase/migrations/sqlite/0003_academic.sql?raw";
import feedbackSchema from "../../../supabase/migrations/sqlite/0002_feedback.sql?raw";
import initialSchema from "../../../supabase/migrations/sqlite/0001_initial.sql?raw";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { resolve, join } from "node:path";

let database: DatabaseSync | undefined;
let location: string | undefined;
export function localDatabase() {
  const directory = resolve(process.env["LOCAL_DATA_DIR"] || "data");
  const path = join(directory, "studymind.sqlite");
  if (database && location === path) return database;
  database?.close();
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number })
    .user_version;
  if (version > 11) {
    db.close();
    throw new Error("O banco local foi criado por uma versão mais nova do aplicativo.");
  }
  if (version === 0) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(initialSchema);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      db.close();
      throw error;
    }
  }

  if (version < 2) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(feedbackSchema);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      db.close();
      throw error;
    }
  }

  if (version < 3) db.exec(academicSchema);

  if (version < 4) db.exec(academicValidationSchema);
  if (version < 5) db.exec(workspaceSchema);
  if (version < 6) db.exec(qualitySchema);

  if (version < 7) db.exec(authEmailSchema);

  if (version < 8) db.exec(flashcardSchema);

  if (version < 9) db.exec(adminSchema);

  if (version < 10) db.exec(creditSchema);

  if (version < 11) db.exec(grantSchema);

  database = db;
  location = path;
  return db;
}
export function transaction<T>(fn: () => T): T {
  const db = localDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function closeLocalDatabase() {
  database?.close();
  database = undefined;
  location = undefined;
}
