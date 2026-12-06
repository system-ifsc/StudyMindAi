import { createHash, randomUUID } from "node:crypto";
import { backendMode } from "@/lib/auth-config";
import { createCreditsRepo } from "@/lib/repo/credits.server";
import { creditPeriod } from "@/lib/core/credits";
import { operationReservations } from "./usage-context.server";

export function usageConfigured() {
  return (
    backendMode() === "local" ||
    Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"])
  );
}
/** One credit per user operation, shared by all internal provider calls. */
export async function reserveUsage(userId: string, operationKey?: string) {
  const pending = operationReservations();
  const existing = pending?.get(userId);
  if (existing) return existing;
  const reserve = (async () => {
    const hex = operationKey
      ? createHash("sha256")
          .update(JSON.stringify([userId, creditPeriod(new Date()).month, operationKey]))
          .digest("hex")
      : null;
    const requestId = hex
      ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
      : randomUUID();
    return createCreditsRepo(userId).reserve(requestId);
  })();
  pending?.set(userId, reserve);
  return reserve;
}
