import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  access: vi.fn(),
  getUser: vi.fn(),
  get: vi.fn(),
  list: vi.fn(),
  stream: vi.fn(),
  client: vi.fn(),
  provider: vi.fn(),
  reserve: vi.fn(),
  profile: vi.fn(),
}));
vi.mock("@/lib/local/auth.server", () => ({ verifyLocalBearer: vi.fn() }));
vi.mock("@/lib/repo/local.server", () => ({ createLocalRepo: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.client }));
vi.mock("@/lib/repo/cloud", () => ({
  createCloudRepo: () => ({
    get: mocks.get,
    list: mocks.list,
    getProfile: mocks.profile,
    downloadMaterialFile: mocks.download,
  }),
}));
vi.mock("@ai-sdk/openai", () => ({ createOpenAI: mocks.provider }));
vi.mock("ai", () => ({ streamText: mocks.stream }));
vi.mock("@/lib/ai/usage.server", () => ({
  reserveUsage: mocks.reserve,
  usageConfigured: () => true,
}));
import { assistantStatus, handleAssistant } from "@/lib/ai/assistant.server";
import { studyActions } from "@/lib/core/study-tools";

const id = "11111111-1111-4111-8111-111111111111";
function request(body: unknown, token = "test-token") {
  return new Request("https://studymind.test/api/assistant", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
describe("API autenticada de estudos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("VITE_BACKEND", "supabase");
    vi.stubEnv("AI_API_KEY", "test-server-secret");
    vi.stubEnv("AI_BASE_URL", "https://provider.example/v1");
    vi.stubEnv("AI_MODEL", "test-model");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "public-key");
    mocks.client.mockReturnValue({ auth: { getUser: mocks.getUser }, rpc: mocks.access });
    mocks.access.mockResolvedValue({ data: true, error: null });
    mocks.getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    mocks.provider.mockReturnValue({ chat: () => "test-model" });
    mocks.stream.mockReturnValue({
      text: Promise.resolve('{"type":"text","title":"Resumo","content":"O núcleo contém DNA."}'),
    });
    mocks.get.mockResolvedValue({
      id,
      name: "Biologia",
      kind: "txt",
      content: "O núcleo contém DNA.",
    });
    mocks.list.mockResolvedValue([]);
    mocks.profile.mockResolvedValue({});
    mocks.reserve.mockResolvedValue(vi.fn().mockResolvedValue(undefined));
  });
  afterEach(() => vi.unstubAllEnvs());
  it("preserva a indisponibilidade do provedor quando o SDK rejeita sem saída", async () => {
    mocks.stream.mockImplementationOnce((options) => {
      options.onError({ error: { statusCode: 503 } });
      return { text: Promise.reject(new Error("No output generated")) };
    });
    const response = await handleAssistant(
      request({ action: "generate", tool: "slides", topic: "Arduino" }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("temporariamente sobrecarregado");
  });
  it("informa quando o provedor excede o tempo de resposta", async () => {
    mocks.stream.mockImplementationOnce((options) => {
      const error = new DOMException("Timeout", "TimeoutError");
      options.onError({ error });
      return { text: Promise.reject(error) };
    });
    const response = await handleAssistant(
      request({ action: "generate", tool: "slides", topic: "Biologia" }),
    );
    expect(response.status).toBe(504);
    expect((await response.json()).error).toContain("demorou mais que o limite");
  });
  it("gera slides validados pelo servidor usando o provedor autenticado", async () => {
    const deck = {
      version: 1,
      title: "Células",
      theme: "midnight",
      slides: [{ title: "Núcleo", body: "Contém DNA.", notes: "Explique a função do núcleo." }],
    };
    mocks.stream.mockReturnValueOnce({
      text: Promise.resolve(JSON.stringify({ type: "slides", deck })),
    });
    const response = await handleAssistant(
      request({ action: "generate", tool: "slides", topic: "Biologia celular", count: 6 }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).output).toEqual({ type: "slides", deck });
    expect(mocks.stream.mock.calls[0]![0].messages.at(-1).content).toContain("6 slides");
    expect(mocks.reserve).toHaveBeenCalledOnce();
  });
  it("rejeita apresentação inválida retornada pela IA", async () => {
    mocks.stream.mockReturnValueOnce({
      text: Promise.resolve(JSON.stringify({ type: "slides", deck: { slides: [] } })),
    });
    const response = await handleAssistant(
      request({ action: "generate", tool: "slides", topic: "Tema inválido de teste" }),
    );
    expect(response.status).toBe(502);
  });
  it("recusa usuários banidos e sessões revogadas antes de chamar a IA", async () => {
    mocks.getUser.mockResolvedValueOnce({
      data: { user: { id, banned_until: new Date(Date.now() + 86400000).toISOString() } },
    });
    expect(
      (await handleAssistant(request({ messages: [{ role: "user", content: "Olá" }] }))).status,
    ).toBe(401);
    mocks.access.mockResolvedValueOnce({ data: false, error: null });
    expect(
      (await handleAssistant(request({ messages: [{ role: "user", content: "Olá" }] }))).status,
    ).toBe(401);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("reutiliza geração somente para o mesmo proprietário, modelo e conteúdo", async () => {
    const owner = crypto.randomUUID();
    mocks.getUser.mockResolvedValue({ data: { user: { id: owner } } });
    const body = { action: "generate", tool: "summary", material_id: id };
    expect((await handleAssistant(request(body))).status).toBe(200);
    const second = await handleAssistant(request(body));
    expect(await second.json()).toMatchObject({ cached: true });
    expect(mocks.stream).toHaveBeenCalledOnce();
    expect(mocks.reserve).toHaveBeenCalledOnce();
    mocks.get.mockResolvedValue({ id, name: "Biologia", content: "Outra versão da fonte." });
    await handleAssistant(request(body));
    expect(mocks.stream).toHaveBeenCalledTimes(2);
    mocks.getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    await handleAssistant(request(body));
    expect(mocks.stream).toHaveBeenCalledTimes(3);
  });
  it("compartilha geração simultânea sem duplicar chamada ou cobrança", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    mocks.stream.mockReturnValue({
      text: new Promise((resolve) =>
        setTimeout(
          () =>
            resolve(
              JSON.stringify({ type: "text", title: "Resumo", content: "Resumo das fontes." }),
            ),
          30,
        ),
      ),
    });
    const body = { action: "generate", tool: "summary", material_id: id };
    const responses = await Promise.all([
      handleAssistant(request(body)),
      handleAssistant(request(body)),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(await responses[0]!.json()).toEqual(await responses[1]!.json());
    expect(mocks.stream).toHaveBeenCalledOnce();
    expect(mocks.reserve).toHaveBeenCalledOnce();
  });
  it("envia os bytes da imagem privada ao modelo junto da pergunta", async () => {
    mocks.get.mockResolvedValue({ id, name: "grafico.png", content: "Imagem anexada." });
    mocks.list.mockResolvedValue([
      { id: "private-file", material_id: id, original_name: "grafico.png", size_bytes: 4 },
    ]);
    mocks.download.mockResolvedValue({
      size: 4,
      arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
    });
    const response = await handleAssistant(
      request({
        material_id: id,
        messages: [{ role: "user", content: "Explique o gráfico" }],
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.download).toHaveBeenCalledWith("private-file");
    const message = mocks.stream.mock.calls[0]![0].messages.at(-1);
    expect(message.content).toEqual([
      { type: "text", text: "Explique o gráfico" },
      { type: "image", image: new Uint8Array([137, 80, 78, 71]), mediaType: "image/png" },
    ]);
  });
  it("não afirma analisar uma imagem cujo original está ausente", async () => {
    mocks.get.mockResolvedValue({ id, name: "foto.jpg", content: "Texto OCR antigo" });
    const response = await handleAssistant(
      request({
        material_id: id,
        messages: [{ role: "user", content: "O que aparece aqui?" }],
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("Anexe a foto novamente");
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("não baixa imagens de materiais fora da seleção autorizada", async () => {
    mocks.list.mockResolvedValue([
      { id: "other-file", material_id: "other-material", original_name: "foto.jpg", size_bytes: 4 },
    ]);
    await handleAssistant(
      request({ material_id: id, messages: [{ role: "user", content: "Explique" }] }),
    );
    expect(mocks.download).not.toHaveBeenCalled();
  });
  it("transmite deltas e resultado completo pelo canal autenticado", async () => {
    async function* chunks() {
      yield "Explicação ";
      yield "de teste.";
    }
    mocks.stream.mockReturnValue({ textStream: chunks() });
    const req = request({ messages: [{ role: "user", content: "Explique SQL" }] });
    req.headers.set("accept", "application/x-ndjson");
    const response = await handleAssistant(req);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson");
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events.map((event) => event.type)).toEqual(["delta", "delta", "result"]);
    expect(events.at(-1).text).toBe("Explicação de teste.");
  });
  it("bloqueia transcrição sem autenticação e link de plataforma sem buscar a URL", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null } });
    expect((await handleAssistant(request({ action: "video_transcribe" }))).status).toBe(401);
    vi.stubEnv("VIDEO_SOURCE_HOSTS", "");
    const response = await handleAssistant(
      request({ action: "video_link", url: "https://www.youtube.com/watch?v=example" }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("autorizado");
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it.each(Object.keys(studyActions))(
    "envia contexto acadêmico do Repo para %s (provedor simulado; não valida geração real)",
    async (tool) => {
      mocks.profile.mockResolvedValue({
        academic: {
          identity: {
            institution: "Instituição de teste unitário",
            campus: "Centro",
            course: "Curso de teste",
            modality: "Presencial",
            phase: 2,
          },
          document: {
            source_url: null,
            checked_at: "2026-11-25T00:00:00Z",
            official: false,
            curriculum: { version: "CONTEXTO_CONTROLADO", subjects: [] },
          },
        },
      });
      await handleAssistant(request({ action: "generate", tool, material_id: id }));
      expect(mocks.profile).toHaveBeenCalledOnce();
      expect(mocks.stream).toHaveBeenCalledOnce();
      const context = mocks.stream.mock.calls[0]![0].messages[0].content;
      expect(context).toContain("CONTEXTO_CONTROLADO");
      expect(context).toContain('"phase":2');
      expect(context).toContain('"official":false');
    },
  );
  it("explica saldo esgotado retornado pelo provedor durante a geração", async () => {
    mocks.stream.mockImplementationOnce((options) => {
      options.onError({
        error: {
          statusCode: 429,
          data: { error: { code: "credit_balance_exhausted" } },
        },
      });
      return { text: Promise.resolve("") };
    });
    const response = await handleAssistant(
      request({ action: "generate", tool: "summary", material_id: id }),
    );
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("créditos de API");
  });
  it("recusa cota distribuída esgotada antes de chamar o modelo", async () => {
    mocks.reserve.mockRejectedValueOnce(new Error("USAGE_LIMIT"));
    expect(
      (await handleAssistant(request({ messages: [{ role: "user", content: "Oi" }] }))).status,
    ).toBe(429);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("informa falta de configuração e nunca fabrica resposta", async () => {
    vi.stubEnv("AI_API_KEY", "");
    expect(await assistantStatus().json()).toMatchObject({ configured: false });
    expect(
      (await handleAssistant(request({ action: "generate", tool: "summary", material_id: id })))
        .status,
    ).toBe(503);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("recusa token inválido antes de consultar materiais ou modelo", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect(
      (await handleAssistant(request({ messages: [{ role: "user", content: "Oi" }] }))).status,
    ).toBe(401);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("limita bytes do corpo antes de chamar o modelo", async () => {
    const response = await handleAssistant(
      request({ messages: [{ role: "user", content: "x".repeat(300001) }] }),
    );
    expect(response.status).toBe(413);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("aplica modo, nível e fonte verificada pelo repositório", async () => {
    const response = await handleAssistant(
      request({
        messages: [{ role: "user", content: "Explique" }],
        mode: "review",
        level: "simple",
        material_id: id,
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ sources: [{ id, name: "Biologia" }] });
    expect(mocks.stream.mock.calls[0]![0].instructions).toContain("Modo revisão");
    expect(mocks.stream.mock.calls[0]![0].instructions).toContain("Nível introdutório");
    expect(mocks.stream.mock.calls[0]![0].maxOutputTokens).toBe(4000);
  });
  it("orienta tutoria adaptativa sem perder o histórico nem cobrar chamadas extras", async () => {
    const messages = [
      { role: "user", content: "Como resolver 2x + 4 = 10?" },
      { role: "assistant", content: "Comece retirando 4 dos dois lados." },
      { role: "user", content: "Não entendi. Dê só a próxima pista, sem resolver." },
    ];
    await handleAssistant(request({ messages, mode: "teacher", level: "simple" }));
    const call = mocks.stream.mock.calls[0]![0];
    expect(call.instructions).toContain("Assistente IA");
    expect(call.instructions).toContain("mude a abordagem");
    expect(call.instructions).toContain("sem entregar a solução");
    expect(call.instructions).not.toContain("termine com uma pergunta de compreensão");
    expect(call.messages.slice(-3)).toEqual(messages);
    expect(mocks.stream).toHaveBeenCalledOnce();
    expect(mocks.reserve).toHaveBeenCalledOnce();
  });
  it("usa o bearer do usuário nas consultas com RLS e recusa material inacessível", async () => {
    mocks.get.mockResolvedValue(null);
    const response = await handleAssistant(
      request({ action: "generate", tool: "summary", material_id: id }),
    );
    expect(response.status).toBe(404);
    expect(mocks.client).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "public-key",
      expect.objectContaining({ global: { headers: { Authorization: "Bearer test-token" } } }),
    );
    expect(mocks.get).toHaveBeenCalledWith("materials", id);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("analisa conteúdo integral sem truncar silenciosamente documentos longos", async () => {
    mocks.get.mockResolvedValue({ name: "Longo", content: "x".repeat(60001) });
    expect(
      (await handleAssistant(request({ action: "generate", tool: "summary", material_id: id })))
        .status,
    ).toBe(400);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("retorna apenas saída gerada e validada", async () => {
    const response = await handleAssistant(
      request({ action: "generate", tool: "summary", material_id: id }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      output: { type: "text", title: "Resumo", content: "O núcleo contém DNA." },
    });
    expect(mocks.stream.mock.calls[0]![0].messages[0].content).toContain("O núcleo contém DNA.");
  });
  it("recusa conteúdo inválido sem salvar ou apresentar atividade falsa", async () => {
    mocks.stream.mockReturnValue({ text: Promise.resolve('{"type":"flashcards","cards":[]}') });
    expect(
      (await handleAssistant(request({ action: "generate", tool: "flashcards", material_id: id })))
        .status,
    ).toBe(502);
  });
  it("consulta progresso somente quando solicitado", async () => {
    const response = await handleAssistant(
      request({ messages: [{ role: "user", content: "O que revisar?" }], include_progress: true }),
    );
    expect(response.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith("flashcards");
    expect(mocks.list).toHaveBeenCalledWith("quiz_answers");
    expect(mocks.list).toHaveBeenCalledWith("study_sessions");
  });
  it("trata falha de autenticação e falha de leitura sem chamar modelo", async () => {
    mocks.getUser.mockRejectedValueOnce(new Error("network"));
    expect(
      (await handleAssistant(request({ messages: [{ role: "user", content: "Oi" }] }))).status,
    ).toBe(502);
    mocks.get.mockRejectedValueOnce(new Error("db"));
    expect(
      (await handleAssistant(request({ action: "generate", tool: "summary", material_id: id })))
        .status,
    ).toBe(502);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("resolve múltiplas fontes pelo Repo e retorna a lista deduplicada", async () => {
    const second = "22222222-2222-4222-8222-222222222222";
    mocks.get.mockImplementation(async (_table, key) => ({
      id: key,
      name: key === id ? "Biologia" : "Química",
      content: "Conteúdo",
    }));
    mocks.stream.mockReturnValue({ text: Promise.resolve("Compare [1] e [2].") });
    const response = await handleAssistant(
      request({
        messages: [{ role: "user", content: "Compare os documentos" }],
        material_id: id,
        material_ids: [id, second, second],
      }),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).sources).toEqual([
      { id, name: "Biologia" },
      { id: second, name: "Química" },
    ]);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(mocks.list).toHaveBeenCalledWith("material_files", expect.any(Object));
  });
  it("gera podcast com múltiplas fontes autorizadas, formato e foco", async () => {
    const second = "22222222-2222-4222-8222-222222222222";
    mocks.profile.mockResolvedValue({ course: "Informática para Internet" });
    mocks.get.mockImplementation(async (_table, key) => ({
      id: key,
      name: key === id ? "HTML" : "CSS",
      content: key === id ? "HTML organiza a estrutura." : "CSS define a apresentação.",
    }));
    const response = await handleAssistant(
      request({
        action: "generate",
        tool: "podcast",
        material_ids: [id, second, id],
        podcast_format: "debate",
        podcast_focus: "Compare estrutura e apresentação",
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    const call = mocks.stream.mock.calls[0]![0];
    expect(call.instructions).toContain("exclusivamente os materiais selecionados");
    expect(JSON.stringify(call.messages)).toContain("HTML organiza a estrutura.");
    expect(JSON.stringify(call.messages)).toContain("CSS define a apresentação.");
    expect(JSON.stringify(call.messages)).toContain("não crie falsa equivalência");
    expect(JSON.stringify(call.messages)).toContain("Compare estrutura e apresentação");
  });
  it("aceita flashcards como fonte de podcast sem exigir tema e valida a propriedade", async () => {
    mocks.profile.mockResolvedValue({ course: "Biotecnologia" });
    mocks.list.mockImplementation(async (table) =>
      table === "flashcards"
        ? [{ id, front: "Qual gás?", back: "Dióxido de carbono", reviews: [] }]
        : [],
    );
    const response = await handleAssistant(
      request({
        action: "generate",
        tool: "podcast",
        flashcard_ids: [id],
        podcast_format: "brief",
        reading_minutes: 1,
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.stream.mock.calls[0]![0].instructions).toContain(
      "exclusivamente os materiais selecionados",
    );
    expect(JSON.stringify(mocks.stream.mock.calls[0]![0].messages)).toContain("Dióxido de carbono");
    mocks.stream.mockClear();
    const denied = await handleAssistant(
      request({ action: "generate", tool: "podcast", flashcard_ids: [crypto.randomUUID()] }),
    );
    expect(denied.status).toBe(404);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("recusa fontes de podcast inacessíveis antes de chamar ou cobrar o provedor", async () => {
    mocks.profile.mockResolvedValue({ course: "Informática para Internet" });
    mocks.get.mockResolvedValue(null);
    const response = await handleAssistant(
      request({ action: "generate", tool: "podcast", material_ids: [id] }),
    );
    expect(response.status).toBe(404);
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
  it("recusa documento adicional inacessível e limite conjunto antes do provedor", async () => {
    mocks.get.mockResolvedValueOnce(null);
    const body = { messages: [{ role: "user", content: "Compare" }], material_ids: [id] };
    expect((await handleAssistant(request(body))).status).toBe(404);
    mocks.get.mockResolvedValue({ id, name: "Grande", content: "a".repeat(60001) });
    expect((await handleAssistant(request(body))).status).toBe(400);
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
  it("devolve somente citações literais existentes e inclui a checagem quadrática", async () => {
    mocks.stream.mockReturnValue({
      text: Promise.resolve("Explicação.\n> [1] O núcleo contém DNA."),
    });
    const response = await handleAssistant(
      request({
        material_id: id,
        messages: [{ role: "user", content: "Por que x² - 5x + 6 = 0 tem duas raízes?" }],
      }),
    );
    expect((await response.json()).sources[0].excerpt).toBe("O núcleo contém DNA.");
    expect(mocks.stream.mock.calls[0]![0].messages[0].content).toContain('"discriminant":1');
  });
  it("interrompe o provedor quando o leitor cancela a resposta e finaliza uma única reserva", async () => {
    let signal: AbortSignal;
    const finalize = vi.fn().mockResolvedValue(undefined);
    mocks.reserve.mockResolvedValueOnce(finalize);
    mocks.stream.mockImplementationOnce((options) => {
      signal = options.abortSignal;
      return {
        textStream: (async function* () {
          yield "Parte inicial";
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener("abort", () => resolve(), { once: true });
          });
        })(),
      };
    });
    const req = request({ messages: [{ role: "user", content: "Explique" }] });
    req.headers.set("accept", "application/x-ndjson");
    const response = await handleAssistant(req);
    const reader = response.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("Parte inicial");
    await reader.cancel();
    expect(signal!.aborted).toBe(true);
    await vi.waitFor(() => expect(finalize).toHaveBeenCalledOnce());
    expect(mocks.reserve).toHaveBeenCalledOnce();
  });
  it("transforma reset do provedor em erro do chat e finaliza o stream sem rejeição solta", async () => {
    mocks.stream.mockReturnValueOnce({
      textStream: (async function* () {
        yield "Parcial";
        throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
      })(),
    });
    const req = request({ messages: [{ role: "user", content: "Explique" }] });
    req.headers.set("accept", "application/x-ndjson");
    const response = await handleAssistant(req);
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events.map((event) => event.type)).toEqual(["delta", "error"]);
    expect(events[1].error).toContain("interrompida");
  });
});
