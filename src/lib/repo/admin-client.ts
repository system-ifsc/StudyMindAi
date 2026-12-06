import { withDeadline } from "@/lib/request-deadline";
import { auth } from "@/lib/auth/client";
import type { AdminRequest } from "@/lib/core/admin";
export class AdminHttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function adminFetch(input: AdminRequest): Promise<Response> {
  const { data, error } = await auth.getSession();
  if (error || !data.session) throw new AdminHttpError("Entre novamente na sua conta.", 401);
  const response = await fetch("/api/admin", {
    method: "POST",
    credentials: "same-origin",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new AdminHttpError(body.error || "Não foi possível acessar o painel.", response.status);
  }
  return response;
}
export async function adminRequest<T>(input: AdminRequest): Promise<T> {
  return withDeadline(
    adminFetch(input).then(async (response) => ((await response.json()) as { data: T }).data),
  );
}
