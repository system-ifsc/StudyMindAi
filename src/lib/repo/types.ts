import type { Profile, TableName, Tables } from "@/lib/core/types";
import type { AnyBackup } from "@/lib/core/full-backup";

export type NewRow<T extends TableName> = Omit<Tables[T], "id"> & { id?: string };
export type RecordFilter = {
  field:
    | "conversation_id"
    | "message_id"
    | "set_id"
    | "attempt_id"
    | "subject_id"
    | "task_id"
    | "material_id";
  values: string[];
};

/** Private, temporary server media. Implemented on the local Node server, never in demo storage. */
export interface MediaJob {
  id: string;
  owner: string;
  name: string;
  total: number;
  received: number;
  expires: number;
  status: "uploading" | "writing" | "processing" | "done" | "failed";
  stage: string;
  error: string | null;
  result: string | null;
  completed_parts: number;
  duration: number;
}
export interface MediaRepo {
  create(name: string, total: number): MediaJob;
  get(id: string): MediaJob;
  update(
    id: string,
    patch: Partial<
      Pick<
        MediaJob,
        "received" | "status" | "stage" | "error" | "result" | "completed_parts" | "duration"
      >
    >,
  ): void;
  claim(id: string, from: MediaJob["status"][], status: MediaJob["status"]): boolean;
  expired(): string[];
  remove(id: string): void;
  cached(key: string): string | null;
  cache(key: string, transcript: string): void;
  reserveSeconds(seconds: number): void;
}

/** Contrato único usado pela interface. Implementações: SQLite local ou Supabase (dados reais) e memória (modo demonstração). */
export interface Repo {
  mode: "real" | "demo";
  getCredits?(): Promise<import("@/lib/core/credits").CreditBalance>;
  /** Server-only billing repository; never exposed by generic CRUD or demo storage. */
  credits?: {
    balance(): Promise<import("@/lib/core/credits").CreditBalance>;
    grant(amount: number, requestId: string): Promise<void>;
    reserve(requestId: string): Promise<() => Promise<void>>;
    setPlan(
      plan: import("@/lib/core/commercial").IndividualPlan,
      expiresAt: string | null,
    ): Promise<void>;
  };
  /** Deletes only the authenticated account. Absent in demo mode. */
  deleteAccount?(confirmation: string): Promise<void>;
  /** Owner-scoped temporary video bytes; never available in demo mode. */
  videoParts?: {
    put(job: string, offset: number, bytes: Uint8Array): Promise<void>;
    get(job: string, offset: number): Promise<Uint8Array>;
    remove(job: string, offsets: number[]): Promise<void>;
  };
  /** Server-only transaction entry; only called after loading an owner-scoped candidate. */
  commitAcademicProfile?(profile: import("@/lib/core/academic").AcademicProfile): Promise<void>;
  getProfile(): Promise<Profile>;
  updateProfile(patch: Partial<Omit<Profile, "id">>): Promise<void>;
  list<T extends TableName>(table: T, filter?: RecordFilter): Promise<Tables[T][]>;
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null>;
  insert<T extends TableName>(table: T, row: NewRow<T>): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  /** Registro idempotente: repetir o mesmo client_id não duplica a sessão. */
  recordSession(row: NewRow<"study_sessions">): Promise<void>;
  uploadMaterialFile(materialId: string, file: File): Promise<void>;
  downloadMaterialFile(fileId: string): Promise<Blob>;
  importAll(b: AnyBackup): Promise<void>;
}
