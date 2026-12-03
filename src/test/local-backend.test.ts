// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { handleFeedback } from "@/lib/feedback.server";
import { handleLocalApi } from "@/lib/local/api.server";
import { closeLocalDatabase, localDatabase } from "@/lib/local/database.server";
import { createLocalRepo } from "@/lib/repo/local.server";
import { verifyLocalBearer } from "@/lib/local/auth.server";
import { reserveUsage } from "@/lib/ai/usage.server";
const aiMocks = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: () => ({ chat: () => "local-test-model" }) }));
vi.mock("ai", () => ({ streamText: aiMocks.stream }));
import { assistantStatus, handleAssistant } from "@/lib/ai/assistant.server";
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/auth/mail.server", () => ({ sendAuthEmail: mail.send }));
let directory: string;
let cookieA: string;
let cookieB: string;
let ownerA: string;
let ownerB: string;
let recovery: string;
let token: string;
const password = "Local-test-password-123";
async function call(body: unknown, cookie?: string, origin = "http://localhost:8080") {
  return handleLocalApi(
    new Request("http://localhost:8080/api/local", {
      method: "POST",
      headers: { "content-type": "application/json", origin, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    }),
  );
}
beforeAll(async () => {
  mkdirSync("data", { recursive: true });
  directory = mkdtempSync(resolve("data/local-test-"));
  vi.stubEnv("LOCAL_DATA_DIR", directory);
  vi.stubEnv("VITE_BACKEND", "local");
  const register = async (email: string) => {
    const r = await call({ op: "auth:signup", email, password, name: "Teste" });
    expect(r.status).toBe(200);
    expect((await r.json()).data.session).toBeNull();
    const confirmation = mail.send.mock.calls.at(-1)![2];
    expect((await call({ op: "auth:confirm-email", token: confirmation })).status).toBe(200);
    const login = await call({ op: "auth:login", email, password });
    return {
      cookie: login.headers.get("set-cookie")!.split(";")[0]!,
      data: (await login.json()).data,
    };
  };
  const a = await register("a@test.example");
  cookieA = a.cookie;
  ownerA = a.data.user.id;
  recovery = "legacy-private-test-code";
  localDatabase()
    .prepare("UPDATE users SET recovery=? WHERE id=?")
    .run(createHash("sha256").update(recovery).digest("hex"), ownerA);
  token = a.data.session.access_token;
  const b = await register("b@test.example");
  cookieB = b.cookie;
  ownerB = b.data.user.id;
});
afterAll(() => {
  closeLocalDatabase();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

it("limita contas individualmente, sem bloquear outras contas após mais de 200 tentativas", async () => {
  const db = localDatabase();
  db.prepare("DELETE FROM attempts").run();
  const { createHash } = await import("node:crypto");
  const digest = (s: string) => createHash("sha256").update(s).digest("hex");
  for (let n = 0; n < 210; n++)
    db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(
      `account:${digest(`other-${n}@example.test`)}`,
      Date.now(),
    );
  const email = "a@test.example";
  for (let n = 0; n < 15; n++)
    db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(
      `account:${digest(email)}`,
      Date.now(),
    );
  expect((await call({ op: "auth:login", email, password })).status).toBe(429);
  expect((await call({ op: "auth:login", email: "b@test.example", password })).status).toBe(200);
  // Untrusted forwarding headers cannot choose another client's abuse bucket.
  const request = () =>
    new Request("http://localhost:8080/api/local", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.10" },
      body: JSON.stringify({ op: "auth:login", email: "b@test.example", password }),
    });
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)");
  for (let n = 0; n < 80; n++)
    db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(
      `source:${digest("203.0.113.10")}`,
      Date.now(),
    );
  vi.stubEnv("AUTH_TRUST_PROXY", "false");
  expect((await handleLocalApi(request())).status).toBe(200);
  // A native peer address comes from the runtime, not from a caller-controlled header.
  expect((await handleLocalApi(request(), "203.0.113.10")).status).toBe(429);
  expect((await handleLocalApi(request(), "203.0.113.11")).status).toBe(200);
  const safeSource = `source:${digest("203.0.113.11")}`;
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(safeSource, Date.now());
  for (let n = 0; n < 3; n++)
    expect((await handleLocalApi(request(), "203.0.113.11")).status).toBe(200);
  expect(db.prepare("SELECT count(*) n FROM attempts WHERE key=?").get(safeSource)).toEqual({
    n: 1,
  });
  vi.stubEnv("AUTH_TRUST_PROXY", "true");
  expect((await handleLocalApi(request())).status).toBe(429);
  vi.stubEnv("AUTH_TRUST_PROXY", "false");
  db.prepare("DELETE FROM attempts").run();
});

it("filtra histórico no Repo e mantém uploads e cache isolados por conta", async () => {
  const { createMediaRepo } = await import("@/lib/repo/media.server");
  const first = createMediaRepo(ownerA),
    other = createMediaRepo(ownerB);
  const job = first.create("aula.mp4", 100);
  expect(() => other.get(job.id)).toThrow("conta");
  first.cache("content-and-model", "Texto privado");
  expect(other.cached("content-and-model")).toBeNull();
  closeLocalDatabase();
  expect(createMediaRepo(ownerA).cached("content-and-model")).toBe("Texto privado");
  const repo = createLocalRepo(ownerA),
    conv = crypto.randomUUID(),
    unrelated = crypto.randomUUID();
  for (const id of [conv, unrelated])
    await repo.insert("study_conversations", {
      id,
      title: "Conversa",
      subject_id: null,
      material_id: null,
      task_id: null,
      mode: "tutor",
      level: "intermediate",
    });
  for (const conversation_id of [conv, unrelated])
    await repo.insert("study_messages", {
      client_id: crypto.randomUUID(),
      conversation_id,
      role: "user",
      content: "Pergunta",
      model: null,
    });
  const rows = await repo.list("study_messages", { field: "conversation_id", values: [conv] });
  expect(rows).toHaveLength(1);
  expect(
    await createLocalRepo(ownerB).list("study_messages", {
      field: "conversation_id",
      values: [conv],
    }),
  ).toHaveLength(0);
  expect(await repo.list("study_messages", { field: "conversation_id", values: [] })).toHaveLength(
    0,
  );
});

describe("backend local real sem Supabase", () => {
  it("persiste a conclusão do tutorial por conta após reabrir o SQLite", async () => {
    const repo = createLocalRepo(ownerA);
    await repo.updateProfile({ tutorial_completed: true });
    closeLocalDatabase();
    expect((await createLocalRepo(ownerA).getProfile()).tutorial_completed).toBe(true);
    expect((await createLocalRepo(ownerB).getProfile()).tutorial_completed).not.toBe(true);
  });

  it("cria conta, perfil e sessão privada sem registrar senha em texto", async () => {
    const stored = localDatabase()
      .prepare("SELECT password,recovery FROM users WHERE id=?")
      .get(ownerA) as { password: string; recovery: string };
    expect(stored.password).not.toContain(password);
    expect(stored.recovery).not.toBe(recovery);
    expect(cookieA).toContain("studymind_session=");
    const r = await call({ op: "profile" }, cookieA);
    expect(r.status).toBe(200);
    expect((await r.json()).data.display_name).toBe("Teste");
    expect(verifyLocalBearer(token)?.user.id).toBe(ownerA);
    expect(verifyLocalBearer(token + "invalid")).toBeNull();
    const r2 = await call({
      op: "auth:login",
      email: "a@test.example",
      password: "wrong-password",
    });
    expect(r2.status).toBe(401);
  });
  it("recusa chamadas anônimas e requisições de outros sites", async () => {
    expect((await call({ op: "profile" })).status).toBe(401);
    expect((await call({ op: "profile" }, cookieA, "https://attacker.example")).status).toBe(403);
  });
  it("persiste dados depois de fechar a conexão e isola as contas", async () => {
    const id = crypto.randomUUID();
    expect(
      (
        await call(
          { op: "insert", table: "subjects", row: { id, name: "Matemática", color: "indigo" } },
          cookieA,
        )
      ).status,
    ).toBe(200);
    closeLocalDatabase();
    const a = await call({ op: "get", table: "subjects", id }, cookieA);
    expect((await a.json()).data.name).toBe("Matemática");
    const b = await call({ op: "get", table: "subjects", id }, cookieB);
    expect((await b.json()).data).toBeNull();
    const update = await call(
      { op: "update", table: "subjects", id, patch: { name: "Invadida" } },
      cookieB,
    );
    expect(update.status).toBe(404);
    const attack = await call(
      {
        op: "insert",
        table: "flashcards",
        row: {
          subject_id: id,
          front: "Q",
          back: "A",
          due_date: "2026-11-17",
          interval_days: 0,
          ease: 2.5,
          reps: 0,
        },
      },
      cookieB,
    );
    expect(attack.status).toBe(404);
  });
  it("registra uma sessão só uma vez e mantém métricas após excluir vínculos", async () => {
    const repo = createLocalRepo(ownerA);
    const id = crypto.randomUUID();
    await repo.insert("subjects", { id, name: "Foco", color: "indigo" });
    const row = {
      client_id: crypto.randomUUID(),
      subject_id: id,
      task_id: null,
      title: "Estudo",
      started_at: "2026-11-17T12:00:00Z",
      ended_at: "2026-11-17T12:25:00Z",
      minutes: 25,
    };
    await Promise.all([repo.recordSession(row), repo.recordSession(row)]);
    expect(await repo.list("study_sessions")).toHaveLength(1);
    await repo.remove("subjects", id);
    expect((await repo.list("study_sessions"))[0]?.subject_id).toBeNull();
  });
  it("guarda arquivos privados e permite download apenas ao proprietário", async () => {
    const repo = createLocalRepo(ownerA);
    const id = crypto.randomUUID();
    await repo.insert("materials", { id, name: "Notas", kind: "txt", content: "Texto" });
    const form = new FormData();
    form.set("materialId", id);
    form.set("file", new File(["Original"], "notas.txt", { type: "text/plain" }));
    const uploaded = await handleLocalApi(
      new Request("http://localhost:8080/api/local", {
        method: "POST",
        headers: { cookie: cookieA, origin: "http://localhost:8080" },
        body: form,
      }),
    );
    expect(uploaded.status).toBe(200);
    const file = (await repo.list("material_files"))[0]!;
    expect(await (await repo.downloadMaterialFile(file.id)).text()).toBe("Original");
    await expect(createLocalRepo(ownerB).downloadMaterialFile(file.id)).rejects.toThrow(
      "Arquivo não encontrado",
    );
    await repo.remove("materials", id);
    expect(await repo.list("material_files")).toHaveLength(0);
  });
  it("importa backup validado em transação com IDs novos", async () => {
    const id = crypto.randomUUID();
    const backup = {
      app: "studymind",
      version: 1,
      exported_at: new Date().toISOString(),
      profile: {
        display_name: "Importado",
        course: "Curso",
        objective: "Meta",
        weekly_hours: 5,
        availability: [60, 60, 60, 60, 60, 0, 0],
      },
      subjects: [{ id, name: "Importada", color: "indigo" }],
      tasks: [],
      sessions: [],
      flashcards: [],
      goals: [],
      materials: [],
      quiz_answers: [],
    };
    const r = await call({ op: "import", backup }, cookieA);
    expect(r.status).toBe(200);
    const repo = createLocalRepo(ownerA);
    expect((await repo.getProfile()).display_name).toBe("Importado");
    expect((await repo.list("subjects")).find((x) => x.name === "Importada")?.id).not.toBe(id);
    const bad = await call(
      { op: "import", backup: { ...backup, profile: { ...backup.profile, weekly_hours: 0 } } },
      cookieA,
    );
    expect(bad.status).toBe(400);
    expect((await repo.list("subjects")).filter((x) => x.name === "Importada")).toHaveLength(1);
  });
  it("autentica a API de IA com Bearer local sem consultar Supabase", async () => {
    vi.stubEnv("AI_API_KEY", "provider-test-key");
    vi.stubEnv("AI_BASE_URL", "http://localhost:11434/v1");
    vi.stubEnv("AI_MODEL", "test-model");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    expect(await assistantStatus().json()).toMatchObject({ configured: true });
    aiMocks.stream.mockReturnValue({ text: Promise.resolve("Explicação do modelo de teste.") });
    const make = (bearer: string) =>
      new Request("http://localhost:8080/api/assistant", {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "Explique frações" }] }),
      });
    expect((await handleAssistant(make("invalid"))).status).toBe(401);
    expect(aiMocks.stream).not.toHaveBeenCalled();
    const response = await handleAssistant(make(token));
    expect(response.status).toBe(200);
    expect((await response.json()).text).toBe("Explicação do modelo de teste.");
  });
  it("aplica cotas locais de IA sem chave administrativa de Supabase", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
    vi.stubEnv("AI_MONTHLY_REQUEST_LIMIT", "2");
    await reserveUsage(ownerB);
    await expect(reserveUsage(ownerB)).rejects.toThrow("USAGE_LIMIT");
  });
  it("recupera a senha com código, revoga sessões e impede reutilização", async () => {
    const invalid = await call({
      op: "auth:recover",
      email: "a@test.example",
      password: "new-password-123",
      code: "invalid",
    });
    expect(invalid.status).toBe(401);
    const r = await call({
      op: "auth:recover",
      email: "a@test.example",
      password: "new-password-123",
      code: recovery,
    });
    expect(r.status).toBe(200);
    expect((await r.json()).data.recovery_code).not.toBe(recovery);
    expect(verifyLocalBearer(token)).toBeNull();
    expect((await call({ op: "profile" }, cookieA)).status).toBe(401);
    expect(
      (
        await call({
          op: "auth:recover",
          email: "a@test.example",
          password: "another-password",
          code: recovery,
        })
      ).status,
    ).toBe(401);
    expect(
      (await call({ op: "auth:login", email: "a@test.example", password: "new-password-123" }))
        .status,
    ).toBe(200);
  });
  it("sair revoga a sessão no servidor", async () => {
    expect((await call({ op: "auth:logout" }, cookieB)).status).toBe(200);
    expect((await call({ op: "profile" }, cookieB)).status).toBe(401);
  });
});

it("informa indisponibilidade do Gmail, mas persiste o feedback e o protocolo no SQLite", async () => {
  vi.stubEnv("GMAIL_APP_PASSWORD", "");
  vi.stubEnv("GMAIL_REFRESH_TOKEN", "");
  const login = await call({
    op: "auth:login",
    email: "a@test.example",
    password: "new-password-123",
  });
  const activeToken = (await login.json()).data.session.access_token;
  const response = await handleFeedback(
    new Request("http://localhost/api/feedback", {
      method: "POST",
      headers: { authorization: `Bearer ${activeToken}` },
      body: JSON.stringify({
        name: "Teste Local",
        email: "teste@gmail.com",
        category: "Problema",
        message: "Não consigo usar o calendário",
      }),
    }),
  );
  expect(response.status).toBe(503);
  const result = await response.json();
  expect(result).toMatchObject({ saved: true, sent: false });
  expect(result.error).toContain("envio por e-mail está temporariamente indisponível");
  closeLocalDatabase();
  const row = localDatabase().prepare("SELECT * FROM app_feedback WHERE id=?").get(result.id);
  expect(row).toMatchObject({
    user_id: ownerA,
    name: "Teste Local",
    message: "Não consigo usar o calendário",
  });
});

it("persiste e reutiliza PPCs entre contas sem compartilhar perfis acadêmicos", async () => {
  const { academicCatalog } = await import("@/lib/repo/academic.server");
  const { academicKey } = await import("@/lib/core/academic");
  const identity = {
    institution: "Instituição de teste",
    campus: "Câmpus A",
    course: "Curso A",
    modality: "Presencial",
    phase: 1,
  };
  const doc = {
    id: crypto.randomUUID(),
    identity_key: academicKey(identity),
    source_url: "https://example.edu.br/ppc.pdf",
    official: true,
    checked_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    curriculum: {
      ...identity,
      version: "1",
      effective_from: 2025,
      subjects: [
        {
          code: "A",
          name: "Disciplina A",
          phase: 1,
          hours: 30,
          syllabus: "Ementa de teste",
          contents: [],
          objectives: [],
          competencies: [],
          bibliography: [],
          prerequisites: [],
          evidence: "Disciplina A na fase 1, 30 horas",
        },
      ],
    },
  };
  await academicCatalog.put(doc);
  expect(await academicCatalog.find(doc.identity_key)).toEqual([doc]);
  await createLocalRepo(ownerA).commitAcademicProfile!({ identity, document: doc });
  expect((await createLocalRepo(ownerB).getProfile()).academic).toBeUndefined();
  closeLocalDatabase();
  expect((await createLocalRepo(ownerA).getProfile()).academic?.document.id).toBe(doc.id);
  expect(await academicCatalog.find(doc.identity_key)).toEqual([doc]);
  await academicCatalog.put({ ...doc, expires_at: "2000-01-01T00:00:00Z" });
  expect(await academicCatalog.find(doc.identity_key)).toEqual([]);
});

it("aplica PPC somente a partir do candidato privado e desfaz falhas integralmente", async () => {
  const { storeAcademicCandidate } = await import("@/lib/repo/academic.server");
  const { applyAcademicSelection } = await import("@/lib/repo/academic-apply.server");
  const { academicRows } = await import("@/lib/core/academic-import");
  const identity = {
    institution: "Universidade de teste",
    campus: "A",
    course: "Curso A",
    modality: "Presencial",
    phase: 1,
  };
  const document = {
    id: crypto.randomUUID(),
    identity_key: "test",
    source_url: "https://example.edu.br/ppc",
    official: true,
    checked_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    curriculum: {
      ...identity,
      version: "1",
      effective_from: 2020,
      subjects: [
        {
          code: "MAT1",
          name: "Matemática",
          phase: 1,
          hours: 60,
          syllabus: "Álgebra",
          contents: [],
          objectives: [],
          competencies: [],
          bibliography: [],
          prerequisites: [],
          evidence: "Matemática fase 1, 60 horas",
        },
      ],
    },
  };
  const repo = createLocalRepo(ownerA);
  await expect(repo.updateProfile({ academic: { identity, document } })).rejects.toThrow(
    "seleção de PPC",
  );
  await storeAcademicCandidate(ownerA, document);
  await expect(
    applyAcademicSelection({ identity, document_id: document.id }, ownerB, createLocalRepo(ownerB)),
  ).rejects.toThrow("outra conta");
  await applyAcademicSelection(
    { identity, document_id: document.id, document: { curriculum: { subjects: [] } } },
    ownerA,
    repo,
  );
  const first = await repo.list("subjects");
  await applyAcademicSelection({ identity, document_id: document.id }, ownerA, repo);
  expect(await repo.list("subjects")).toHaveLength(first.length);
  const before = await repo.getProfile(),
    count = (await repo.list("subjects")).length;
  const broken = {
    identity,
    document: {
      ...document,
      id: crypto.randomUUID(),
      source_url: "https://example.edu.br/broken",
      curriculum: {
        ...document.curriculum,
        subjects: [{ ...document.curriculum.subjects[0]!, syllabus: "x".repeat(200001) }],
      },
    },
  };
  await expect(repo.commitAcademicProfile!(broken)).rejects.toThrow();
  expect(await repo.getProfile()).toEqual(before);
  expect(await repo.list("subjects")).toHaveLength(count);
  const other = {
    identity: { ...identity, course: "Curso B" },
    document: {
      ...document,
      id: crypto.randomUUID(),
      curriculum: { ...document.curriculum, course: "Curso B" },
    },
  };
  expect(academicRows(ownerA, { identity, document }).subjects[0]!.id).not.toBe(
    academicRows(ownerA, other).subjects[0]!.id,
  );
});

it("persiste ano escolar no SQLite e rejeita semestre inválido sem alterar o perfil", async () => {
  const repo = createLocalRepo(ownerB);
  const previous = await repo.getProfile();
  const education = {
    level: "primary" as const,
    year: 6,
    course_name: "Ensino fundamental",
    extra_subjects: ["Espanhol"],
  };
  await repo.updateProfile({ education });
  closeLocalDatabase();
  expect((await createLocalRepo(ownerB).getProfile()).education).toEqual(education);
  await expect(
    createLocalRepo(ownerB).updateProfile({ education: { ...education, year: 0 } }),
  ).rejects.toThrow();
  expect((await createLocalRepo(ownerB).getProfile()).education).toEqual(education);
  await createLocalRepo(ownerB).updateProfile({ education: previous.education ?? null });
});

it("salva organização dos cartões apenas no Repo do proprietário", async () => {
  const repo = createLocalRepo(ownerA),
    other = createLocalRepo(ownerB);
  const id = crypto.randomUUID();
  await repo.insert("flashcards", {
    id,
    front: "Pergunta",
    back: "Resposta",
    subject_id: null,
    due_date: "2026-11-30",
    interval_days: 0,
    ease: 2.5,
    reps: 0,
    collection: "Biologia",
    folder: "Revisão",
    favorite: true,
    position: 2,
  });
  expect(await repo.get("flashcards", id)).toMatchObject({
    collection: "Biologia",
    favorite: true,
    position: 2,
  });
  expect(await other.get("flashcards", id)).toBeNull();
  await expect(other.update("flashcards", id, { collection: "Outra conta" })).rejects.toThrow();
  await expect(repo.update("flashcards", id, { position: -1 })).rejects.toThrow();
  await repo.remove("flashcards", id);
});

it("apaga somente a conta autenticada, seus arquivos e sessões após confirmação explícita", async () => {
  const email = "delete-account@test.example";
  await call({ op: "auth:signup", email, password, name: "Excluir" });
  const confirmationToken = mail.send.mock.calls.at(-1)![2];
  await call({ op: "auth:confirm-email", token: confirmationToken });
  const login = await call({ op: "auth:login", email, password });
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const { data } = await login.json();
  const owner = data.user.id as string;
  const bearer = data.session.access_token as string;
  const db = localDatabase();
  const id = crypto.randomUUID();
  db.prepare("INSERT INTO records(owner,table_name,id,data) VALUES(?,?,?,?)").run(
    owner,
    "materials",
    id,
    "{}",
  );
  db.prepare("INSERT INTO files(owner,id,bytes) VALUES(?,?,?)").run(
    owner,
    id,
    Buffer.from("private"),
  );
  db.prepare("INSERT INTO ai_usage(owner,at) VALUES(?,?)").run(owner, Date.now());
  db.prepare(
    "INSERT INTO transcription_cache(owner,fingerprint,transcript,expires) VALUES(?,?,?,?)",
  ).run(owner, "private", "transcript", Date.now() + 10000);
  const parts = resolve(directory, "video-parts", owner, id);
  mkdirSync(parts, { recursive: true });
  writeFileSync(resolve(parts, "0"), "private video");
  const mediaId = crypto.randomUUID();
  const media = resolve(directory, "media", mediaId);
  mkdirSync(media, { recursive: true });
  writeFileSync(resolve(media, "lesson.mp4"), "private video");
  db.prepare(
    "INSERT INTO media_uploads(id,owner,name,total,expires,status) VALUES(?,?,?,?,?,?)",
  ).run(mediaId, owner, "lesson.mp4", 13, Date.now() + 10000, "processing");
  expect((await call({ op: "auth:delete-account", confirmation: "APAGAR" }, cookie)).status).toBe(
    409,
  );
  expect(existsSync(media)).toBe(true);
  db.prepare("UPDATE media_uploads SET status='failed' WHERE id=?").run(mediaId);
  const otherBefore = await createLocalRepo(ownerB).getProfile();
  expect((await call({ op: "auth:delete-account", confirmation: "APAGAR" })).status).toBe(401);
  expect((await call({ op: "auth:delete-account", confirmation: "apagar" }, cookie)).status).toBe(
    400,
  );
  expect(
    (
      await call(
        { op: "auth:delete-account", confirmation: "APAGAR" },
        cookie,
        "https://other.example",
      )
    ).status,
  ).toBe(403);
  expect(db.prepare("SELECT id FROM users WHERE id=?").get(owner)).toBeTruthy();
  const emailHash = createHash("sha256").update(email).digest("hex");
  const resetHash = createHash("sha256").update("private-reset-token").digest("hex");
  const resetAttemptKey = `account:${createHash("sha256").update(`token:${resetHash}`).digest("hex")}`;
  db.prepare(
    "INSERT INTO auth_email_tokens(token_hash,owner,purpose,expires_at) VALUES(?,?,'reset',?)",
  ).run(resetHash, owner, Date.now() + 10000);
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(`account:${emailHash}`, Date.now());
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(resetAttemptKey, Date.now());
  const otherAttemptKey = `account:${createHash("sha256").update("other-private@test.example").digest("hex")}`;
  db.prepare("INSERT INTO attempts(key,at) VALUES(?,?)").run(otherAttemptKey, Date.now());
  const response = await call(
    { op: "auth:delete-account", confirmation: "APAGAR", user_id: ownerB },
    cookie,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(db.prepare("SELECT id FROM users WHERE id=?").get(owner)).toBeUndefined();
  for (const table of [
    "records",
    "files",
    "sessions",
    "auth_email_tokens",
    "ai_usage",
    "transcription_cache",
  ]) {
    expect(db.prepare(`SELECT count(*) n FROM ${table} WHERE owner=?`).get(owner)).toEqual({
      n: 0,
    });
  }
  expect(
    db
      .prepare("SELECT count(*) n FROM attempts WHERE key=? OR key=?")
      .get(`account:${emailHash}`, resetAttemptKey),
  ).toEqual({ n: 0 });
  expect(db.prepare("SELECT count(*) n FROM attempts WHERE key=?").get(otherAttemptKey)).toEqual({
    n: 1,
  });
  expect(existsSync(media)).toBe(false);
  expect(existsSync(resolve(directory, "video-parts", owner))).toBe(false);
  expect(verifyLocalBearer(bearer)).toBeNull();
  expect((await call({ op: "profile" }, cookie)).status).toBe(401);
  expect((await call({ op: "auth:login", email, password })).status).toBe(401);
  expect(await createLocalRepo(ownerB).getProfile()).toEqual(otherBefore);
});
