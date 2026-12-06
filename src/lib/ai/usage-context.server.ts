import { AsyncLocalStorage } from "node:async_hooks";

const operation = new AsyncLocalStorage<Map<string, Promise<() => Promise<void>>>>();
/** Async work and streamed responses inherit the same operation, including provider fallbacks. */
export function withUsageOperation<T>(work: () => T): T {
  return operation.run(new Map(), work);
}
export function operationReservations() {
  return operation.getStore();
}
