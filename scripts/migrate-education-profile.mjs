import postgres from "postgres";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
// Only the existing additive education migration is eligible; preserve applied history.
const name = "202611280003_education_profile.sql";
const source = await readFile(`supabase/migrations/${name}`, "utf8");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (rows) => JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
const base = new URL(process.env.SUPABASE_URL);
const database = new URL(process.env.DATABASE_URL);
const project = base.hostname.split(".")[0];
if (!(
  database.hostname === `db.${project}.supabase.co` ||
  decodeURIComponent(database.username) === `postgres.${project}`
))
  throw new Error("A conexão PostgreSQL não corresponde ao projeto Supabase configurado.");
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 15, onnotice() {} });
const directory = `backups/education-profile-${new Date().toISOString().replaceAll(":", "-")}`;
async function snapshot(tx) {
  const tables = await tx`select table_schema,table_name from information_schema.tables
    where table_type='BASE TABLE' and (table_schema='public' or (table_schema='auth' and table_name='users')) order by 1,2`;
  const result = [];
  for (const table of tables) {
    const columns =
      await tx`select column_name from information_schema.columns where table_schema=${table.table_schema} and table_name=${table.table_name} order by ordinal_position`;
    const rows = await tx`select * from ${tx(table.table_schema + "." + table.table_name)}`;
    result.push({ ...table, columns: columns.map((row) => row.column_name), rows });
  }
  const policies =
    await tx`select * from pg_policies where schemaname='public' order by tablename,policyname`;
  const rls =
    await tx`select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename`;
  return { tables: result, policies, rls };
}
async function verify(tx, before) {
  for (const table of before.tables) {
    const rows =
      await tx`select ${tx(table.columns)} from ${tx(table.table_schema + "." + table.table_name)}`;
    if (digest(canonical(rows)) !== digest(canonical(table.rows)))
      throw new Error("Os dados existentes mudaram durante a verificação; operação revertida.");
  }
  const policies =
    await tx`select * from pg_policies where schemaname='public' order by tablename,policyname`;
  const rls =
    await tx`select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename`;
  if (
    canonical(policies) !== canonical(before.policies) ||
    canonical(rls) !== canonical(before.rls)
  )
    throw new Error("As políticas existentes mudaram; operação revertida.");
}
try {
  const [history] = await sql`select to_regclass('studymind_internal.migrations') as name`;
  if (!history.name)
    throw new Error("Histórico de migrações ausente; nenhuma alteração permitida.");
  const before = await sql.begin("isolation level repeatable read read only", snapshot);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const backup = JSON.stringify({ createdAt: new Date().toISOString(), ...before });
  await writeFile(`${directory}/preimage.json`, backup, { mode: 0o600 });
  if (digest(await readFile(`${directory}/preimage.json`)) !== digest(backup))
    throw new Error("Falha na verificação do backup.");
  const checksum = digest(source);
  const apply = async (tx) => {
    await tx`select pg_advisory_xact_lock(571170001)`;
    await tx`set local lock_timeout = '5s'`;
    await tx`set local statement_timeout = '30s'`;
    const [existing] =
      await tx`select checksum from studymind_internal.migrations where name=${name}`;
    if (existing && existing.checksum !== checksum)
      throw new Error("Checksum divergente; histórico preservado.");
    if (!existing) {
      // The outer transaction owns COMMIT/ROLLBACK. Do not let source wrappers commit a rehearsal.
      const ddl = source.replace(/^BEGIN;\s*/m, "").replace(/\s*COMMIT;\s*$/m, "");
      await tx.unsafe(ddl);
      await tx`insert into studymind_internal.migrations(name,checksum) values(${name},${checksum})`;
    }
    const [column] = await tx`select data_type from information_schema.columns
      where table_schema='public' and table_name='profiles' and column_name='education'`;
    if (column?.data_type !== "jsonb")
      throw new Error("A coluna education não está disponível como jsonb.");
    await tx`notify pgrst, 'reload schema'`;
    await verify(tx, before);
  };
  const rollback = new Error("REHEARSAL_ROLLBACK");
  try {
    await sql.begin(async (tx) => {
      await apply(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  await sql.begin("read only", (tx) => verify(tx, before));
  const applied = process.argv.includes("--apply");
  if (applied) await sql.begin(apply);
  const report = {
    migration: name,
    backupVerified: true,
    rehearsalRolledBack: true,
    existingTablesPreserved: before.tables.length,
    policiesPreserved: true,
    applied,
  };
  await writeFile(`${directory}/result.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  await writeFile(
    `${directory}/recovery.json`,
    JSON.stringify({
      sha256: digest(backup),
      procedure:
        "Falhas anteriores ao COMMIT revertem automaticamente. Preserve linhas e histórico. Em incidente posterior, compare a preimagem privada e use migração corretiva revisada; nunca redefina o banco nem sobrescreva estudos novos.",
    }),
    { mode: 0o600 },
  );
  console.log(JSON.stringify(report));
} catch (error) {
  console.error(
    JSON.stringify({
      failed: true,
      code: error.code || "validation",
      reason: error.severity
        ? "Banco recusou a transação; nenhuma alteração foi confirmada."
        : error.message,
    }),
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
