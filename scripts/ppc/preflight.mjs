import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 10 });
try {
  const result = await sql.begin("read only", async (tx) => ({
    migrationHistory:
      await tx`select to_regclass('studymind_internal.migrations')::text as table_name`,
    academicTables:
      await tx`select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('profiles','subjects','materials','academic_documents','academic_candidates','academic_leases')`,
    policies:
      await tx`select tablename,policyname,roles,cmd from pg_policies where schemaname='public' and tablename in ('profiles','academic_documents','academic_candidates','academic_leases')`,
    academicColumns:
      await tx`select table_name,column_name from information_schema.columns where table_schema='public' and column_name in ('academic','academic_key','source_sha256')`,
  }));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.log(
    JSON.stringify({
      error: "Pré-verificação somente de leitura falhou",
      code: error.code ?? "network",
    }),
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
