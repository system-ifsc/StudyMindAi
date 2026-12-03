// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function worker(network: Response | Error, cached?: Response) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(() =>
    network instanceof Error ? Promise.reject(network) : Promise.resolve(network),
  );
  const match = vi.fn().mockResolvedValue(cached);
  const put = vi.fn().mockResolvedValue(undefined);
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      location: { origin: "https://app.example" },
      addEventListener: (name: string, fn: (event: unknown) => void) => {
        handlers[name] = fn;
      },
    },
    caches: { match, open: vi.fn().mockResolvedValue({ put }) },
    fetch,
    URL,
    Response,
  });
  return { handlers, fetch, match, put };
}

async function requestAsset(network: Response | Error, cached?: Response) {
  const state = worker(network, cached);
  let result: Promise<Response> | undefined;
  const pending: Promise<unknown>[] = [];
  state.handlers["fetch"]!({
    request: new Request("https://app.example/assets/previous-build.js"),
    respondWith: (response: Promise<Response>) => {
      result = response;
    },
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
  });
  const response = await result!;
  await Promise.all(pending);
  return { ...state, response };
}

describe("atualização do app instalado", () => {
  it.each([404, 500, 503])(
    "usa o módulo anterior salvo quando o servidor retorna %i",
    async (status) => {
      const result = await requestAsset(
        new Response("indisponível", { status }),
        new Response("modulo salvo"),
      );
      expect(await result.response.text()).toBe("modulo salvo");
      expect(result.put).not.toHaveBeenCalled();
    },
  );
  it("preserva o erro quando não existe uma cópia salva", async () => {
    expect((await requestAsset(new Response("ausente", { status: 404 }))).response.status).toBe(
      404,
    );
  });
  it("salva os módulos novos e recupera os salvos sem rede", async () => {
    const fresh = await requestAsset(new Response("modulo novo"));
    expect(await fresh.response.text()).toBe("modulo novo");
    expect(fresh.put).toHaveBeenCalledOnce();
    const offline = await requestAsset(new TypeError("offline"), new Response("salvo"));
    expect(await offline.response.text()).toBe("salvo");
  });
  it.each(["/login", "/api/admin", "/app/admin"])(
    "não intercepta HTML nem dados privados em %s",
    (path) => {
      const state = worker(new Response("não usar"));
      const respondWith = vi.fn();
      state.handlers["fetch"]!({ request: new Request(`https://app.example${path}`), respondWith });
      expect(respondWith).not.toHaveBeenCalled();
      expect(state.fetch).not.toHaveBeenCalled();
    },
  );
});
