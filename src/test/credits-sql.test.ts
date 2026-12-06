import grantSchema from "../../supabase/migrations/202612050002_admin_credit_grants.sql?raw";
// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import usageSchema from "../../supabase/migrations/202611170003_ai_usage.sql?raw";
import creditSchema from "../../supabase/migrations/202612050001_plan_credits.sql?raw";

it("migra créditos cloud sem apagar o histórico e protege planos e saldo contra o cliente", async () => {
  const db = new PGlite();
  const id = "11111111-1111-4111-8111-111111111111";
  const request = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(
      `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);`,
    );
    await db.exec(usageSchema);
    await db.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
    await db.query(
      "INSERT INTO ai_usage_limits(user_id,daily_units,monthly_units) VALUES($1,15,15)",
      [id],
    );
    await db.query("SELECT reserve_ai_usage($1,$2,1)", [id, request]);
    await db.exec(creditSchema);
    await db.exec(grantSchema);
    const result = await db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE service_role");
      await tx.query("INSERT INTO account_plans(user_id,plan) VALUES($1,'premium')", [id]);
      await tx.query("SELECT reserve_ai_usage($1,$2,1)", [id, request]);
      return tx.query<{ used: string }>("SELECT ai_credit_usage($1) AS used", [id]);
    });
    expect(Number(result.rows[0]?.used)).toBe(1);
    const grantId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE service_role");
      await tx.query("SELECT grant_ai_credits($1,$2,5)", [id, grantId]);
      await tx.query("SELECT grant_ai_credits($1,$2,5)", [id, grantId]);
      for (let i = 0; i < 19; i++) {
        const requestId = crypto.randomUUID();
        await tx.query("SELECT reserve_ai_credit($1,$2,15,NULL)", [id, requestId]);
        await tx.query("SELECT reserve_ai_credit($1,$2,15,NULL)", [id, requestId]);
      }
    });
    expect(
      (
        await db.query<{ totals: { used: number; bonus: number; bonus_used: number } }>(
          "SELECT ai_credit_totals($1) AS totals",
          [id],
        )
      ).rows[0]?.totals,
    ).toEqual({ used: 20, bonus: 0, bonus_used: 5 });
    await expect(
      db.query("SELECT reserve_ai_credit($1,$2,15,NULL)", [id, crypto.randomUUID()]),
    ).rejects.toThrow("usage limit exceeded");
    for (const sql of [
      "SELECT * FROM account_credit_wallets",
      "SELECT grant_ai_credits('11111111-1111-4111-8111-111111111111',gen_random_uuid(),9999)",
      "SELECT reserve_ai_credit('11111111-1111-4111-8111-111111111111',gen_random_uuid(),999999,NULL)",
      "SELECT * FROM account_plans",
      "INSERT INTO account_plans(user_id,plan) VALUES('11111111-1111-4111-8111-111111111111','premium_plus')",
      "SELECT ai_credit_usage('11111111-1111-4111-8111-111111111111')",
      "UPDATE ai_usage_reservations SET status='cancelled'",
    ]) {
      await expect(
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE authenticated");
          await tx.exec(sql);
        }),
      ).rejects.toThrow(/permission denied/i);
    }
  } finally {
    await db.close();
  }
}, 30000);
