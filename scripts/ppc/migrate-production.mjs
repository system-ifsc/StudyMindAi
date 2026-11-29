import postgres from "postgres";
import { mkdir, writeFile, readFile, chmod } from "node:fs/promises";
import { createHash } from "node:crypto";

// Explicitly scoped: never install unrelated pending migrations or rewrite history.
const names = ["202611250001_academic.sql", "202611250002_academic_validation.sql"];
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 15, onnotice() {} });
const digest = (value) => createHash("sha256").update(value).digest("hex");
const directory = `backups/academic-${new Date().toISOString().replaceAll(":", "-")}`;
async function snapshot(tx) {
  const tables = await tx`select table_schema,table_name from information_schema.tables
    where table_type='BASE TABLE' and (table_schema='public' or (table_schema='auth' and table_name='users')) order by 1,2`;
  const result = [];
  for (const t of tables) {
    const rows = await tx`select * from ${tx(t.table_schema + "." + t.table_name)}`;
    const columns =
      await tx`select column_name from information_schema.columns where table_schema=${t.table_schema} and table_name=${t.table_name} order by ordinal_position`;
    result.push({ ...t, columns: columns.map((r) => r.column_name), rows });
  }
  return result;
}
async function verify(tx, before) {
  for (const table of before) {
    const rows =
      await tx`select ${tx(table.columns)} from ${tx(table.table_schema + "." + table.table_name)}`;
    const canonical = (items) => JSON.stringify(items.map((r) => JSON.stringify(r)).sort());
    if (digest(canonical(rows)) !== digest(canonical(table.rows)))
      throw new Error("Existing data changed: " + table.table_name);
  }
  const tables =
    await tx`select tablename,rowsecurity from pg_tables where schemaname='public' and tablename like 'academic_%'`;
  if (tables.length !== 3 || tables.some((t) => !t.rowsecurity)) throw new Error("RLS missing");
  const [privileges] = await tx`select
    has_function_privilege('authenticated','public.apply_academic_profile(uuid,jsonb,uuid,jsonb,jsonb)','execute') as browser_rpc,
    has_table_privilege('authenticated','public.academic_candidates','select') as private_read,
    has_table_privilege('anon','public.academic_documents','select') as anonymous_catalog`;
  if (Object.values(privileges).some(Boolean)) throw new Error("Unsafe academic privileges");
}
try {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);
  const before = await sql.begin("isolation level repeatable read read only", snapshot);
  const functions =
    await sql`select pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='import_full_user_data'`;
  const metadata =
    await sql`select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public'`;
  const backup = JSON.stringify({
    created_at: new Date().toISOString(),
    tables: before,
    functions,
    policies: metadata,
  });
  await writeFile(`${directory}/preimage.json`, backup, { mode: 0o600 });
  if (digest(await readFile(`${directory}/preimage.json`)) !== digest(backup))
    throw new Error("Backup verification failed");
  await writeFile(
    `${directory}/recovery.json`,
    JSON.stringify(
      {
        sha256: digest(backup),
        procedure: [
          "Any failure before COMMIT automatically rolls back the complete migration transaction.",
          "Stop academic requests before incident recovery; retain all tables, columns and student rows.",
          "Revoke service_role EXECUTE on apply_academic_profile to disable imports while investigating.",
          "The verified preimage contains original public rows, auth users, policies and replaced function definitions. Keep private.",
          "Restore only affected rows by primary key after comparing current changes; never truncate tables or overwrite newer student history.",
          "Use a reviewed forward migration for schema recovery; never delete migration history or drop student data.",
        ],
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  const sources = await Promise.all(
    names.map(async (name) => ({
      name,
      source: await readFile(`supabase/migrations/${name}`, "utf8"),
    })),
  );
  const apply = async (tx) => {
    await tx`select pg_advisory_xact_lock(571170001)`;
    for (const { name, source } of sources) {
      const checksum = digest(source);
      const [existing] =
        await tx`select checksum from studymind_internal.migrations where name=${name}`;
      if (existing) {
        if (existing.checksum !== checksum) throw new Error("Migration checksum mismatch");
      } else {
        await tx.unsafe(source);
        await tx`insert into studymind_internal.migrations(name,checksum) values(${name},${checksum})`;
      }
    }
    await verify(tx, before);
  };
  // Exercise PostgreSQL DDL and validations against the real schema, then roll back.
  try {
    await sql.begin(async (tx) => {
      await apply(tx);
      throw new Error("REHEARSAL_ROLLBACK");
    });
  } catch (error) {
    if (error.message !== "REHEARSAL_ROLLBACK") throw error;
  }
  if (process.argv.includes("--apply")) await sql.begin(apply);
  const report = {
    backupVerified: true,
    rehearsalRollback: true,
    applied: process.argv.includes("--apply"),
    migrations: names,
    existingTablesVerified: before.length,
    rls: true,
    privateTablesDeniedToBrowser: true,
  };
  await writeFile(`${directory}/result.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report));
} catch (error) {
  console.error(
    JSON.stringify({
      failed: true,
      code: error.code ?? "validation",
      reason: error.severity ? "Database rejected transaction; rolled back" : error.message,
    }),
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
