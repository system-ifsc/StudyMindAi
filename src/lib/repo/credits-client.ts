import { auth } from "@/lib/auth/client";
import type { CreditBalance } from "@/lib/core/credits";

export async function readCreditBalance(): Promise<CreditBalance> {
  const { data, error } = await auth.getSession();
  if (error || !data.session) throw new Error("Entre novamente na sua conta.");
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ action: "credits" }),
  });
  if (!response.ok) throw new Error("Não foi possível consultar os créditos.");
  return response.json() as Promise<CreditBalance>;
}
