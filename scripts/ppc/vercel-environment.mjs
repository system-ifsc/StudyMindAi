import { readFile, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";

// Values come from the private local environment, never from source code or CLI arguments.
const origin = "https://studyminds.vercel.app";
const desired = {
  VITE_BACKEND: "supabase",
  VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY:
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY:
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  APP_ORIGIN: origin,
  PPC_OFFICIAL_DOMAINS: process.env.PPC_OFFICIAL_DOMAINS || "ufsc.br,ufpr.br",
  AI_API_KEY: process.env.AI_API_KEY,
  AI_BASE_URL: process.env.AI_BASE_URL,
  AI_MODEL: process.env.AI_MODEL,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_PPC_MODEL:
    process.env.GEMINI_PPC_MODEL ||
    (process.env.AI_BASE_URL?.includes("generativelanguage.googleapis.com")
      ? process.env.AI_MODEL
      : undefined),
  AI_DAILY_REQUEST_LIMIT: process.env.AI_DAILY_REQUEST_LIMIT || "20",
  AI_MONTHLY_REQUEST_LIMIT: process.env.AI_MONTHLY_REQUEST_LIMIT || "200",
};
const mandatory = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];
let token = process.env.VERCEL_TOKEN;
if (!token)
  for (const path of [
    "/.local/share/com.vercel.cli/auth.json",
    "/.config/com.vercel.cli/auth.json",
  ]) {
    try {
      token = JSON.parse(await readFile(homedir() + path, "utf8")).token;
    } catch {
      /* no authenticated CLI session */
    }
    if (token) break;
  }
const summary = {
  origin,
  authenticated: Boolean(token),
  sourceConfigured: Object.fromEntries(
    Object.entries(desired).map(([key, value]) => [key, Boolean(value)]),
  ),
  applied: false,
};
if (!process.argv.includes("--apply")) {
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}
if (!token) {
  console.error("Vercel não autenticada. Faça login pelo CLI; não envie tokens pelo chat.");
  process.exit(2);
}
try {
  const project = JSON.parse(await readFile(".vercel/project.json", "utf8"));
  if (!/^prj_[a-zA-Z0-9]+$/.test(project.projectId) || !/^team_[a-zA-Z0-9]+$/.test(project.orgId))
    throw new Error("Projeto Vercel inválido.");
  const scope = `teamId=${encodeURIComponent(project.orgId)}`;
  const api = async (path, body) => {
    const response = await fetch("https://api.vercel.com" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok)
      throw new Error(
        `Vercel HTTP ${response.status}; nenhuma resposta contendo segredos foi exibida.`,
      );
    return response.json();
  };
  const domains = await api(`/v9/projects/${project.projectId}/domains?${scope}`);
  if (!domains.domains?.some((d) => d.name === new URL(origin).hostname))
    throw new Error(
      "O projeto vinculado não pertence ao domínio solicitado. Nenhuma variável alterada.",
    );
  const current = await api(`/v10/projects/${project.projectId}/env?${scope}&decrypt=true`);
  const production = (current.envs ?? []).filter((env) => env.target?.includes("production"));
  const existing = new Map(production.map((env) => [env.key, env]));
  // Avoid accidentally reconnecting an existing application to a different database.
  const existingUrl = existing.get("VITE_SUPABASE_URL")?.value;
  if (existingUrl && existingUrl !== desired.VITE_SUPABASE_URL)
    throw new Error(
      "Supabase publicado difere do ambiente local ou não pôde ser conferido. Nenhuma variável alterada.",
    );
  for (const name of mandatory)
    if (!existing.has(name) && !desired[name])
      throw new Error(`Variável necessária ausente: ${name}`);
  const oldDomains = existing.get("PPC_OFFICIAL_DOMAINS")?.value || "";
  const list = [
    ...new Set(
      (oldDomains + "," + desired.PPC_OFFICIAL_DOMAINS)
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (list.some((s) => !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s)))
    throw new Error(
      "Lista remota de domínios não pôde ser lida com segurança. Nenhuma variável alterada.",
    );
  desired.PPC_OFFICIAL_DOMAINS = list.join(",");
  const directory = `backups/vercel-${new Date().toISOString().replaceAll(":", "-")}`;
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(`${directory}/environment-preimage.json`, JSON.stringify(production), {
    mode: 0o600,
  });
  const updates = Object.entries(desired)
    .filter(
      ([key, value]) =>
        value &&
        (!existing.has(key) ||
          ["PPC_OFFICIAL_DOMAINS", "APP_ORIGIN", "VITE_BACKEND", "GEMINI_PPC_MODEL"].includes(key)),
    )
    .map(([key, value]) => ({ key, value, type: "encrypted", target: ["production"] }));
  const result = await api(`/v10/projects/${project.projectId}/env?${scope}&upsert=true`, updates);
  if (result.error || result.failed?.length)
    throw new Error(
      "Uma ou mais variáveis foram rejeitadas. Confira o backup privado antes de repetir.",
    );
  const check = await api(`/v10/projects/${project.projectId}/env?${scope}&decrypt=true`);
  const actual = new Map(
    (check.envs ?? [])
      .filter((env) => env.target?.includes("production"))
      .map((env) => [env.key, env.value]),
  );
  if (
    updates.some((item) => !actual.has(item.key)) ||
    ["PPC_OFFICIAL_DOMAINS", "APP_ORIGIN", "VITE_BACKEND"].some(
      (key) => actual.get(key) !== desired[key],
    )
  )
    throw new Error(
      "A conferência das variáveis remotas falhou. Não faça deploy antes de verificar o backup privado.",
    );
  console.log(
    JSON.stringify({
      ...summary,
      applied: true,
      keysUpdated: updates.map((item) => item.key),
      privateBackupCreated: true,
      redeployRequired: true,
    }),
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
