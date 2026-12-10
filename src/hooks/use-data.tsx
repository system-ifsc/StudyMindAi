import {
  visibleEducationSubjects,
  visibleEducationMaterials,
  filterEducationReferences,
  manualEducationKey,
} from "@/lib/core/education";
import {
  prioritizeAcademicSubjects,
  prioritizeAcademicMaterials,
} from "@/lib/core/academic-import";
import { createContext, useContext, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Repo, NewRow, RecordFilter } from "@/lib/repo/types";
import { TABLES, type TableName, type Tables, type Profile } from "@/lib/core/types";

const Ctx = createContext<Repo | null>(null);
const AcademicCtx = createContext<Profile | null>(null);
function AcademicPriorityProvider({ children }: { children: ReactNode }) {
  const profile = useProfile();
  return <AcademicCtx.Provider value={profile.data ?? null}>{children}</AcademicCtx.Provider>;
}
export function DataProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  return (
    <Ctx.Provider value={repo}>
      <AcademicPriorityProvider>{children}</AcademicPriorityProvider>
    </Ctx.Provider>
  );
}
export function useRepo() {
  const r = useContext(Ctx);
  if (!r) throw new Error("DataProvider ausente");
  return r;
}
const repoIds = new WeakMap<Repo, number>();
let nextRepoId = 0;
// Cada instância pertence a uma conta. O modo sozinho compartilhava o cache
// entre usuários que entrassem sucessivamente no mesmo navegador.
const key = (repo: Repo, t: string) => {
  let id = repoIds.get(repo);
  if (id === undefined) {
    id = ++nextRepoId;
    repoIds.set(repo, id);
  }
  return [repo.mode, id, t];
};

export const repoQueryKey = key;

export function useTable<T extends TableName>(table: T, filter?: RecordFilter) {
  const repo = useRepo();
  const academic = useContext(AcademicCtx);
  const roster = useQuery({
    queryKey: key(repo, "subjects"),
    queryFn: () => repo.list("subjects"),
  });
  return useQuery<Tables[T][]>({
    queryKey: filter ? [...key(repo, table), filter] : key(repo, table),
    queryFn: () =>
      filter && filter.values.length === 0 ? Promise.resolve([]) : repo.list(table, filter),
    select: (allRows) => {
      const rows = filterEducationReferences(allRows, roster.data ?? [], academic);
      return table === "subjects"
        ? (prioritizeAcademicSubjects(
            visibleEducationSubjects(rows as Tables["subjects"][], academic),
            academic?.academic,
          ) as Tables[T][])
        : table === "materials"
          ? (prioritizeAcademicMaterials(
              visibleEducationMaterials(rows as Tables["materials"][], academic),
              academic?.academic,
            ) as Tables[T][])
          : rows;
    },
  });
}
export function useProfile() {
  const repo = useRepo();
  return useQuery<Profile>({ queryKey: key(repo, "profile"), queryFn: () => repo.getProfile() });
}

/** Mutação com feedback padronizado (toast de sucesso/erro) e recarga das tabelas afetadas. */
export function useSave<A>(
  fn: (repo: Repo, a: A) => Promise<void>,
  opts: { invalidate: string[]; success?: string | undefined },
) {
  const repo = useRepo();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: A) => fn(repo, a),
    onSuccess: () => {
      for (const t of opts.invalidate) qc.invalidateQueries({ queryKey: key(repo, t) });
      if (opts.success) toast.success(opts.success);
    },
    onError: (e: Error) => toast.error(e.message || "Algo deu errado. Tente novamente."),
  });
}
export const useInsert = <T extends TableName>(t: T, success = "Salvo") =>
  useSave<NewRow<T>>(
    async (r, row) => {
      if (t === "subjects" || t === "materials") {
        if (!(row as { academic_key?: string }).academic_key) {
          const id = row.id ?? crypto.randomUUID();
          const academicKey = manualEducationKey(await r.getProfile(), id);
          if (academicKey) row = { ...row, id, academic_key: academicKey };
        }
      }
      await r.insert(t, row);
    },
    { invalidate: [t], success },
  );
export const useUpdate = <T extends TableName>(t: T, success?: string) =>
  useSave<{ id: string; patch: Partial<Tables[T]> }>((r, a) => r.update(t, a.id, a.patch), {
    invalidate: [t],
    success,
  });
export const useRemove = (t: TableName, extra: string[] = []) =>
  useSave<string>((r, id) => r.remove(t, id), {
    invalidate: ["subjects", "tasks", "materials"].includes(t) ? TABLES : [t, ...extra],
    success: "Excluído",
  });
