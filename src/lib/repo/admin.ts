import type { Profile, TableName } from "@/lib/core/types";
import type { Repo } from "./types";
export interface AdminAccount {
  id: string;
  email: string;
  name: string;
  confirmed: boolean;
  created_at: string | null;
  last_seen: string | null;
  banned_until: string | null;
  admin: boolean;
}
export interface AdminOverview {
  total: number;
  online: number;
  banned: number;
  unconfirmed: number;
  sessions: number;
  materials: number;
}
export interface AdminAccounts {
  users: AdminAccount[];
  total: number;
  overview: AdminOverview;
}
export interface AdminAudit {
  id: string;
  actor: string;
  target: string | null;
  action: string;
  reason: string;
  created_at: string;
}
export interface AdminDetail {
  user: AdminAccount;
  profile: Profile;
  counts: Partial<Record<TableName, number>>;
}
/** Server-only privileged data access; never instantiated for demo routes. */
export interface AdminFeedback {
  id: string;
  user_id: string;
  name: string;
  email: string;
  category: string;
  message: string;
  created_at: string;
}
export interface AdminRepo {
  feedback(page: number): Promise<{ rows: AdminFeedback[]; total: number }>;
  presence(id: string): Promise<void>;
  accounts(
    search: string,
    filter: "all" | "online" | "banned" | "unconfirmed",
    page: number,
  ): Promise<AdminAccounts>;
  account(id: string): Promise<AdminAccount>;
  userRepo(id: string): Repo;
  counts(id: string): Promise<Partial<Record<TableName, number>>>;
  records(
    id: string,
    table: TableName,
    page: number,
  ): Promise<{ rows: Record<string, unknown>[]; total: number }>;
  ban(id: string, until: string | null): Promise<void>;
  revoke(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  audit(entry: Omit<AdminAudit, "id" | "created_at">): Promise<void>;
  audits(page: number): Promise<{ rows: AdminAudit[]; total: number }>;
}
