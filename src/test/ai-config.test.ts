// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { aiProviderConfig, aiRequestTimeoutMs } from "@/lib/ai/config.server";
afterEach(() => vi.unstubAllEnvs());
it("permite respostas lentas com tempo limite configurável e limitado", () => {
  vi.stubEnv("AI_REQUEST_TIMEOUT_SECONDS", "");
  expect(aiRequestTimeoutMs()).toBe(180000);
  vi.stubEnv("AI_REQUEST_TIMEOUT_SECONDS", "240");
  expect(aiRequestTimeoutMs()).toBe(240000);
  for (const value of ["NaN", "0", "601"]) {
    vi.stubEnv("AI_REQUEST_TIMEOUT_SECONDS", value);
    expect(aiRequestTimeoutMs()).toBe(180000);
  }
});
it("permite IA local sem chave sem liberar provedores remotos sem credenciais", () => {
  vi.stubEnv("AI_API_KEY", "");
  vi.stubEnv("AI_MODEL", "modelo-local-instalado");
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    vi.stubEnv("AI_BASE_URL", `http://${host}:11434/v1`);
    expect(aiProviderConfig()?.apiKey).toBe("local-provider");
  }
  for (const host of ["localhost.example.com", "127.0.0.1.example.com", "example.com"]) {
    vi.stubEnv("AI_BASE_URL", `https://${host}/v1`);
    expect(aiProviderConfig()).toBeNull();
  }
});
