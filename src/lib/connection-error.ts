/** Inspect bounded cause chains without exposing provider details to the browser. */
export function isConnectionReset(error: unknown): boolean {
  let current = error;
  const seen = new Set<unknown>();
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    if (seen.has(current)) break;
    seen.add(current);
    const value = current as { code?: unknown; cause?: unknown };
    if (value.code === "ECONNRESET" || value.code === "EPIPE" || value.code === "UND_ERR_SOCKET")
      return true;
    current = value.cause;
  }
  return false;
}
export function isNetworkFailure(error: unknown): boolean {
  return (
    isConnectionReset(error) ||
    (error instanceof TypeError && /fetch|network|terminated|load failed/i.test(error.message))
  );
}
export const connectionInterruptedMessage =
  "A conexão com o assistente foi interrompida. Sua pergunta continua salva; tente novamente quando a conexão voltar.";
