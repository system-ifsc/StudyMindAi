/** Server-only configuration for a Chat Completions compatible provider. */
export function aiRequestTimeoutMs() {
  const seconds = Number(process.env["AI_REQUEST_TIMEOUT_SECONDS"] || 180);
  return (Number.isFinite(seconds) && seconds >= 10 && seconds <= 600 ? seconds : 180) * 1000;
}

export function aiProviderConfig() {
  const apiKey = process.env["AI_API_KEY"]?.trim();
  const baseURL = process.env["AI_BASE_URL"]?.trim();
  const model = process.env["AI_MODEL"]?.trim();
  if (!baseURL || !model) return null;
  try {
    const url = new URL(baseURL);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    // Only a loopback provider may run without credentials. The URL is server configuration,
    // never client input; no remote free tier or billing is enabled automatically.
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (!apiKey && !loopback) return null;
    return { apiKey: apiKey || "local-provider", baseURL: baseURL.replace(/\/+$/, ""), model };
  } catch {
    return null;
  }
}
