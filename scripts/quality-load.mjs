import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

// Deliberately restricted to disposable directories/ports created by this review.
const stage = process.argv[2];
if (!["before", "after"].includes(stage)) throw new Error("Use before ou after");
const origin = stage === "before" ? "http://127.0.0.1:8191" : "http://127.0.0.1:8192";
const directory = resolve(
  stage === "before" ? "test-results/review-baseline" : "test-results/review-after",
);
const health = await fetch(origin + "/api/health");
if ((await health.json()).storage !== "reachable")
  throw new Error("Este teste exige SQLite local descartável");
const signup = await fetch(origin + "/api/local", {
  method: "POST",
  headers: { "content-type": "application/json", origin },
  body: JSON.stringify({
    op: "auth:signup",
    name: "Carga local",
    email: `quality-load-${randomUUID()}@example.test`,
    password: "LocalSynthetic-2026!",
  }),
});
if (!signup.ok) throw new Error(`Cadastro de teste falhou: ${signup.status}`);
const owner = (await signup.json()).data.user.id,
  cookie = signup.headers.get("set-cookie").split(";")[0];
const db = new DatabaseSync(join(directory, "studymind.sqlite"));
db.exec("PRAGMA busy_timeout=5000;");
if (
  !db
    .prepare("SELECT id FROM users WHERE id=? AND email LIKE 'quality-load-%@example.test'")
    .get(owner)
)
  throw new Error("Conta de teste não encontrada no banco esperado");
const write = db.prepare("INSERT INTO records(owner,table_name,id,data) VALUES(?,?,?,?)");
const active = randomUUID(),
  other = randomUUID();
for (const id of [active, other])
  write.run(
    owner,
    "study_conversations",
    id,
    JSON.stringify({
      id,
      subject_id: null,
      material_id: null,
      task_id: null,
      title: "Conversa sintética",
      mode: "tutor",
      level: "intermediate",
      created_at: new Date().toISOString(),
    }),
  );
const outcomes = [];
let failure = null;
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)];
let count = 0;
try {
  for (const target of [1000, 5000, 15000]) {
    db.exec("BEGIN IMMEDIATE");
    try {
      while (count < target) {
        const id = randomUUID();
        write.run(
          owner,
          "study_messages",
          id,
          JSON.stringify({
            id,
            client_id: id,
            conversation_id: count % 50 === 0 ? active : other,
            role: "user",
            content: "Conteúdo sintético para medição local. ".repeat(12),
            model: null,
            created_at: new Date(1800000000000 + count).toISOString(),
          }),
        );
        count++;
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    for (const filtered of [false, true])
      for (const concurrency of [1, 4, 8, 16]) {
        const samples = [];
        const start = performance.now();
        for (let wave = 0; wave < 2; wave++) {
          const batch = await Promise.all(
            Array.from({ length: concurrency }, async () => {
              const begin = performance.now();
              const response = await fetch(origin + "/api/local", {
                method: "POST",
                signal: AbortSignal.timeout(30000),
                headers: { "content-type": "application/json", origin, cookie },
                body: JSON.stringify({
                  op: "list",
                  table: "study_messages",
                  ...(filtered ? { filter: { field: "conversation_id", values: [active] } } : {}),
                }),
              });
              const text = await response.text();
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              const rows = JSON.parse(text).data.length;
              if (!filtered && rows !== target) throw new Error("Resposta incompleta");
              if (stage === "after" && filtered && rows !== Math.ceil(target / 50))
                throw new Error("Filtro não foi aplicado corretamente");
              return { ms: performance.now() - begin, bytes: Buffer.byteLength(text), rows };
            }),
          );
          samples.push(...batch);
        }
        outcomes.push({
          records: target,
          filtered,
          concurrency,
          requests: samples.length,
          p50Ms: Math.round(
            percentile(
              samples.map((s) => s.ms),
              0.5,
            ),
          ),
          p95Ms: Math.round(
            percentile(
              samples.map((s) => s.ms),
              0.95,
            ),
          ),
          requestsPerSecond: Number(
            (samples.length / ((performance.now() - start) / 1000)).toFixed(1),
          ),
          responseBytes: samples[0].bytes,
          returnedRows: samples[0].rows,
          clientRssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
          errors: 0,
        });
        console.log(JSON.stringify(outcomes.at(-1)));
      }
  }
} catch (error) {
  failure = { message: error.message, cause: error.cause?.code ?? null };
  process.exitCode = 1;
} finally {
  await mkdir("docs/quality-review", { recursive: true });
  await writeFile(
    `docs/quality-review/load-${stage}.json`,
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        stage,
        failure,
        transport: "real local HTTP; synthetic owner-scoped data",
        note: "Client RSS is not server RSS; no production database or external API used",
        outcomes,
      },
      null,
      2,
    ),
  );
  db.close();
}
