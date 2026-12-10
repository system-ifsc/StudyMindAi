import { fullBackupFixture } from "./fixtures/full-backup";
import { fullBackupAdditions } from "@/lib/core/full-backup";
// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
let db: PGlite;
let databaseDirectory: string;
beforeAll(async () => {
  databaseDirectory = mkdtempSync(join(tmpdir(), "studymind-pglite-"));
  db = new PGlite(databaseDirectory);
  // Minimal Supabase system schemas; migrations themselves run unmodified.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}', banned_until timestamptz, email_confirmed_at timestamptz, created_at timestamptz DEFAULT now());
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid, updated_at timestamptz DEFAULT now(), created_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    CREATE TABLE auth.refresh_tokens(user_id text);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1,'/') $$;
    GRANT USAGE ON SCHEMA storage TO authenticated,service_role;
    GRANT SELECT,INSERT,DELETE ON storage.objects TO authenticated;
  `);
  const directory = new URL("../../supabase/migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.query(
    `INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'a@example.com','{"name":"Conta A"}'),($2,'b@example.com','{"name":"Conta B"}')`,
    [a, b],
  );
}, 30000);
afterAll(async () => {
  await db?.close();
  if (databaseDirectory) rmSync(databaseDirectory, { recursive: true, force: true });
});

async function asUser<T>(id: string, fn: (tx: PGlite) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.exec(`SET LOCAL ROLE authenticated`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub',$1,true)`, [id]);
    return fn(tx as unknown as PGlite);
  });
}

describe("migrações PostgreSQL independentes", () => {
  it("cria o perfil automaticamente para novos usuários e isola a leitura", async () => {
    const result = await asUser(a, (tx) =>
      tx.query<{ id: string; display_name: string }>("SELECT id,display_name FROM public.profiles"),
    );
    expect(result.rows).toEqual([{ id: a, display_name: "Conta A" }]);
    await expect(
      asUser(a, (tx) =>
        tx.query("UPDATE profiles SET display_name='B' WHERE id=$1 RETURNING id", [b]),
      ),
    ).resolves.toMatchObject({ rows: [] });
  });
  it("rejeita vínculos entre contas mesmo quando o invasor conhece o ID", async () => {
    const id = crypto.randomUUID();
    await asUser(a, (tx) =>
      tx.query("INSERT INTO subjects(id,user_id,name) VALUES($1,$2,'Privada')", [id, a]),
    );
    expect(
      (await asUser(b, (tx) => tx.query("SELECT * FROM subjects WHERE id=$1", [id]))).rows,
    ).toEqual([]);
    await expect(
      asUser(b, (tx) =>
        tx.query(
          "INSERT INTO tasks(user_id,subject_id,title,due_date) VALUES($1,$2,'Ataque',current_date)",
          [b, id],
        ),
      ),
    ).rejects.toThrow(/foreign key/i);
    await expect(
      asUser(b, (tx) => tx.query("INSERT INTO subjects(user_id,name) VALUES($1,'Ataque')", [a])),
    ).rejects.toThrow(/row.level security/i);
  });
  it("permite arquivos só na pasta do proprietário", async () => {
    await asUser(a, (tx) =>
      tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES('study-materials',$1)", [
        `${a}/file`,
      ]),
    );
    expect((await asUser(b, (tx) => tx.query("SELECT * FROM storage.objects"))).rows).toHaveLength(
      0,
    );
    await expect(
      asUser(b, (tx) =>
        tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES('study-materials',$1)", [
          `${a}/other`,
        ]),
      ),
    ).rejects.toThrow(/row.level security/i);
  });
  it("importa backup aditivamente, remapeia IDs por tabela e desfaz falhas", async () => {
    const id = crypto.randomUUID();
    const payload = {
      app: "studymind",
      version: 1,
      exported_at: new Date().toISOString(),
      profile: {
        display_name: "Importado",
        course: "Curso",
        objective: "Meta",
        weekly_hours: 5,
        availability: [60, 60, 60, 60, 60, 0, 0],
      },
      subjects: [{ id, name: "Importada", color: "indigo" }],
      tasks: [
        {
          id,
          subject_id: id,
          title: "Tarefa",
          notes: "",
          due_date: "2026-11-20",
          duration_min: 30,
          priority: 2,
          done: false,
          completed_at: null,
        },
      ],
      sessions: [],
      flashcards: [],
      goals: [],
      materials: [],
      quiz_answers: [],
    };
    await asUser(a, (tx) =>
      tx.query("SELECT import_user_data($1::jsonb)", [JSON.stringify(payload)]),
    );
    await asUser(a, (tx) =>
      tx.query("SELECT import_user_data($1::jsonb)", [JSON.stringify(payload)]),
    );
    const rows = await asUser(a, (tx) =>
      tx.query<{ id: string; subject_id: string }>(
        "SELECT id,subject_id FROM tasks WHERE title='Tarefa'",
      ),
    );
    expect(rows.rows).toHaveLength(2);
    expect(
      rows.rows.every((row) => row.id !== row.subject_id && row.id !== id && row.subject_id !== id),
    ).toBe(true);
    const invalid = { ...payload, profile: { ...payload.profile, weekly_hours: 0 } };
    await expect(
      asUser(a, (tx) => tx.query("SELECT import_user_data($1::jsonb)", [JSON.stringify(invalid)])),
    ).rejects.toThrow();
    expect(
      (await asUser(a, (tx) => tx.query("SELECT id FROM tasks WHERE title='Tarefa'"))).rows,
    ).toHaveLength(2);
  });
  it("cotas são exclusivas do servidor e recusam o terceiro pedido acima do limite", async () => {
    await db.query(
      "INSERT INTO ai_usage_limits(user_id,daily_units,monthly_units) VALUES($1,2,5)",
      [a],
    );
    await expect(
      asUser(a, (tx) => tx.query("SELECT reserve_ai_usage($1,$2,1)", [a, crypto.randomUUID()])),
    ).rejects.toThrow(/permission denied/i);
    for (let i = 0; i < 2; i++)
      await db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE service_role");
        await tx.query("SELECT reserve_ai_usage($1,$2,1)", [a, crypto.randomUUID()]);
      });
    await expect(
      db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE service_role");
        await tx.query("SELECT reserve_ai_usage($1,$2,1)", [a, crypto.randomUUID()]);
      }),
    ).rejects.toThrow(/usage limit exceeded/i);
  });
});

it("restaura backup v2 por RPC com RLS, perfil e referências em transação", async () => {
  const backup = await fullBackupFixture();
  const records = fullBackupAdditions(backup, a, () => crypto.randomUUID());
  await asUser(a, (tx) =>
    tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES('study-materials',$1)", [
      records.material_files[0]!.object_path,
    ]),
  );
  const payload = { ...backup, records, files: [] };
  await asUser(a, (tx) =>
    tx.query("SELECT import_full_user_data($1::jsonb)", [JSON.stringify(payload)]),
  );
  const messages = await asUser(a, (tx) =>
    tx.query("SELECT * FROM study_messages WHERE id=$1", [records.study_messages[0]!.id]),
  );
  expect(messages.rows).toHaveLength(1);
  expect(
    (
      await asUser(b, (tx) =>
        tx.query("SELECT * FROM study_messages WHERE id=$1", [records.study_messages[0]!.id]),
      )
    ).rows,
  ).toHaveLength(0);
  const broken = fullBackupAdditions(backup, a, () => crypto.randomUUID());
  broken.tasks[0]!.subject_id = crypto.randomUUID();
  await expect(
    asUser(a, (tx) =>
      tx.query("SELECT import_full_user_data($1::jsonb)", [
        JSON.stringify({ ...backup, records: broken, files: [] }),
      ]),
    ),
  ).rejects.toThrow();
  expect(
    (
      await asUser(a, (tx) =>
        tx.query("SELECT * FROM subjects WHERE id=$1", [broken.subjects[0]!.id]),
      )
    ).rows,
  ).toHaveLength(0);
});

it("protege gravação do cache de PPC e isola o perfil acadêmico", async () => {
  await db.query("UPDATE profiles SET academic=$1 WHERE id=$2", [
    JSON.stringify({ identity: { course: "Privado" } }),
    a,
  ]);
  expect(
    (await asUser(b, (tx) => tx.query("SELECT academic FROM profiles WHERE id=$1", [a]))).rows,
  ).toEqual([]);
  await expect(
    asUser(a, (tx) =>
      tx.query(
        "INSERT INTO academic_documents(id,identity_key,source_url,checked_at,expires_at,official,curriculum) VALUES(gen_random_uuid(),'x','https://example.edu.br',now(),now(),true,'{}')",
      ),
    ),
  ).rejects.toThrow(/permission denied|row.level security/i);
});

it("bloqueia manipulação do perfil pelo frontend e mantém a importação PPC transacional", async () => {
  await expect(
    asUser(a, (tx) => tx.query("UPDATE profiles SET academic='{}'::jsonb WHERE id=$1", [a])),
  ).rejects.toThrow("selection endpoint");
  await expect(
    asUser(a, (tx) =>
      tx.query("SELECT apply_academic_profile($1,'{}',$2,'[]','[]')", [a, crypto.randomUUID()]),
    ),
  ).rejects.toThrow(/permission denied/i);
  const docId = crypto.randomUUID(),
    subjectId = crypto.randomUUID();
  const document = { id: docId, curriculum: { course: "Curso de teste" } };
  await db.query(
    "INSERT INTO academic_candidates(user_id,id,data,expires_at) VALUES($1,$2,$3,now()+interval '1 day')",
    [a, docId, JSON.stringify(document)],
  );
  const subject = {
    id: subjectId,
    name: "Matemática",
    color: "blue",
    academic_key: "unique-key",
    academic_phase: 1,
    academic_hours: 60,
  };
  const material = {
    id: crypto.randomUUID(),
    name: "PPC",
    kind: "invalid",
    content: "Conteúdo",
    subject_id: subjectId,
    academic_key: "unique-key",
  };
  const execute = (materials: unknown[]) =>
    db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE service_role");
      return tx.query("SELECT apply_academic_profile($1,$2,$3,$4,$5)", [
        a,
        JSON.stringify({ course: "Curso de teste", phase: 1 }),
        docId,
        JSON.stringify([subject]),
        JSON.stringify(materials),
      ]);
    });
  await expect(execute([material])).rejects.toThrow();
  expect((await db.query("SELECT id FROM subjects WHERE id=$1", [subjectId])).rows).toHaveLength(0);
  await execute([{ ...material, kind: "txt" }]);
  expect(
    (await asUser(a, (tx) => tx.query("SELECT id FROM subjects WHERE id=$1", [subjectId]))).rows,
  ).toHaveLength(1);
  expect(
    (await asUser(b, (tx) => tx.query("SELECT id FROM subjects WHERE id=$1", [subjectId]))).rows,
  ).toHaveLength(0);
});

it("persiste organização, transcrições e revisões com RLS e backup v2", async () => {
  const backup = await fullBackupFixture();
  const material = backup.records.materials[0]!;
  Object.assign(material, {
    folder: "Vídeos e aulas",
    favorite: true,
    source_type: "transcript",
    source_url: "https://example.edu.br/aula.mp4",
  });
  backup.records.flashcards[0]!.reviews = [
    { grade: 0, on: "2026-11-28" },
    { grade: 2, on: "2026-11-28" },
  ];
  const records = fullBackupAdditions(backup, a, () => crypto.randomUUID());
  for (const f of records.material_files)
    await asUser(a, (tx) =>
      tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES('study-materials',$1)", [
        f.object_path,
      ]),
    );
  await asUser(a, (tx) =>
    tx.query("SELECT import_full_user_data($1::jsonb)", [
      JSON.stringify({ ...backup, records, files: [] }),
    ]),
  );
  expect(
    (
      await asUser(a, (tx) =>
        tx.query("SELECT folder,favorite,source_type,source_url FROM materials WHERE id=$1", [
          records.materials[0]!.id,
        ]),
      )
    ).rows[0],
  ).toMatchObject({
    folder: material.folder,
    favorite: true,
    source_type: "transcript",
    source_url: material.source_url,
  });
  expect(
    (
      await asUser(a, (tx) =>
        tx.query<{ reviews: unknown }>("SELECT reviews FROM flashcards WHERE id=$1", [
          records.flashcards[0]!.id,
        ]),
      )
    ).rows[0]!.reviews,
  ).toEqual(backup.records.flashcards[0]!.reviews);
  expect(
    (
      await asUser(b, (tx) =>
        tx.query("UPDATE materials SET favorite=false WHERE id=$1 RETURNING id", [
          records.materials[0]!.id,
        ]),
      )
    ).rows,
  ).toEqual([]);
  expect(
    (
      await asUser(b, (tx) =>
        tx.query("SELECT reviews FROM flashcards WHERE id=$1", [records.flashcards[0]!.id]),
      )
    ).rows,
  ).toEqual([]);
  for (const value of ["{}", '[{"grade":4,"on":"2026-11-28"}]', '[{"grade":0,"on":"2026-02-30"}]'])
    await expect(
      asUser(a, (tx) =>
        tx.query("UPDATE flashcards SET reviews=$1::jsonb WHERE id=$2", [
          value,
          records.flashcards[0]!.id,
        ]),
      ),
    ).rejects.toThrow(/check constraint/i);
  await expect(
    asUser(a, (tx) =>
      tx.query("UPDATE materials SET source_url='http://127.0.0.1/' WHERE id=$1", [
        records.materials[0]!.id,
      ]),
    ),
  ).rejects.toThrow(/check constraint/i);
  const again = {
    ...backup,
    records: fullBackupAdditions(backup, a, () => crypto.randomUUID()),
    files: [],
  };
  again.records.flashcards[0]!.reviews = [{ grade: 9 as never, on: "2026-11-28" }];
  // Invalid restore must roll back rows inserted before the invalid card.
  await expect(
    asUser(a, (tx) => tx.query("SELECT import_full_user_data($1::jsonb)", [JSON.stringify(again)])),
  ).rejects.toThrow();
  expect(
    (
      await asUser(a, (tx) =>
        tx.query("SELECT id FROM subjects WHERE id=$1", [again.records.subjects[0]!.id]),
      )
    ).rows,
  ).toEqual([]);
});

it("migra todos os campos do contrato usados no backup e mantém metadados no legado", async () => {
  const backup = await fullBackupFixture();
  Object.assign(backup.records.materials[0]!, {
    folder: "Aulas",
    favorite: true,
    source_type: "transcript",
    source_url: "https://example.edu.br/aula.mp4",
  });
  Object.assign(backup.records.flashcards[0]!, { reviews: [{ grade: 2, on: "2026-11-28" }] });
  Object.assign(backup.records.subjects[0]!, { academic_phase: 2, academic_hours: 80 });
  for (const [table, records] of Object.entries(backup.records)) {
    const columns = await db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",
      [table],
    );
    const names = new Set(columns.rows.map((row) => row.column_name));
    for (const row of records)
      for (const field of Object.keys(row))
        expect(names.has(field), `${table}.${field}`).toBe(true);
  }
  const payload = {
    app: "studymind",
    version: 1,
    exported_at: backup.exported_at,
    profile: backup.profile,
    ...Object.fromEntries(
      ["subjects", "tasks", "flashcards", "goals", "materials", "quiz_answers"].map((table) => [
        table,
        backup.records[table as keyof typeof backup.records],
      ]),
    ),
    sessions: backup.records.study_sessions,
  };
  await asUser(b, (tx) =>
    tx.query("SELECT import_user_data($1::jsonb)", [JSON.stringify(payload)]),
  );
  expect(
    (
      await asUser(b, (tx) =>
        tx.query("SELECT folder,favorite,source_type FROM materials WHERE folder='Aulas'"),
      )
    ).rows,
  ).toEqual([{ folder: "Aulas", favorite: true, source_type: "transcript" }]);
  const result = await asUser(b, (tx) =>
    tx.query<{ reviews: unknown }>("SELECT reviews FROM flashcards WHERE reviews!='[]'::jsonb"),
  );
  expect(result.rows[0]!.reviews).toEqual([{ grade: 2, on: "2026-11-28" }]);
  expect(
    (await asUser(a, (tx) => tx.query("SELECT id FROM materials WHERE user_id=$1", [b]))).rows,
  ).toEqual([]);
});

it("reabre o PostgreSQL local com campos novos e políticas preservados", async () => {
  const id = crypto.randomUUID();
  await asUser(a, (tx) =>
    tx.query(
      "INSERT INTO materials(id,user_id,name,kind,content,folder,favorite,source_type) VALUES($1,$2,'Persistência','md','Texto','Aulas',true,'transcript')",
      [id, a],
    ),
  );
  await db.close();
  db = new PGlite(databaseDirectory);
  expect(
    (
      await asUser(a, (tx) =>
        tx.query("SELECT folder,favorite,source_type FROM materials WHERE id=$1", [id]),
      )
    ).rows,
  ).toEqual([{ folder: "Aulas", favorite: true, source_type: "transcript" }]);
  expect(
    (await asUser(b, (tx) => tx.query("SELECT id FROM materials WHERE id=$1", [id]))).rows,
  ).toEqual([]);
});

it("preserva organização de flashcards e impede leitura e alteração por outra conta", async () => {
  const id = "30000000-0000-4000-8000-000000000123";
  await asUser(a, (tx) =>
    tx.query(
      `INSERT INTO flashcards(id,user_id,front,back,collection,folder,favorite,position) VALUES($1,$2,'Frente','Verso','Biologia','Unidade 1',true,3)`,
      [id, a],
    ),
  );
  expect(
    (
      await asUser(a, (tx) =>
        tx.query("SELECT collection,folder,favorite,position FROM flashcards WHERE id=$1", [id]),
      )
    ).rows,
  ).toEqual([{ collection: "Biologia", folder: "Unidade 1", favorite: true, position: 3 }]);
  expect(
    (await asUser(b, (tx) => tx.query("SELECT id FROM flashcards WHERE id=$1", [id]))).rows,
  ).toEqual([]);
  await asUser(b, (tx) =>
    tx.query("UPDATE flashcards SET collection='Invadida' WHERE id=$1", [id]),
  );
  expect(
    (await asUser(a, (tx) => tx.query("SELECT collection FROM flashcards WHERE id=$1", [id]))).rows,
  ).toEqual([{ collection: "Biologia" }]);
  await expect(
    asUser(a, (tx) => tx.query("UPDATE flashcards SET position=-1 WHERE id=$1", [id])),
  ).rejects.toThrow();
});
