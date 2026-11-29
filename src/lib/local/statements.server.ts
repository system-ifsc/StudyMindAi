import type { DatabaseSync, StatementSync } from "node:sqlite";
const statements = new WeakMap<DatabaseSync, Map<string, StatementSync>>();
/** Statements are reused, never results. Bound parameters preserve owner isolation. */
export function prepare(db: DatabaseSync, sql: string) {
  let cache = statements.get(db);
  if (!cache) {
    cache = new Map();
    statements.set(db, cache);
  }
  let statement = cache.get(sql);
  if (!statement) {
    statement = db.prepare(sql);
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(sql, statement);
  }
  return statement;
}
