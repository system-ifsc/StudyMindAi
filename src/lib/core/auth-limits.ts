/** Limits apply to one account/source, never to all accounts combined. */
export const AUTH_WINDOW_MS = 15 * 60_000;
export function authBuckets(accountHash: string, sourceHash?: string) {
  return [
    { key: `account:${accountHash}`, limit: 15 },
    ...(sourceHash ? [{ key: `source:${sourceHash}`, limit: 80 }] : []),
  ];
}
export function authAttemptAllowed(count: number, limit: number) {
  return Number.isSafeInteger(count) && count >= 0 && count < limit;
}
