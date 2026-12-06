import { MAX_CREDIT_BALANCE } from "./credits";
import { z } from "zod";
import { TABLES, type TableName } from "./types";

export const ONLINE_WINDOW_MS = 90_000;
export function adminEmails(value = ""): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
export function isAdminEmail(email: string | undefined, configured: string): boolean {
  return Boolean(email && adminEmails(configured).includes(email.trim().toLowerCase()));
}
export function adminOnlyAccount(
  email: string | undefined,
  admins: string,
  restricted: string,
): boolean {
  return isAdminEmail(email, admins) && isAdminEmail(email, restricted);
}
export function accountOnline(lastSeen: string | null, now = Date.now()): boolean {
  const seen = lastSeen ? Date.parse(lastSeen) : NaN;
  return Number.isFinite(seen) && seen <= now && now - seen < ONLINE_WINDOW_MS;
}
export function accountBanned(until: string | null, now = Date.now()): boolean {
  return Boolean(until && Date.parse(until) > now);
}
export function adminTargetError(
  actor: string,
  target: { id: string; admin: boolean },
): string | null {
  if (actor === target.id) return "Esta ação não pode ser feita na sua própria conta.";
  if (target.admin)
    return "Contas administradoras são protegidas. Altere a autorização na configuração do servidor.";
  return null;
}
export const adminRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("presence") }),
  z.object({
    action: z.literal("accounts"),
    search: z.string().trim().max(160).default(""),
    filter: z.enum(["all", "online", "banned", "unconfirmed"]).default("all"),
    page: z.number().int().min(1).max(100000).default(1),
  }),
  z.object({ action: z.literal("detail"), id: z.uuid() }),
  z.object({ action: z.literal("plan_status"), id: z.uuid() }),
  z.object({
    action: z.literal("credit_grant"),
    id: z.uuid(),
    amount: z.number().int().positive().max(MAX_CREDIT_BALANCE),
    request_id: z.uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("plan"),
    id: z.uuid(),
    plan: z.enum(["free", "premium", "premium_plus"]),
    expires_at: z.iso.datetime().nullable(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("records"),
    id: z.uuid(),
    table: z.enum(TABLES as [TableName, ...TableName[]]),
    page: z.number().int().min(1).default(1),
  }),
  z.object({ action: z.literal("download"), id: z.uuid(), file_id: z.uuid() }),
  z.object({ action: z.literal("feedback"), page: z.number().int().min(1).max(100000).default(1) }),
  z.object({ action: z.literal("audit"), page: z.number().int().min(1).max(100000).default(1) }),
  z.object({
    action: z.literal("ban"),
    id: z.uuid(),
    days: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(36500)]),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({ action: z.literal("unban"), id: z.uuid(), reason: z.string().trim().min(3).max(500) }),
  z.object({
    action: z.literal("revoke"),
    id: z.uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("delete"),
    id: z.uuid(),
    confirmation: z.literal("APAGAR"),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("profile"),
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    objective: z.string().max(300),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("export"),
    id: z.uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
]);
export type AdminRequest = z.infer<typeof adminRequestSchema>;

export function selectableAdminAccounts<T extends { id: string; admin: boolean }>(
  actor: string,
  accounts: T[],
): T[] {
  return [
    ...new Map(
      accounts
        .filter((account) => !adminTargetError(actor, account))
        .map((account) => [account.id, account]),
    ).values(),
  ];
}

export function adminBulkRequests(
  actor: string,
  accounts: { id: string; admin: boolean }[],
  action: "ban" | "delete",
  reason: string,
  days: number,
  confirmation: string,
): AdminRequest[] {
  const targets = selectableAdminAccounts(actor, accounts);
  if (!targets.length) throw new Error("Selecione pelo menos uma conta permitida.");
  if (targets.length > 100) throw new Error("Selecione no máximo 100 contas por operação.");
  return targets.map(({ id }) =>
    adminRequestSchema.parse(
      action === "ban" ? { action, id, days, reason } : { action, id, confirmation, reason },
    ),
  );
}
