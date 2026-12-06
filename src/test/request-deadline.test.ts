import { afterEach, expect, it, vi } from "vitest";
import { withDeadline } from "@/lib/request-deadline";

afterEach(() => vi.useRealTimers());
it("encerra a espera mesmo quando a sessão nunca resolve", async () => {
  vi.useFakeTimers();
  const operation = withDeadline(new Promise(() => {}));
  const result = expect(operation).rejects.toThrow("A conexão demorou demais");
  await vi.advanceTimersByTimeAsync(15000);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
it("preserva o resultado e remove o temporizador", async () => {
  vi.useFakeTimers();
  await expect(withDeadline(Promise.resolve({ user: "student" }))).resolves.toEqual({
    user: "student",
  });
  expect(vi.getTimerCount()).toBe(0);
});
it("preserva erros e trata rejeições que chegam depois do limite", async () => {
  vi.useFakeTimers();
  await expect(withDeadline(Promise.reject(new Error("Falha original")))).rejects.toThrow(
    "Falha original",
  );
  let reject!: (error: Error) => void;
  const operation = withDeadline(
    new Promise((_, fail) => {
      reject = fail;
    }),
  );
  const result = expect(operation).rejects.toThrow("A conexão demorou demais");
  await vi.advanceTimersByTimeAsync(15000);
  await result;
  reject(new Error("Falha tardia"));
  await Promise.resolve();
  expect(vi.getTimerCount()).toBe(0);
});
