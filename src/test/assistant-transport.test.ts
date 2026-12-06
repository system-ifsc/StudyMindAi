// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { IncomingMessage, ServerResponse } from "node:http";
import { assistantTransportError } from "@/lib/dev/assistant-transport";
import { isConnectionReset } from "@/lib/connection-error";
function run(error: unknown, path = "/api/assistant", overrides = {}) {
  const req = { url: path, aborted: false } as IncomingMessage;
  const res = {
    destroyed: false,
    writableEnded: false,
    headersSent: false,
    setHeader: vi.fn(),
    end: vi.fn(),
    destroy: vi.fn(),
    ...overrides,
  } as unknown as ServerResponse;
  const next = vi.fn();
  assistantTransportError(error, req, res, next);
  return { res, next };
}
it("retorna um erro recuperável para reset do assistente sem encaminhar ao overlay", () => {
  const error = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
  const { res, next } = run(error, "/api/assistant?media=gemini");
  expect(next).not.toHaveBeenCalled();
  expect(res.statusCode).toBe(503);
  expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
  expect(JSON.parse(vi.mocked(res.end).mock.calls[0]![0] as string).error).toContain("conexão");
});
it("encerra streams já iniciados sem enviar outro status ou escrever no socket fechado", () => {
  const error = { code: "EPIPE" };
  const sent = run(error, "/api/assistant", { headersSent: true });
  expect(sent.res.destroy).toHaveBeenCalledOnce();
  expect(sent.res.end).not.toHaveBeenCalled();
  const closed = run(error, "/api/assistant", { destroyed: true });
  expect(closed.res.end).not.toHaveBeenCalled();
  expect(closed.next).not.toHaveBeenCalled();
});
it("mantém erros de código e de outras rotas disponíveis para diagnóstico", () => {
  const bug = new TypeError("Falha na renderização");
  expect(run(bug).next).toHaveBeenCalledWith(bug);
  const reset = { code: "ECONNRESET" };
  expect(run(reset, "/src/components/Test.tsx").next).toHaveBeenCalledWith(reset);
  expect(isConnectionReset(new Error("fetch failed", { cause: reset }))).toBe(true);
  const circular: { cause?: unknown } = {};
  circular.cause = circular;
  expect(isConnectionReset(circular)).toBe(false);
});
