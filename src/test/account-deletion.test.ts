import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { createCloudRepo } from "@/lib/repo/cloud";

function setup() {
  const list = vi.fn(async (prefix: string) => ({
    data:
      prefix === "owner" ? [{ id: null, name: "materials" }] : [{ id: "file", name: "notes.pdf" }],
    error: null,
  }));
  const remove = vi.fn().mockResolvedValue({ error: null });
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "owner" } }, error: null }) },
    storage: { from: vi.fn(() => ({ list, remove })) },
    rpc,
  };
  const repo = createCloudRepo("owner", client as unknown as SupabaseClient<Database>);
  return { repo, client, list, remove, rpc };
}
describe("exclusão de conta cloud pelo Repo", () => {
  it("exige confirmação antes de acessar ou alterar dados", async () => {
    const { repo, client, rpc } = setup();
    await expect(repo.deleteAccount!("errado")).rejects.toThrow("APAGAR");
    expect(client.auth.getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("remove arquivos de subpastas antes de excluir a própria conta", async () => {
    const { repo, list, remove, rpc } = setup();
    await repo.deleteAccount!("APAGAR");
    expect(list.mock.calls.map(([prefix]) => prefix)).toEqual(["owner", "owner/materials"]);
    expect(remove).toHaveBeenCalledWith(["owner/materials/notes.pdf"]);
    expect(rpc).toHaveBeenCalledWith("delete_own_account", {
      confirmation: "APAGAR",
      dry_run: false,
    });
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[1]!);
  });
  it("preserva a conta se falhar a exclusão de arquivos e permite tentar novamente", async () => {
    const { repo, remove, rpc } = setup();
    remove.mockResolvedValueOnce({ error: { message: "storage failure" } });
    await expect(repo.deleteAccount!("APAGAR")).rejects.toThrow("storage failure");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("delete_own_account", {
      confirmation: "APAGAR",
      dry_run: true,
    });
  });
  it("não remove arquivos se a migração ainda não foi aplicada", async () => {
    const { repo, list, remove, rpc } = setup();
    rpc.mockResolvedValueOnce({ error: { message: "function missing" } });
    await expect(repo.deleteAccount!("APAGAR")).rejects.toThrow("function missing");
    expect(list).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
  it("não inicia a limpeza com sessão de outra conta", async () => {
    const { repo, client, list, rpc } = setup();
    client.auth.getUser.mockResolvedValueOnce({ data: { user: { id: "other" } }, error: null });
    await expect(repo.deleteAccount!("APAGAR")).rejects.toThrow("Entre novamente");
    expect(list).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
