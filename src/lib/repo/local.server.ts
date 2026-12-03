import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { prepare } from "@/lib/local/statements.server";
import type { RecordFilter } from "./types";
import { academicRows } from "@/lib/core/academic-import";
import { verifyFullBackup, fullBackupAdditions, base64ToBytes } from "@/lib/core/full-backup";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireCourse } from "@/lib/core/courses";
import { localDatabase, transaction } from "@/lib/local/database.server";
import { LocalError } from "@/lib/local/auth.server";
import { rowSchemas, profileSchema, rowReferences } from "@/lib/core/local-validation";
import { backupSchema } from "@/lib/core/backup";
import { backupAdditions } from "@/lib/core/backup-additions";
import { TABLES, type TableName, type Tables, type Profile } from "@/lib/core/types";
import type { Repo, NewRow } from "./types";

type Row = Record<string, unknown>;
export function createLocalRepo(owner: string): Repo {
  const db = localDatabase();
  const read = (table: TableName, id: string): Row | null => {
    const found = prepare(
      db,
      "SELECT data FROM records WHERE owner=? AND table_name=? AND id=?",
    ).get(owner, table, id) as { data: string } | undefined;
    return found ? JSON.parse(found.data) : null;
  };
  const list = (table: TableName): Row[] =>
    (
      prepare(db, "SELECT data FROM records WHERE owner=? AND table_name=? ORDER BY rowid").all(
        owner,
        table,
      ) as { data: string }[]
    ).map((r) => JSON.parse(r.data));
  const write = (table: TableName, row: Row, insert = false) => {
    const data = rowSchemas[table].parse(row) as Row;
    for (const [field, target] of Object.entries(rowReferences[table] ?? {})) {
      const id = data[field];
      if (id != null && !read(target, id as string))
        throw new LocalError("Registro relacionado inexistente ou sem permissão.", 404);
    }
    if (table === "question_attempt_answers") {
      if (
        read("question_attempts", data["attempt_id"] as string)?.["set_id"] !== data["set_id"] ||
        read("generated_questions", data["question_id"] as string)?.["set_id"] !== data["set_id"]
      )
        throw new LocalError("A questão e a tentativa devem pertencer ao mesmo simulado.");
    }
    if (table === "material_files" && !(data["object_path"] as string).startsWith(owner + "/"))
      throw new LocalError("Caminho de arquivo inválido.");
    if (insert)
      prepare(db, "INSERT INTO records(owner,table_name,id,data) VALUES(?,?,?,?)").run(
        owner,
        table,
        data["id"] as string,
        JSON.stringify(data),
      );
    else
      prepare(db, "UPDATE records SET data=? WHERE owner=? AND table_name=? AND id=?").run(
        JSON.stringify(data),
        owner,
        table,
        data["id"] as string,
      );
  };
  const profile = (): Profile => {
    const user = prepare(db, "SELECT profile FROM users WHERE id=?").get(owner) as
      { profile: string } | undefined;
    if (!user) throw new LocalError("Entre novamente na sua conta.", 401);
    return JSON.parse(user.profile);
  };
  const partPath = (job: string, offset: number) => {
    if (!/^[a-f0-9-]{36}$/.test(job) || !Number.isSafeInteger(offset) || offset < 0)
      throw new Error("Parte inválida.");
    return join(
      resolve(process.env["LOCAL_DATA_DIR"] || "data"),
      "video-parts",
      owner,
      job,
      String(offset),
    );
  };
  return {
    mode: "real",
    async deleteAccount(confirmation) {
      if (confirmation !== "APAGAR") throw new LocalError("Digite APAGAR para confirmar.");
      profile();
      if (
        db
          .prepare(
            "SELECT id FROM media_uploads WHERE owner=? AND status IN ('processing','writing') LIMIT 1",
          )
          .get(owner)
      ) {
        throw new LocalError(
          "Conclua ou cancele o processamento de vídeos antes de apagar a conta.",
          409,
        );
      }
      // Paths are constructed from server-owned UUIDs, never from request input.
      const ownerId = z.string().uuid().parse(owner);
      const jobs = db.prepare("SELECT id FROM media_uploads WHERE owner=?").all(owner) as {
        id: string;
      }[];
      const mediaRoot = resolve(
        process.env["LOCAL_MEDIA_DIR"] || join(process.env["LOCAL_DATA_DIR"] || "data", "media"),
      );
      for (const job of jobs) {
        await rm(join(mediaRoot, z.string().uuid().parse(job.id)), {
          recursive: true,
          force: true,
        });
      }
      await rm(join(resolve(process.env["LOCAL_DATA_DIR"] || "data"), "video-parts", ownerId), {
        recursive: true,
        force: true,
      });
      transaction(() => {
        const account = db.prepare("SELECT email FROM users WHERE id=?").get(owner) as
          { email: string } | undefined;
        const tokens = db
          .prepare("SELECT token_hash FROM auth_email_tokens WHERE owner=?")
          .all(owner) as { token_hash: string }[];
        const hash = (value: string) => createHash("sha256").update(value).digest("hex");
        // Auth throttling has no foreign key; clear only this account's identifiers.
        const identities = [
          ...(account ? [account.email] : []),
          ...tokens.map((token) => `token:${token.token_hash}`),
        ];
        for (const identity of identities)
          db.prepare("DELETE FROM attempts WHERE key=?").run(`account:${hash(identity)}`);
        for (const table of [
          "ai_usage",
          "academic_candidates",
          "media_uploads",
          "transcription_cache",
          "media_usage",
        ]) {
          db.prepare(`DELETE FROM ${table} WHERE owner=?`).run(owner);
        }
        // Foreign keys cascade to sessions, email tokens, records, files and feedback.
        db.prepare("DELETE FROM users WHERE id=?").run(owner);
      });
    },
    videoParts: {
      async put(job, offset, bytes) {
        const path = partPath(job, offset);
        await mkdir(resolve(path, ".."), { recursive: true, mode: 0o700 });
        await writeFile(path, bytes, { mode: 0o600 });
      },
      async get(job, offset) {
        return new Uint8Array(await readFile(partPath(job, offset)));
      },
      async remove(job, offsets) {
        await Promise.all(offsets.map((offset) => rm(partPath(job, offset), { force: true })));
      },
    },
    async getProfile() {
      return profile();
    },
    async commitAcademicProfile(academic) {
      const rows = academicRows(owner, academic);
      transaction(() => {
        for (const row of rows.subjects)
          write("subjects", row as unknown as Row, !read("subjects", row.id));
        for (const row of rows.materials)
          write("materials", row as unknown as Row, !read("materials", row.id));
        const value = profileSchema.parse({ ...profile(), academic });
        prepare(db, "UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(value), owner);
      });
    },
    async updateProfile(patch) {
      if ("academic" in patch)
        throw new LocalError("Use a seleção de PPC validada no servidor.", 403);
      if (patch.course !== undefined) patch = { ...patch, course: requireCourse(patch.course) };
      const value = profileSchema.parse({ ...profile(), ...patch, id: owner });
      prepare(db, "UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(value), owner);
    },
    async list<T extends TableName>(table: T, filter?: RecordFilter) {
      if (!filter) return list(table) as unknown as Tables[T][];
      if (
        ![
          "conversation_id",
          "message_id",
          "set_id",
          "attempt_id",
          "subject_id",
          "task_id",
          "material_id",
        ].includes(filter.field)
      )
        throw new LocalError("Filtro inválido.");
      const rows: Row[] = [];
      for (let i = 0; i < filter.values.length; i += 100) {
        const values = filter.values.slice(i, i + 100);
        const found = prepare(
          db,
          `SELECT data FROM records WHERE owner=? AND table_name=? AND json_extract(data,'$.${filter.field}') IN (${values.map(() => "?").join(",")}) ORDER BY rowid`,
        ).all(owner, table, ...values) as { data: string }[];
        rows.push(...found.map((row) => JSON.parse(row.data)));
      }
      return rows as unknown as Tables[T][];
    },
    async get<T extends TableName>(table: T, id: string) {
      return read(table, id) as unknown as Tables[T] | null;
    },
    async insert<T extends TableName>(table: T, row: NewRow<T>) {
      write(
        table,
        { ...row, id: row.id ?? randomUUID(), created_at: new Date().toISOString() },
        true,
      );
    },
    async update(table, id, patch) {
      const row = read(table, id);
      if (!row) throw new LocalError("Registro não encontrado.", 404);
      write(table, {
        ...row,
        ...patch,
        id,
        ...(table === "materials" ? { updated_at: new Date().toISOString() } : {}),
      });
    },
    async remove(table, id) {
      transaction(() => {
        if (!read(table, id)) throw new LocalError("Registro não encontrado.", 404);
        if (table === "materials")
          for (const file of list("material_files").filter((r) => r["material_id"] === id)) {
            prepare(db, "DELETE FROM files WHERE owner=? AND id=?").run(
              owner,
              file["id"] as string,
            );
            prepare(
              db,
              "DELETE FROM records WHERE owner=? AND table_name='material_files' AND id=?",
            ).run(owner, file["id"] as string);
          }
        for (const source of TABLES)
          for (const [field, target] of Object.entries(rowReferences[source] ?? {}))
            if (target === table)
              for (const row of (
                prepare(
                  db,
                  `SELECT data FROM records WHERE owner=? AND table_name=? AND json_extract(data,'$.${field}')=?`,
                ).all(owner, source, id) as { data: string }[]
              ).map((r) => JSON.parse(r.data) as Row)) {
                if (!["subject_id", "task_id", "material_id"].includes(field))
                  throw new LocalError(
                    "Este registro possui dependências e não pode ser excluído.",
                  );
                write(source, { ...row, [field]: null });
              }
        prepare(db, "DELETE FROM records WHERE owner=? AND table_name=? AND id=?").run(
          owner,
          table,
          id,
        );
        if (table === "material_files")
          prepare(db, "DELETE FROM files WHERE owner=? AND id=?").run(owner, id);
      });
    },
    async recordSession(row) {
      transaction(() => {
        const existing = prepare(
          db,
          "SELECT id FROM records WHERE owner=? AND table_name='study_sessions' AND json_extract(data,'$.client_id')=?",
        ).get(owner, row.client_id);
        if (!existing) write("study_sessions", { ...row, id: row.id ?? randomUUID() }, true);
      });
    },
    async uploadMaterialFile(materialId, file) {
      if (file.size > 10000000) throw new LocalError("Arquivo grande demais (máx. 10 MB).", 413);
      const bytes = Buffer.from(await file.arrayBuffer());
      transaction(() => {
        const id = randomUUID();
        write(
          "material_files",
          {
            id,
            material_id: materialId,
            bucket_id: "study-materials",
            object_path: `${owner}/${id}`,
            original_name: file.name.slice(0, 255),
            mime_type: file.type || "application/octet-stream",
            size_bytes: file.size,
            sha256: null,
            extraction_status: "ready",
            extraction_error: null,
            created_at: new Date().toISOString(),
          },
          true,
        );
        prepare(db, "INSERT INTO files(owner,id,bytes) VALUES(?,?,?)").run(owner, id, bytes);
      });
    },
    async downloadMaterialFile(id) {
      const row = read("material_files", id);
      const file = prepare(db, "SELECT bytes FROM files WHERE owner=? AND id=?").get(owner, id) as
        { bytes: Uint8Array } | undefined;
      if (!row || !file) throw new LocalError("Arquivo não encontrado.", 404);
      return new Blob([new Uint8Array(file.bytes)], { type: row["mime_type"] as string });
    },
    async importAll(raw) {
      if (raw.version === 2) {
        const backup = await verifyFullBackup(raw);
        delete backup.profile.academic;
        transaction(() => {
          const additions = fullBackupAdditions(backup, owner, randomUUID);
          for (const table of TABLES)
            for (const row of additions[table]) write(table, row as unknown as Row, true);
          for (let index = 0; index < backup.records.material_files.length; index++) {
            const original = backup.records.material_files[index]!;
            const restored = additions.material_files[index]!;
            const file = backup.files.find((f) => f.id === original.id)!;
            prepare(db, "INSERT INTO files(owner,id,bytes) VALUES(?,?,?)").run(
              owner,
              restored.id,
              Buffer.from(base64ToBytes(file.base64)),
            );
          }
          const p = profileSchema.parse({
            ...profile(),
            ...backup.profile,
            id: owner,
            onboarded: true,
          });
          prepare(db, "UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(p), owner);
        });
        return;
      }
      const backup = backupSchema.parse(raw);
      delete backup.profile.academic;
      transaction(() => {
        const additions = backupAdditions(backup, randomUUID);
        for (const table of TABLES)
          for (const row of additions[table] ?? []) write(table, row as unknown as Row, true);
        const p = profileSchema.parse({
          ...profile(),
          ...backup.profile,
          id: owner,
          onboarded: true,
        });
        prepare(db, "UPDATE users SET profile=? WHERE id=?").run(JSON.stringify(p), owner);
      });
    },
  };
}
