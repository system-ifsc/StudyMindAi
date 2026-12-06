import { createClient } from "@supabase/supabase-js";
import { backendMode } from "@/lib/auth-config";
import {
  MAX_CREDIT_BALANCE,
  creditBalance,
  creditPeriod,
  effectivePlan,
  canSpendCredit,
} from "@/lib/core/credits";
import { localDatabase, transaction } from "@/lib/local/database.server";
import type { Repo } from "./types";

type Credits = NonNullable<Repo["credits"]>;
function configuredCap(key: string) {
  const raw = process.env[key];
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error("USAGE_UNCONFIGURED");
  return n;
}
/** Privileged plan/usage access stays behind the Repo contract and on the server. */
export function createCreditsRepo(owner: string): Credits {
  const monthlyCap = configuredCap("AI_MONTHLY_REQUEST_LIMIT");
  const dailyCap = configuredCap("AI_DAILY_REQUEST_LIMIT");
  if (backendMode() === "local") {
    const db = localDatabase();
    const balance = (now = new Date()) => {
      const row = db
        .prepare("SELECT plan,expires_at FROM account_plans WHERE owner=?")
        .get(owner) as { plan: string; expires_at: string | null } | undefined;
      const period = creditPeriod(now);
      const counts = db
        .prepare(
          "SELECT count(*) AS used, coalesce(sum(bonus_units),0) AS bonus_used, coalesce(sum(CASE WHEN at>=? THEN 1 ELSE 0 END),0) AS daily FROM ai_usage WHERE owner=? AND at>=? AND at<?",
        )
        .get(period.day, owner, period.month, period.nextMonth) as {
        used: number;
        daily: number;
        bonus_used: number;
      };
      return {
        balance: creditBalance(
          effectivePlan(row?.plan ?? null, row?.expires_at ?? null, now),
          counts.used,
          now,
          monthlyCap,
          Number(
            db.prepare("SELECT balance FROM account_credit_wallets WHERE owner=?").get(owner)?.[
              "balance"
            ] ?? 0,
          ),
          counts.bonus_used,
        ),
        daily: counts.daily,
      };
    };
    return {
      async balance() {
        return balance().balance;
      },
      async grant(amount, requestId) {
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_CREDIT_BALANCE)
          throw new Error("Quantidade de créditos inválida.");
        transaction(() => {
          const previous = db
            .prepare("SELECT owner,amount FROM credit_grants WHERE id=?")
            .get(requestId);
          if (previous) {
            if (previous["owner"] !== owner || previous["amount"] !== amount)
              throw new Error("Identificador de concessão já utilizado.");
            return;
          }
          const available = Number(
            db.prepare("SELECT balance FROM account_credit_wallets WHERE owner=?").get(owner)?.[
              "balance"
            ] ?? 0,
          );
          if (available > MAX_CREDIT_BALANCE - amount)
            throw new Error("O saldo excede a capacidade numérica suportada.");
          db.prepare(
            "INSERT INTO account_credit_wallets(owner,balance) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET balance=balance+excluded.balance",
          ).run(owner, amount);
          db.prepare("INSERT INTO credit_grants(id,owner,amount,created_at) VALUES(?,?,?,?)").run(
            requestId,
            owner,
            amount,
            new Date().toISOString(),
          );
        });
      },
      async reserve(requestId) {
        transaction(() => {
          // A monthly operation key covers internal chunks and retries without a second charge.
          if (
            db
              .prepare("SELECT 1 FROM ai_usage WHERE owner=? AND request_id=?")
              .get(owner, requestId)
          )
            return;
          const now = new Date();
          const state = balance(now);
          if (!canSpendCredit(state.balance, state.daily, dailyCap ?? Infinity))
            throw new Error("USAGE_LIMIT");
          const bonus =
            state.balance.planRemaining === 0 || state.daily >= (dailyCap ?? Infinity) ? 1 : 0;
          if (bonus)
            db.prepare(
              "UPDATE account_credit_wallets SET balance=balance-1 WHERE owner=? AND balance>0",
            ).run(owner);
          db.prepare("INSERT INTO ai_usage(owner,at,request_id,bonus_units) VALUES(?,?,?,?)").run(
            owner,
            now.getTime(),
            requestId,
            bonus,
          );
        });
        return async () => {};
      },
      async setPlan(plan, expiresAt) {
        db.prepare(
          "INSERT INTO account_plans(owner,plan,expires_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET plan=excluded.plan,expires_at=excluded.expires_at,updated_at=excluded.updated_at",
        ).run(owner, plan, expiresAt, new Date().toISOString());
      },
    };
  }
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) throw new Error("USAGE_UNCONFIGURED");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const state = async (now: Date) => {
    const result = await client
      .from("account_plans")
      .select("plan,expires_at")
      .eq("user_id", owner)
      .maybeSingle();
    if (result.error) throw new Error("USAGE_UNAVAILABLE");
    const row = result.data as { plan: string; expires_at: string | null } | null;
    const plan = effectivePlan(row?.plan ?? null, row?.expires_at ?? null, now);
    return creditBalance(plan, 0, now, monthlyCap);
  };
  return {
    async balance() {
      const now = new Date();
      const balance = await state(now);
      // Aggregate through RPC to avoid PostgREST's row cap for larger plans.
      const totals = await client.rpc("ai_credit_totals", { p_user_id: owner });
      if (totals.error || !totals.data) throw new Error("USAGE_UNAVAILABLE");
      const values = totals.data as { used: number; bonus_used: number; bonus: number };
      return creditBalance(
        balance.plan,
        values.used,
        now,
        monthlyCap,
        values.bonus,
        values.bonus_used,
      );
    },
    async grant(amount, requestId) {
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > MAX_CREDIT_BALANCE)
        throw new Error("Quantidade de créditos inválida.");
      const result = await client.rpc("grant_ai_credits", {
        p_user_id: owner,
        p_request_id: requestId,
        p_amount: amount,
      });
      if (result.error)
        throw new Error("Não foi possível conceder os créditos. Verifique o saldo e as migrações.");
    },
    async reserve(requestId) {
      const balance = await state(new Date());
      const reserved = await client.rpc("reserve_ai_credit", {
        p_user_id: owner,
        p_request_id: requestId,
        p_monthly_limit: balance.monthlyAllowance,
        p_daily_limit: dailyCap ?? null,
      });
      if (reserved.error)
        throw new Error(
          reserved.error.message.includes("usage limit exceeded")
            ? "USAGE_LIMIT"
            : "USAGE_UNAVAILABLE",
        );
      return async () => {
        const finalized = await client.rpc("finalize_ai_usage", {
          p_user_id: owner,
          p_request_id: requestId,
          p_commit: true,
        });
        if (finalized.error) throw new Error("USAGE_UNAVAILABLE");
      };
    },
    async setPlan(plan, expiresAt) {
      const result = await client.from("account_plans").upsert({
        user_id: owner,
        plan,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      });
      if (result.error) throw new Error("USAGE_UNAVAILABLE");
    },
  };
}
