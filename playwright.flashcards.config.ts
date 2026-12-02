import { defineConfig } from "@playwright/test";
import config from "./playwright.config";
export default defineConfig({
  ...config,
  testMatch: "flashcards.spec.ts",
  timeout: 120000,
  reporter: [["list"]],
  use: { ...config.use, baseURL: "http://127.0.0.1:8191", trace: "off" },
  webServer: {
    command: "node --env-file-if-exists=.env .output/server/index.mjs",
    port: 8191,
    timeout: 60000,
    reuseExistingServer: true,
    env: {
      PORT: "8191",
      HOST: "127.0.0.1",
      APP_ORIGIN: "http://127.0.0.1:8191",
      VITE_BACKEND: "local",
      LOCAL_DATA_DIR: "./test-results/flashcard-server",
      AI_API_KEY: "",
      AI_MODEL: "",
      AI_BASE_URL: "",
      GEMINI_API_KEY: "",
    },
  },
});
