import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), adminRequest: vi.fn() }));
vi.mock("@/lib/auth-config", () => ({ isAuthConfigured: () => true }));
vi.mock("@/lib/auth/client", () => ({ auth: { getUser: mocks.getUser } }));
vi.mock("@/lib/repo/admin-client", () => ({ adminRequest: mocks.adminRequest }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Outlet: () => null,
  redirect: (options: unknown) => Object.assign(new Error("redirect"), { options }),
}));
import { Route } from "@/routes/_authenticated/route";
const beforeLoad = (
  Route as unknown as {
    beforeLoad: (context: { location: { pathname: string } }) => Promise<unknown>;
  }
).beforeLoad;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "student" } }, error: null });
  mocks.adminRequest.mockResolvedValue({ admin: false });
});
describe("abertura do app autenticado", () => {
  it("mantém a área de estudos acessível durante falha do serviço administrativo", async () => {
    mocks.adminRequest.mockRejectedValue(new Error("Serviço indisponível"));
    await expect(beforeLoad({ location: { pathname: "/app/painel" } })).resolves.toEqual({
      user: { id: "student" },
    });
  });
  it("mostra falha de validação sem criar ciclo entre login e painel", async () => {
    const error = new Error("Serviço de autenticação indisponível");
    mocks.getUser.mockResolvedValue({ data: { user: null }, error });
    await expect(beforeLoad({ location: { pathname: "/app/painel" } })).rejects.toBe(error);
    expect(mocks.adminRequest).not.toHaveBeenCalled();
  });
  it("exige login quando não há usuário autenticado", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(beforeLoad({ location: { pathname: "/app/painel" } })).rejects.toMatchObject({
      options: { to: "/login" },
    });
    expect(mocks.adminRequest).not.toHaveBeenCalled();
  });
  it("direciona a conta exclusiva ao admin sem criar loop", async () => {
    mocks.adminRequest.mockResolvedValue({ admin: true, adminOnly: true });
    await expect(beforeLoad({ location: { pathname: "/app/painel" } })).rejects.toMatchObject({
      options: { params: { section: "admin" } },
    });
    await expect(beforeLoad({ location: { pathname: "/app/admin" } })).resolves.toEqual({
      user: { id: "student" },
    });
  });
});
