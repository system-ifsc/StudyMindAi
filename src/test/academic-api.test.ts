// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { academicRequest } from "@/lib/ai/academic.server";
const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  put: vi.fn(),
  store: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
  reserve: vi.fn(),
  read: vi.fn(),
  text: vi.fn(),
  search: vi.fn(),
}));
vi.mock("@/lib/repo/academic.server", () => ({
  academicCatalog: { find: mocks.find, put: mocks.put },
  storeAcademicCandidate: mocks.store,
  acquireAcademicLease: mocks.acquire,
  releaseAcademicLease: mocks.release,
}));
vi.mock("@/lib/ai/usage.server", () => ({ reserveUsage: mocks.reserve }));
vi.mock("@/lib/ai/academic-search.server", () => ({ freeAcademicSearch: mocks.search }));
vi.mock("@/lib/ai/academic-document.server", () => ({
  fetchAcademicDocument: mocks.read,
  academicPdfText: mocks.text,
  institutionalLinks: () => [],
  publicAcademicAddress: () => true,
}));
const identity = {
  institution: "IFSC",
  campus: "Lages",
  course: "Técnico em Mecatrônica",
  modality: "Concomitante",
  phase: 1,
};
const curriculum = {
  ...identity,
  version: "2025",
  effective_from: 2025,
  subjects: [
    {
      code: "MAT",
      name: "Matemática",
      phase: 1,
      hours: 60,
      syllabus: "Álgebra",
      contents: [],
      objectives: [],
      competencies: [],
      bibliography: [],
      prerequisites: [],
      evidence: "Matemática: fase 1, 60 horas",
    },
  ],
};
const document = {
  id: "11111111-1111-4111-8111-111111111111",
  identity_key: "key",
  source_url: "https://example.edu.br/ppc.pdf",
  official: true,
  checked_at: "2026-11-25T00:00:00Z",
  expires_at: "2026-12-25T00:00:00Z",
  curriculum,
};
function setup() {
  mocks.find.mockResolvedValue([]);
  mocks.acquire.mockResolvedValue(true);
  mocks.release.mockResolvedValue(undefined);
  mocks.reserve.mockResolvedValue(async () => {});
  mocks.search.mockResolvedValue([]);
  mocks.store.mockResolvedValue(undefined);
  mocks.put.mockResolvedValue(undefined);
  vi.stubEnv("GEMINI_API_KEY", "test");
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("reutiliza cache e cria candidato privado sem chamar o provedor", async () => {
  setup();
  mocks.find.mockResolvedValue([document]);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(await academicRequest({ action: "academic_search", identity }, "u")).toMatchObject({
    documents: [document],
    cached: true,
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(mocks.store).toHaveBeenCalledWith("u", document);
});
it("usa localização gratuita antes da IA e trata falta de cota sem inventar matriz", async () => {
  setup();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })));
  const result = await academicRequest({ action: "academic_search", identity }, "u");
  expect(mocks.search).toHaveBeenCalled();
  expect(result.documents).toEqual([]);
  expect(result.warnings?.join()).toContain("cota gratuita");
  expect(mocks.release).toHaveBeenCalled();
});
it("não consome Gemini para localizar ou extrair PDF com estrutura explícita (simulado)", async () => {
  setup();
  mocks.search.mockResolvedValue([{ url: document.source_url, title: "PPC" }]);
  mocks.read.mockResolvedValue({
    url: document.source_url,
    bytes: Buffer.from("%PDF-unit-test"),
    contentType: "application/pdf",
  });
  mocks.text.mockResolvedValue({
    text: "IFSC Campus: Lages\nNome do curso: Técnico em Mecatrônica\nConcomitante\nUnidade Curricular: Matemática CH*: 60 horas Semestre: I\nConhecimentos: Álgebra\nHabilidades: Calcular",
    pages: 1,
    sha256: "controlled-test-hash",
  });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const result = await academicRequest({ action: "academic_search", identity }, "u");
  expect(result.documents).toHaveLength(1);
  expect(fetch).not.toHaveBeenCalled();
  expect(mocks.reserve).not.toHaveBeenCalled();
});
it("trata ausência de documentos oficiais sem criar dados", async () => {
  setup();
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("AI_BASE_URL", "");
  const r = await academicRequest({ action: "academic_search", identity }, "u");
  expect(r.documents).toEqual([]);
  expect(mocks.put).not.toHaveBeenCalled();
});
it("rejeita segunda instância de processamento pela trava persistida", async () => {
  setup();
  mocks.acquire.mockResolvedValue(false);
  await expect(academicRequest({ action: "academic_search", identity }, "u")).rejects.toThrow(
    "já está sendo processada",
  );
  expect(mocks.reserve).not.toHaveBeenCalled();
});
it("compartilha a mesma solicitação concorrente sem duplicar chamadas", async () => {
  setup();
  mocks.find.mockResolvedValue([document]);
  await Promise.all([
    academicRequest({ action: "academic_search", identity }, "u"),
    academicRequest({ action: "academic_search", identity }, "u"),
  ]);
  expect(mocks.acquire).toHaveBeenCalledTimes(1);
});
it("reconhece PDF com cabeçalhos explícitos sem simular resposta oficial de IA", async () => {
  setup();
  mocks.text.mockResolvedValue({
    text: "IFSC Campus: Lages\nNome do curso: Técnico em Mecatrônica\nConcomitante\nUnidade Curricular: Matemática CH*: 60 horas Semestre: I\nConhecimentos: Álgebra\nHabilidades: Calcular",
    pages: 1,
    sha256: "hash",
  });
  const r = await academicRequest(
    {
      action: "academic_search",
      identity,
      pdf: Buffer.from("%PDF-1.4 controlled unit fixture").toString("base64"),
    },
    "u",
  );
  expect(r.documents[0]).toMatchObject({
    official: false,
    source_url: null,
    extraction_method: "deterministic-labels",
  });
  expect(r.documents[0]?.curriculum.subjects[0]?.hours).toBe(60);
});
it("tenta um único modelo alternativo após 404 e não repete falta de cota", async () => {
  setup();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 404 }))
    .mockResolvedValueOnce(new Response("", { status: 429 }));
  vi.stubGlobal("fetch", fetch);
  const result = await academicRequest({ action: "academic_search", identity }, "u");
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.warnings?.join()).toContain("cota gratuita");
});
it("recusa URL e PDF juntos", async () => {
  setup();
  await expect(
    academicRequest(
      { action: "academic_search", identity, url: "https://example.edu.br/a", pdf: "data" },
      "u",
    ),
  ).rejects.toThrow("link ou um PDF");
});
