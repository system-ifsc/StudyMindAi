/** An explicit confirmation word is required; casing and accidental spaces are ignored. */
export function accountDeletionConfirmed(value: string): boolean {
  return value.trim().toUpperCase() === "APAGAR";
}
