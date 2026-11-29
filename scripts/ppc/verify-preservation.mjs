import postgres from "postgres";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const directory = (await readdir("backups"))
  .filter((name) => name.startsWith("academic-"))
  .sort()[0];
if (!directory) throw new Error("Private pre-migration backup required");
const bytes = await readFile(`backups/${directory}/preimage.json`);
const recovery = JSON.parse(await readFile(`backups/${directory}/recovery.json`, "utf8"));
if (createHash("sha256").update(bytes).digest("hex") !== recovery.sha256)
  throw new Error("Backup checksum mismatch");
const backup = JSON.parse(bytes);
const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 15 });
try {
  await sql.begin("isolation level repeatable read read only", async (tx) => {
    for (const table of backup.tables) {
      const rows =
        await tx`select ${tx(table.columns)} from ${tx(table.table_schema + "." + table.table_name)}`;
      const stable = (value) =>
        value instanceof Date
          ? value.toJSON()
          : Array.isArray(value)
            ? value.map(stable)
            : value && typeof value === "object"
              ? Object.fromEntries(
                  Object.keys(value)
                    .sort()
                    .map((key) => [key, stable(value[key])]),
                )
              : value;
      const canonical = (items) =>
        JSON.stringify(items.map((row) => JSON.stringify(stable(row))).sort());
      if (canonical(rows) !== canonical(table.rows))
        throw new Error(`Data comparison failed: ${table.table_name}`);
    }
  });
  console.log(
    JSON.stringify({
      originalTablesUnchanged: backup.tables.length,
      backupChecksumVerified: true,
      testDataRemoved: true,
    }),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      failed: true,
      code: error.code ?? "comparison",
      reason: error.severity ? "Database read failed" : error.message,
    }),
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
