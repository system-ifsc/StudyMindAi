import { COMMERCIAL_CONFIG, type IndividualPlan } from "./commercial";

export const MAX_CREDIT_BALANCE = Number.MAX_SAFE_INTEGER - 1_000_000;

export interface CreditBalance {
  monthlyAllowance?: number;
  planRemaining?: number;
  bonusRemaining?: number;
  plan: IndividualPlan;
  allowance: number;
  used: number;
  remaining: number;
  renewsAt: string;
}
export function creditPeriod(now: Date) {
  if (!Number.isFinite(now.getTime())) throw new Error("INVALID_CREDIT_DATE");
  return {
    day: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    month: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    nextMonth: Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  };
}
export function effectivePlan(
  plan: string | null,
  expiresAt: string | null,
  now: Date,
): IndividualPlan {
  if (plan !== "premium" && plan !== "premium_plus") return "free";
  if (
    expiresAt &&
    (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= now.getTime())
  )
    return "free";
  return plan;
}
export function creditBalance(
  plan: IndividualPlan,
  used: number,
  now: Date,
  cap?: number,
  bonus = 0,
  bonusUsed = 0,
): CreditBalance {
  if (!Number.isSafeInteger(used) || used < 0) throw new Error("INVALID_CREDIT_USAGE");
  if (
    !Number.isSafeInteger(bonus) ||
    bonus < 0 ||
    !Number.isSafeInteger(bonusUsed) ||
    bonusUsed < 0 ||
    bonusUsed > used
  )
    throw new Error("INVALID_CREDIT_BONUS");
  const monthlyAllowance = Math.min(COMMERCIAL_CONFIG.individual[plan].aiCredits, cap ?? Infinity);
  const planRemaining = Math.max(0, monthlyAllowance - (used - bonusUsed));
  const allowance = Math.max(monthlyAllowance, used - bonusUsed) + bonusUsed + bonus;
  if (!Number.isSafeInteger(allowance)) throw new Error("INVALID_CREDIT_BONUS");
  return {
    plan,
    monthlyAllowance,
    planRemaining,
    bonusRemaining: bonus,
    allowance,
    used,
    remaining: planRemaining + bonus,
    renewsAt: new Date(creditPeriod(now).nextMonth).toISOString(),
  };
}
/** Each user-triggered AI operation costs one credit, regardless of provider tokens or chunks. */
export const AI_OPERATION_CREDITS = 1;
export function canSpendCredit(balance: CreditBalance, dailyUsed: number, dailyLimit: number) {
  return (
    balance.remaining >= AI_OPERATION_CREDITS &&
    (dailyUsed < dailyLimit || (balance.bonusRemaining ?? 0) >= AI_OPERATION_CREDITS)
  );
}
