import { dayPeriod } from "@/lib/core/dates";
import { PLATFORM_UPDATE_AT, platformUpdateCountdown } from "@/lib/core/platform-update";
import {
  educationSchema,
  educationQuestions,
  educationScopeKey,
  manualEducationKey,
  visibleEducationMaterials,
  filterEducationReferences,
  selectedEducationCourse,
  educationAllowsCourse,
  schoolSubjects,
  schoolSubjectRows,
  visibleEducationSubjects,
} from "@/lib/core/education";
import { academicImportPlan, rankAcademicDocuments } from "@/lib/core/academic";
import {
  academicDiscoveryScore,
  academicEducationPriority,
  institutionalAcronyms,
  institutionalSearchForms,
} from "@/lib/core/academic-discovery";
import {
  academicKey,
  matchesAcademic,
  phaseSubjects,
  academicMaterial,
  academicContext,
  isOfficialAcademicUrl,
} from "@/lib/core/academic";
import { isPasswordRecoveryLink } from "@/lib/core/password-recovery";
import { buildAdaptivePlan } from "@/lib/core/adaptive-plan";
import {
  assistantProviderError,
  messageSourceId,
  messageSourcePosition,
} from "@/lib/core/assistant";
import { authErrorMessage, passwordResetError } from "@/lib/core/auth-errors";
import { describe, expect, it } from "vitest";

describe("descoberta acadêmica sem cadastro prévio", () => {
  it("dá prioridade apenas a técnico concomitante, ensino médio e fundamental", () => {
    for (const course of [
      "Técnico em Mecatrônica Concomitante",
      "Ensino Médio",
      "Ensino Fundamental",
    ])
      expect(academicEducationPriority(course)).toBe(20);
    for (const course of [
      "Técnico integrado ao ensino médio",
      "Técnico subsequente",
      "Técnico em Mecatrônica",
      "Bacharelado",
      "Licenciatura",
      "Tecnologia em Sistemas",
    ])
      expect(academicEducationPriority(course)).toBe(0);
    expect(academicDiscoveryScore("Técnico em Mecatrônica concomitante", {})).toBeGreaterThan(
      academicDiscoveryScore("Técnico em Mecatrônica integrado", {}),
    );
  });
  it("aceita sigla explícita em nome completo sem adivinhar abreviações oficiais", () => {
    expect(institutionalAcronyms("Instituto Federal do Rio Grande do Sul (IFRS)")).toEqual([
      "ifrs",
    ]);
    expect(institutionalAcronyms("UTFPR")).toEqual(["utfpr"]);
    expect(institutionalAcronyms("Universidade sem sigla informada")).toEqual([]);
  });
  it("prioriza nível técnico e o catálogo do câmpus diante de cursos superiores homônimos", () => {
    const identity = { course: "Técnico em Desenvolvimento de Sistemas", campus: "Canoas" };
    expect(
      academicDiscoveryScore("Curso Técnico em Desenvolvimento de Sistemas", identity),
    ).toBeGreaterThan(
      academicDiscoveryScore("Tecnologia em Análise e Desenvolvimento de Sistemas", identity),
    );
    expect(
      academicDiscoveryScore("https://estude.edu.br/cursos/unidade/canoas/", identity),
    ).toBeGreaterThan(
      academicDiscoveryScore("Tecnologia em Análise e Desenvolvimento de Sistemas", identity),
    );
  });
  it("usa busca pública declarada Plone ou Liferay sem executar scripts nem enviar tokens", () => {
    expect(
      institutionalSearchForms(
        '<form action="/@@search" method="get"><input name="SearchableText" type="search"><input name="p_auth" type="hidden" value="never-copy"></form>',
        "https://portal.edu.br/",
        "Computação",
      ),
    ).toEqual(["https://portal.edu.br/@@search?SearchableText=Computa%C3%A7%C3%A3o"]);
    expect(
      institutionalSearchForms(
        '<meta content="Liferay"><form action="/cursos"><input name="q" type="text" class="search-bar-keywords-input"></form>',
        "https://portal.edu.br/",
        "Mecatrônica",
      ),
    ).toEqual(["https://portal.edu.br/search?q=Mecatr%C3%B4nica"]);
  });
  it("não envia consultas para outro domínio, POST, javascript ou HTTP", () => {
    for (const action of ["https://other.edu.br/", "http://portal.edu.br/", "javascript:alert(1)"])
      expect(
        institutionalSearchForms(
          `<form action="${action}"><input name="q"></form>`,
          "https://portal.edu.br/",
          "curso",
        ),
      ).toEqual([]);
    expect(
      institutionalSearchForms(
        '<form action="/search" method="post"><input name="q"></form>',
        "https://portal.edu.br/",
        "curso",
      ),
    ).toEqual([]);
  });
});

describe("erros de autenticação", () => {
  it("distingue limite de envio de e-mails de limite de solicitações", () => {
    expect(authErrorMessage({ code: "over_email_send_rate_limit", message: "limit" })).toContain(
      "serviço de e-mail atingiu o limite",
    );
    expect(authErrorMessage(new Error("Email rate limit exceeded"))).toContain(
      "serviço de e-mail atingiu o limite",
    );
    expect(authErrorMessage({ code: "over_request_rate_limit" })).toContain("Muitas tentativas");
  });
  it("explica restrição do destinatário e mantém erros de credenciais", () => {
    expect(authErrorMessage({ code: "email_address_not_authorized" })).toContain(
      "ainda não está habilitado",
    );
    expect(authErrorMessage(new Error("Invalid login credentials"))).toBe(
      "E-mail ou senha incorretos.",
    );
  });
});

describe("erros do provedor de IA", () => {
  it("distingue saldo esgotado de limite temporário mesmo com HTTP 429", () => {
    expect(assistantProviderError(429, "credit_balance_exhausted")).toContain("créditos");
    expect(assistantProviderError(429, "insufficient_quota")).toContain("créditos");
    expect(assistantProviderError(429, "rate_limit_exceeded")).toContain("Aguarde");
  });
  it("explica chave inválida e modelo indisponível sem expor o erro bruto", () => {
    expect(assistantProviderError(401)).toContain("chave de API");
    expect(assistantProviderError(404)).toContain("modelo");
    expect(assistantProviderError(504)).toContain("demorou mais que o limite");
    expect(assistantProviderError(500)).toBe("O assistente está indisponível no momento.");
  });
});
import { buildPlan } from "@/lib/core/planner";
import { review } from "@/lib/core/srs";
import {
  elapsedMs,
  completeCycle,
  pauseTimer,
  resumeTimer,
  restoreTimer,
  sessionMinutes,
  startTimer,
  timerStorageKey,
} from "@/lib/core/pomodoro";
import { quizStats, streak, minutesInRange } from "@/lib/core/metrics";
import { parseBackup } from "@/lib/core/backup";
import { backupAdditions } from "@/lib/core/backup-additions";
import { validateFile, validateContent } from "@/lib/core/files";
import { QUESTIONS, selectPracticeQuestions } from "@/lib/core/questions";
import type { Task, StudySession } from "@/lib/core/types";
import {
  correctObjective,
  parseStudyOutput,
  progressContext,
  studyQuestionSchema,
} from "@/lib/core/study-tools";
import { generationRequestSchema, gradeRequestSchema } from "@/lib/core/assistant";
import { assistantRequestSchema } from "@/lib/core/assistant";
import { COURSES, findCourse, requireCourse, questionsForCourse } from "@/lib/core/courses";
import {
  COMMERCIAL_CONFIG,
  canUseStorage,
  individualPrice,
  institutionalQuote,
  institutionalMonthlyPrice,
  pilotStatus,
} from "@/lib/core/commercial";

describe("regras comerciais determinísticas", () => {
  it("preserva os valores mensais que já incluem o desconto", () => {
    expect(individualPrice("premium", "monthly")).toEqual({
      totalCents: 2990,
      installments: [2990],
      discountCents: 0,
    });
    expect(individualPrice("premium_plus", "monthly")).toEqual({
      totalCents: 4990,
      installments: [4990],
      discountCents: 0,
    });
    expect(individualPrice("free", "monthly")).toEqual({
      totalCents: 0,
      installments: [0],
      discountCents: 0,
    });
  });
  it("calcula os preços individuais anuais e preserva o total das parcelas", () => {
    expect(individualPrice("premium", "annual_installments")).toMatchObject({
      totalCents: 29_900,
      discountCents: 5_980,
    });
    expect(individualPrice("premium", "annual_upfront")).toMatchObject({
      totalCents: 28_405,
      discountCents: 7_475,
    });
    expect(individualPrice("premium_plus", "annual_upfront").totalCents).toBe(47_405);
    for (const plan of ["premium", "premium_plus"] as const)
      for (const period of ["annual_installments", "annual_upfront"] as const) {
        const quote = individualPrice(plan, period);
        expect(quote.installments.reduce((sum, value) => sum + value, 0)).toBe(quote.totalCents);
      }
  });

  it("aplica as faixas B2B e o desconto adicional somente quando elegível", () => {
    expect(institutionalMonthlyPrice("premium", 30)).toBe(2_490);
    expect(institutionalQuote("premium", 30, true)).toMatchObject({
      totalCents: 747_000,
      additionalDiscountCents: 0,
    });
    expect(institutionalQuote("premium", 40, true)).toMatchObject({
      totalCents: 946_200,
      additionalDiscountCents: 49_800,
    });
    expect(institutionalQuote("premium", 40, false)).toMatchObject({
      totalCents: 996_000,
      additionalDiscountCents: 0,
    });
    const quote = institutionalQuote("premium", 40, true);
    expect(quote.eligible && quote.installments.reduce((sum, value) => sum + value, 0)).toBe(
      946_200,
    );
    expect(institutionalQuote("premium", 24, true).eligible).toBe(false);
  });

  it("mantém limites de piloto, créditos e armazenamento no núcleo", () => {
    expect(COMMERCIAL_CONFIG.pilot.maxStudents).toBe(30);
    expect(pilotStatus("2026-01-01", new Date("2026-01-30T12:00:00Z")).active).toBe(true);
    expect(pilotStatus("2026-01-01", new Date("2026-02-01T00:00:00Z")).expired).toBe(true);
    expect(canUseStorage(900, 100, 1_000)).toBe(true);
    expect(canUseStorage(900, 101, 1_000)).toBe(false);
  });
});

describe("catálogo de cursos", () => {
  it("oferece exercícios específicos para cada curso sem misturar áreas", () => {
    for (const course of COURSES) {
      const pool = questionsForCourse(QUESTIONS, course.name);
      expect(pool.some((question) => question.topic !== "Técnicas de Estudo")).toBe(true);
      expect(
        pool.every(
          (question) =>
            question.topic === "Técnicas de Estudo" ||
            course.subjects.some((subject) => subject === question.topic),
        ),
      ).toBe(true);
    }
    expect(questionsForCourse(QUESTIONS, "Curso inexistente")).toEqual([]);
  });
  it("preserva os cursos técnicos e oferece contextos gerais", () => {
    expect(COURSES.map((course) => course.name)).toEqual([
      "Informática para Internet",
      "Agroecologia",
      "Biotecnologia",
      "Mecatrônica",
      "Ensino médio",
      "ENEM e vestibulares",
      "Ensino fundamental",
      "Outro curso",
    ]);
    for (const course of COURSES) expect(course.subjects.length).toBeGreaterThan(0);
  });
  it("reconhece o nome legado sem permitir cursos fora do catálogo", () => {
    expect(requireCourse("Técnico em Informática para Internet")).toBe("Informática para Internet");
    expect(findCourse("Medicina")).toBeUndefined();
    expect(() => requireCourse("")).toThrow();
    expect(() => requireCourse("Medicina")).toThrow();
  });
});

describe("validação do assistente", () => {
  it("aceita conversa e material dentro dos limites", () => {
    expect(
      assistantRequestSchema.safeParse({
        messages: [{ role: "user", content: " Explique SQL " }],
        material: { name: "Resumo", content: "SQL" },
      }).success,
    ).toBe(true);
  });
  it("rejeita estruturas inválidas e mensagens privilegiadas", () => {
    for (const raw of [
      null,
      [],
      { messages: {} },
      { messages: [null] },
      { messages: [{ role: "system", content: "x" }] },
      { messages: [{ role: "assistant", content: "x" }] },
      { messages: [{ role: "user", content: "   " }] },
    ]) {
      expect(assistantRequestSchema.safeParse(raw).success).toBe(false);
    }
  });
  it("rejeita conteúdo excessivo sem truncar silenciosamente", () => {
    const message = { role: "user", content: "x" };
    expect(assistantRequestSchema.safeParse({ messages: Array(13).fill(message) }).success).toBe(
      false,
    );
    expect(
      assistantRequestSchema.safeParse({ messages: [{ ...message, content: "x".repeat(4001) }] })
        .success,
    ).toBe(false);
    expect(
      assistantRequestSchema.safeParse({
        messages: [message],
        material: { name: "Resumo", content: "x".repeat(15001) },
      }).success,
    ).toBe(false);
  });
});

const task = (
  id: string,
  due: string,
  min: number,
  priority: 1 | 2 | 3 = 2,
  done = false,
): Task => ({
  id,
  subject_id: null,
  title: id,
  notes: "",
  due_date: due,
  duration_min: min,
  priority,
  done,
  completed_at: null,
});
// 2026-11-16 é uma segunda-feira
const MON = "2026-11-16";

describe("planejador determinístico", () => {
  it("respeita a disponibilidade diária e o prazo", () => {
    const r = buildPlan([task("a", "2026-11-17", 90)], [60, 60, 0, 0, 0, 0, 0], MON);
    expect(r.blocks).toEqual([
      { date: "2026-11-16", taskId: "a", title: "a", minutes: 60, late: false },
      { date: "2026-11-17", taskId: "a", title: "a", minutes: 30, late: false },
    ]);
    expect(r.unscheduled).toEqual([]);
  });
  it("prioriza prazo mais próximo e depois prioridade alta", () => {
    const r = buildPlan(
      [
        task("baixa", "2026-11-20", 30, 1),
        task("alta", "2026-11-20", 30, 3),
        task("cedo", "2026-11-16", 30, 1),
      ],
      [60, 60, 60, 60, 60, 0, 0],
      MON,
    );
    expect(r.blocks.filter((b) => b.date === MON).map((b) => b.taskId)).toEqual(["cedo", "alta"]);
  });
  it("informa o que não cabe até o prazo", () => {
    const r = buildPlan([task("x", MON, 120)], [45, 0, 0, 0, 0, 0, 0], MON);
    expect(r.unscheduled).toEqual([{ taskId: "x", title: "x", missingMinutes: 75 }]);
  });
  it("ignora concluídas e marca atrasadas para hoje", () => {
    const r = buildPlan(
      [task("feita", MON, 30, 2, true), task("atrasada", "2026-11-10", 30)],
      [60, 0, 0, 0, 0, 0, 0],
      MON,
    );
    expect(r.blocks).toEqual([
      { date: MON, taskId: "atrasada", title: "atrasada", minutes: 30, late: true },
    ]);
  });
  it("é determinístico", () => {
    const ts = [task("a", "2026-11-20", 50, 2), task("b", "2026-11-19", 70, 3)];
    expect(buildPlan(ts, [30, 30, 30, 30, 30, 30, 30], MON)).toEqual(
      buildPlan([...ts].reverse(), [30, 30, 30, 30, 30, 30, 30], MON),
    );
  });
});

describe("revisão espaçada", () => {
  const novo = { interval_days: 0, ease: 2.5, reps: 0 };
  it("errar volta em 1 dia e zera repetições", () => {
    expect(review({ interval_days: 10, ease: 2.5, reps: 4 }, 0, MON)).toEqual({
      interval_days: 1,
      ease: 2.3,
      reps: 0,
      due_date: "2026-11-17",
    });
  });
  it("bom: 1 dia, depois 6 dias, depois intervalo × facilidade", () => {
    const r1 = review(novo, 2, MON);
    expect(r1.interval_days).toBe(1);
    const r2 = review(r1, 2, MON);
    expect(r2.interval_days).toBe(6);
    expect(review(r2, 2, MON).interval_days).toBe(15);
  });
  it("nunca passa de 365 dias", () => {
    expect(review({ interval_days: 300, ease: 3, reps: 10 }, 3, MON).interval_days).toBe(365);
  });
});

describe("pomodoro por timestamps", () => {
  it("descarta estados locais inválidos sem quebrar a tela", () => {
    for (const raw of [null, "{", "null", "{}", '{"targetMin":-1}'])
      expect(restoreTimer(raw)).toBeNull();
    const timer = startTimer(
      { clientId: "c", label: "x", taskId: null, subjectId: null, targetMin: 25 },
      0,
    );
    expect(restoreTimer(JSON.stringify(timer))).toEqual(timer);
  });
  it("encerra na meta ao retornar à aba e permite continuar depois", () => {
    const timer = startTimer(
      { clientId: "c", label: "x", taskId: null, subjectId: null, targetMin: 25 },
      0,
    );
    const completed = completeCycle(timer, 120 * 60000);
    expect(sessionMinutes(completed, 120 * 60000)).toBe(25);
    expect(completed.runningSince).toBeNull();
    const resumed = resumeTimer(completed, 120 * 60000);
    expect(completeCycle(resumed, 125 * 60000)).toBe(resumed);
    expect(sessionMinutes(resumed, 125 * 60000)).toBe(30);
  });
  it("não conta o tempo pausado", () => {
    let s = startTimer(
      { clientId: "c", label: "x", taskId: null, subjectId: null, targetMin: 25 },
      0,
    );
    s = pauseTimer(s, 10 * 60000);
    s = resumeTimer(s, 30 * 60000);
    expect(elapsedMs(s, 35 * 60000)).toBe(15 * 60000);
    expect(sessionMinutes(s, 35 * 60000 + 59000)).toBe(15);
  });
  it("limita a sessão a 480 minutos", () => {
    const s = startTimer(
      { clientId: "c", label: "x", taskId: null, subjectId: null, targetMin: 25 },
      0,
    );
    expect(sessionMinutes(s, 1000 * 60000)).toBe(480);
  });
  it("separa o cronômetro local de cada conta", () => {
    expect(timerStorageKey("real", "usuario-a")).not.toBe(timerStorageKey("real", "usuario-b"));
    expect(timerStorageKey("real", "usuario-a")).not.toBe(timerStorageKey("demo", "usuario-a"));
  });
});

describe("métricas", () => {
  const ses = (day: string, minutes: number): StudySession => ({
    id: day + minutes,
    client_id: day,
    subject_id: null,
    task_id: null,
    title: "",
    started_at: new Date(`${day}T12:00:00`).toISOString(),
    ended_at: "",
    minutes,
  });
  it("resultado agregado dos exercícios soma corretamente", () => {
    const a = (topic: string, correct: boolean) => ({
      id: Math.random().toString(),
      question_id: "q",
      topic,
      correct,
      answered_at: "",
    });
    const r = quizStats([a("Redes", true), a("Redes", false), a("BD", true), a("BD", true)]);
    expect(r).toMatchObject({ correct: 3, total: 4, pct: 75 });
    expect(r.byTopic).toEqual([
      { topic: "BD", correct: 2, total: 2, pct: 100 },
      { topic: "Redes", correct: 1, total: 2, pct: 50 },
    ]);
  });
  it("sequência e minutos no intervalo", () => {
    const ss = [ses("2026-11-16", 30), ses("2026-11-15", 20), ses("2026-11-13", 10)];
    expect(streak(ss, "2026-11-16")).toBe(2);
    expect(minutesInRange(ss, "2026-11-14", "2026-11-16")).toBe(50);
  });
});

describe("backup JSON", () => {
  const base = {
    app: "studymind",
    version: 1,
    exported_at: "2026-11-14T00:00:00Z",
    profile: {
      display_name: "A",
      course: "B",
      objective: "",
      weekly_hours: 8,
      availability: [60, 60, 60, 60, 60, 0, 0],
    },
    subjects: [],
    tasks: [],
    sessions: [],
    flashcards: [],
    goals: [],
    materials: [],
    quiz_answers: [],
  };
  it("aceita um backup válido", () => {
    expect(parseBackup(JSON.stringify(base)).ok).toBe(true);
  });
  it("remapeia referências por tabela quando atividade e disciplina compartilham o ID antigo", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const parsed = parseBackup(
      JSON.stringify({
        ...base,
        subjects: [{ id, name: "Matemática", color: "indigo" }],
        tasks: [{ ...task(id, MON, 30), subject_id: id }],
      }),
    );
    if (!parsed.ok) throw new Error(parsed.error);
    let sequence = 0;
    const additions = backupAdditions(parsed.data, () => `novo-${++sequence}`);
    expect(additions.tasks?.[0]?.subject_id).toBe(additions.subjects?.[0]?.id);
    expect(additions.tasks?.[0]?.id).not.toBe(additions.subjects?.[0]?.id);
    expect(parsed.data.tasks[0]?.subject_id).toBe(id);
  });
  it("rejeita datas impossíveis, IDs duplicados e cartões órfãos", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const subject = { id, name: "SQL", color: "blue" };
    expect(parseBackup(JSON.stringify({ ...base, subjects: [subject, subject] })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...base, exported_at: "not-a-timestamp" })).ok).toBe(false);
    const card = {
      id,
      subject_id: id,
      front: "Q",
      back: "A",
      due_date: "2026-11-16",
      interval_days: 0,
      ease: 2.5,
      reps: 0,
    };
    expect(parseBackup(JSON.stringify({ ...base, flashcards: [card] })).ok).toBe(false);
    expect(
      parseBackup(
        JSON.stringify({
          ...base,
          subjects: [subject],
          flashcards: [{ ...card, due_date: "2026-02-31" }],
        }),
      ).ok,
    ).toBe(false);
  });
  it("rejeita JSON quebrado e app errado", () => {
    expect(parseBackup("{").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...base, app: "outro" })).ok).toBe(false);
  });
  it("rejeita referência a disciplina inexistente", () => {
    const t = {
      id: "11111111-1111-4111-8111-111111111111",
      subject_id: "22222222-2222-4222-8222-222222222222",
      title: "x",
      notes: "",
      due_date: "2026-11-20",
      duration_min: 30,
      priority: 2,
      done: false,
      completed_at: null,
    };
    expect(parseBackup(JSON.stringify({ ...base, tasks: [t] })).ok).toBe(false);
  });
});

describe("arquivos", () => {
  it("aceita txt/md até 1 MB e pdf até 10 MB", () => {
    expect(validateFile("a.txt", 1_000_000).ok).toBe(true);
    expect(validateFile("a.md", 1_000_001).ok).toBe(false);
    expect(validateFile("a.pdf", 10_000_000).ok).toBe(true);
    expect(validateFile("a.docx", 10).ok).toBe(true);
    expect(validateFile("a.pptx", 10_000_000).ok).toBe(true);
    expect(validateFile("a.docx", 10_000_001).ok).toBe(false);
    expect(validateFile("a.doc", 10).ok).toBe(false);
  });
  it("limita a 200 mil caracteres", () => {
    expect(validateContent("a".repeat(200_000))).toBeNull();
    expect(validateContent("a".repeat(200_001))).not.toBeNull();
  });
});

describe("banco de exercícios", () => {
  it("prioriza questões inéditas e depois as menos praticadas", () => {
    const pool = QUESTIONS.slice(0, 3);
    const answers = [
      { question_id: pool[0]!.id, answered_at: "2026-11-01" },
      { question_id: pool[0]!.id, answered_at: "2026-11-02" },
      { question_id: pool[1]!.id, answered_at: "2026-11-03" },
    ];
    expect(selectPracticeQuestions(pool, answers).map((q) => q.id)).toEqual([
      pool[2]!.id,
      pool[1]!.id,
      pool[0]!.id,
    ]);
    expect(selectPracticeQuestions(pool, answers, 1)).toEqual([pool[2]]);
  });
  it("usa a resposta mais recente para desempatar sem depender da ordem da entrada", () => {
    const pool = QUESTIONS.slice(0, 2);
    const answers = pool.flatMap((q, i) => [
      { question_id: q.id, answered_at: i ? "2026-11-02" : "2026-11-03" },
      { question_id: q.id, answered_at: "2026-11-01" },
    ]);
    expect(selectPracticeQuestions(pool, answers)[0]?.id).toBe(pool[1]!.id);
    expect(selectPracticeQuestions([...pool].reverse(), [...answers].reverse())).toEqual(
      selectPracticeQuestions(pool, answers),
    );
    expect(selectPracticeQuestions(pool, answers, -1)).toEqual([]);
  });
  it("tem mais que as 3 questões originais, ids únicos e gabarito válido", () => {
    expect(QUESTIONS.length).toBeGreaterThan(3);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) expect(q.correct).toBeLessThan(q.opts.length);
  });
});

describe("ferramentas de estudo com IA", () => {
  const objective = {
    type: "multiple_choice" as const,
    topic: "Biologia",
    question: "Qual estrutura?",
    options: ["Núcleo", "Membrana", "Ribossomo"],
    correct: 0,
    answer: "Núcleo",
    explanation: "O núcleo contém o material genético.",
  };
  it("valida gabaritos e alternativas antes de exibir questões", () => {
    expect(studyQuestionSchema.safeParse(objective).success).toBe(true);
    expect(studyQuestionSchema.safeParse({ ...objective, correct: 3 }).success).toBe(false);
    expect(studyQuestionSchema.safeParse({ ...objective, options: ["A", "A", "B"] }).success).toBe(
      false,
    );
    expect(
      studyQuestionSchema.safeParse({ ...objective, type: "true_false", options: ["Sim", "Não"] })
        .success,
    ).toBe(false);
    expect(
      studyQuestionSchema.safeParse({
        ...objective,
        type: "true_false",
        options: ["Verdadeiro", "Falso"],
      }).success,
    ).toBe(true);
  });
  it("corrige questões objetivas e separa discursivas", () => {
    expect(correctObjective(objective, 0)).toBe(true);
    expect(correctObjective(objective, 1)).toBe(false);
    expect(() => correctObjective(objective, -1)).toThrow();
    expect(
      correctObjective({ ...objective, type: "open", options: [], correct: null }, 0),
    ).toBeNull();
  });
  it("aceita JSON estruturado e rejeita saída inventada ou tipo diferente", () => {
    const output = { type: "flashcards", cards: [{ front: "O que é?", back: "Um conceito." }] };
    expect(parseStudyOutput("```json\n" + JSON.stringify(output) + "\n```", "flashcards")).toEqual(
      output,
    );
    expect(() => parseStudyOutput("O modelo não está configurado", "flashcards")).toThrow();
    expect(() => parseStudyOutput(JSON.stringify(output), "summary")).toThrow();
    expect(() => parseStudyOutput('{"type":"flashcards","cards":[]}', "flashcards")).toThrow();
  });
  it("exige uma origem e limita a quantidade solicitada", () => {
    const request = {
      action: "generate",
      tool: "quiz",
      material: { name: "Texto", content: "Biologia" },
      count: 10,
    };
    expect(generationRequestSchema.safeParse(request).success).toBe(true);
    expect(generationRequestSchema.safeParse({ ...request, material: null }).success).toBe(false);
    expect(generationRequestSchema.safeParse({ ...request, count: 21 }).success).toBe(false);
    expect(
      generationRequestSchema.safeParse({
        ...request,
        material: { name: "Texto", content: "x".repeat(15001) },
      }).success,
    ).toBe(false);
  });
  it("só permite avaliação discursiva com origem e resposta", () => {
    const request = {
      action: "grade",
      question: { ...objective, type: "open", options: [], correct: null },
      answer: "Núcleo",
      material_id: "11111111-1111-4111-8111-111111111111",
    };
    expect(gradeRequestSchema.safeParse(request).success).toBe(true);
    expect(gradeRequestSchema.safeParse({ ...request, question: objective }).success).toBe(false);
    expect(gradeRequestSchema.safeParse({ ...request, answer: " " }).success).toBe(false);
  });
  it("calcula contexto real de progresso sem alterar dados de entrada", () => {
    const answers = [
      { id: "1", question_id: "1", topic: "Redes", correct: false, answered_at: "2026-11-14" },
      { id: "2", question_id: "2", topic: "Redes", correct: true, answered_at: "2026-11-14" },
    ];
    const result = progressContext(
      [],
      answers,
      [
        {
          id: "s",
          client_id: "s",
          subject_id: null,
          task_id: null,
          title: "Estudo",
          started_at: "2026-11-14T12:00:00Z",
          ended_at: "2026-11-14T12:30:00Z",
          minutes: 30,
        },
      ],
      "2026-11-14",
    );
    expect(result).toMatchObject({
      questions_answered: 2,
      accuracy_percent: 50,
      study_minutes: 30,
      sessions: 1,
      reviews_pending: 0,
    });
    expect(result.topics[0]).toMatchObject({ topic: "Redes", pct: 50 });
    expect(progressContext([], [], [], "2026-11-14").questions_answered).toBe(0);
  });
});

describe("central de aprendizagem", () => {
  it("recomenda a partir dos registros sem depender da ordem das atividades", async () => {
    const { learningRecommendations } = await import("@/lib/core/learning");
    const tasks = [task("b", "2026-11-20", 30), task("a", MON, 30)];
    const before = structuredClone(tasks);
    expect(learningRecommendations(tasks, [], [], [], MON)[0]?.title).toBe("a");
    expect(learningRecommendations([...tasks].reverse(), [], [], [], MON)).toEqual(
      learningRecommendations(tasks, [], [], [], MON),
    );
    expect(tasks).toEqual(before);
    expect(learningRecommendations([], [], [], [], MON)[0]?.section).toBe("materiais");
  });
  it("não recomenda dificuldade sem pelo menos três respostas", async () => {
    const { learningRecommendations } = await import("@/lib/core/learning");
    const answer = { id: "1", question_id: "1", topic: "SQL", correct: false, answered_at: MON };
    expect(learningRecommendations([], [], [answer], [], MON)[0]?.section).toBe("materiais");
    expect(learningRecommendations([], [], [answer, answer, answer], [], MON)[0]?.title).toBe(
      "Praticar SQL",
    );
  });
});

describe("modos do tutor", () => {
  it("valida modos e níveis com padrões compatíveis", () => {
    const messages = [{ role: "user", content: "Explique SQL" }];
    expect(assistantRequestSchema.parse({ messages })).toMatchObject({
      mode: "teacher",
      level: "standard",
    });
    expect(assistantRequestSchema.safeParse({ messages, mode: "system" }).success).toBe(false);
    expect(assistantRequestSchema.safeParse({ messages, level: "arbitrário" }).success).toBe(false);
  });
});

// Planejamento adaptativo usa somente evidências registradas.
describe("plano adaptativo", () => {
  it("redistribui atrasadas e desconta minutos estudados sem alterar a atividade", () => {
    const original = task("late", "2026-11-15", 90);
    const session = {
      id: "s",
      client_id: "s",
      task_id: "late",
      subject_id: null,
      title: "",
      started_at: "2026-11-15T12:00:00Z",
      ended_at: "2026-11-15T12:30:00Z",
      minutes: 30,
    };
    const result = buildAdaptivePlan([original], [30, 30, 0, 0, 0, 0, 0], MON, [], [], [session]);
    expect(result.blocks.map((b) => b.minutes)).toEqual([30, 30]);
    expect(result.unscheduled).toEqual([]);
    expect(original.duration_min).toBe(90);
  });
  it("prioriza dificuldades com amostra mínima e mantém o resultado determinístico", () => {
    const tasks = [task("a", "2026-11-20", 30), task("b", "2026-11-20", 30)];
    const answers = Array.from({ length: 3 }, (_, i) => ({
      id: String(i),
      question_id: String(i),
      topic: tasks[1]!.title,
      correct: false,
      answered_at: MON,
    }));
    const run = (rows: typeof tasks) =>
      buildAdaptivePlan(rows, [30, 30, 0, 0, 0, 0, 0], MON, [], answers, []);
    expect(run(tasks).focus[0]!.task.id).toBe("b");
    expect(run(tasks)).toEqual(run([...tasks].reverse()));
    expect(
      buildAdaptivePlan(
        tasks,
        [30, 30, 0, 0, 0, 0, 0],
        MON,
        [],
        answers.slice(0, 2),
        [],
      ).evidence.every((r) => r.accuracy === null),
    ).toBe(true);
  });
});

import { availabilityError } from "@/lib/core/profile";
import { toISODate } from "@/lib/core/dates";
describe("regressões da avaliação completa", () => {
  it("mantém média antes da baixa fora do grupo de foco", () => {
    const rows = [
      { ...task("a", MON, 30), title: "Z alta", priority: 3 as const },
      { ...task("b", MON, 30), title: "Z média", priority: 2 as const },
      { ...task("c", MON, 30), title: "A baixa", priority: 1 as const },
    ];
    const result = buildAdaptivePlan(rows, [120, 120, 120, 120, 120, 120, 120], MON, [], [], []);
    expect(result.blocks.map((b) => b.taskId)).toEqual(["a", "b", "c"]);
    expect(
      buildAdaptivePlan([...rows].reverse(), [120, 120, 120, 120, 120, 120, 120], MON, [], [], []),
    ).toEqual(result);
  });
  it("desconta sessão no dia local inclusive perto da meia-noite", () => {
    const timestamp = new Date(2026, 10, 19, 22).toISOString();
    const day = toISODate(new Date(timestamp));
    const row = { ...task("night", day, 30) };
    const session: StudySession = {
      id: "s",
      client_id: "s",
      task_id: row.id,
      subject_id: null,
      title: "Noite",
      started_at: timestamp,
      ended_at: new Date(new Date(timestamp).getTime() + 1800000).toISOString(),
      minutes: 30,
    };
    expect(
      buildAdaptivePlan([row], [60, 60, 60, 60, 60, 60, 60], day, [], [], [session]).blocks,
    ).toEqual([]);
  });
  it("valida o total da disponibilidade antes de enviar ao servidor", () => {
    expect(availabilityError([960, 960, 960, 960, 960, 960, 960])).toContain("100 horas");
    expect(availabilityError([960, 960, 960, 960, 960, 960, 240])).toBeNull();
    expect(availabilityError([0, 0, 0, 0, 0, 0, 0])).toContain("30 minutos");
  });
});

import { fullBackupFixture } from "./fixtures/full-backup";
import { fullBackupSchema, fullBackupAdditions } from "@/lib/core/full-backup";
it("valida referências do backup completo e remapeia relações sem alterar a origem", async () => {
  const fixture = await fullBackupFixture();
  const before = structuredClone(fixture);
  const rows = fullBackupAdditions(fixture, "restored-owner", () => crypto.randomUUID());
  expect(rows.study_messages[0]!.conversation_id).toBe(rows.study_conversations[0]!.id);
  expect(rows.material_files[0]!.object_path).toBe(`restored-owner/${rows.material_files[0]!.id}`);
  expect(fixture).toEqual(before);
  const invalid = structuredClone(fixture);
  invalid.records.study_messages[0]!.conversation_id = crypto.randomUUID();
  expect(fullBackupSchema.safeParse(invalid).success).toBe(false);
  const missingFile = structuredClone(fixture);
  missingFile.files = [];
  expect(fullBackupSchema.safeParse(missingFile).success).toBe(false);
});

import { feedbackSchema } from "@/lib/core/feedback";
describe("feedback", () => {
  const valid = {
    name: " Ana Silva ",
    email: "Ana@gmail.com",
    category: "Sugestão",
    message: " Melhorar calendário ",
  };
  it("valida e normaliza o contato e a mensagem", () => {
    expect(feedbackSchema.parse(valid)).toEqual({
      ...valid,
      name: "Ana Silva",
      email: "ana@gmail.com",
      message: "Melhorar calendário",
    });
  });
  it("exige nome, Gmail, categoria e mensagem válidos", () => {
    for (const invalid of [
      { name: "" },
      { email: "email-invalido" },
      { email: "@gmail.com" },
      { category: "Outra" },
      { message: " " },
      { message: "a".repeat(5001) },
    ]) {
      expect(feedbackSchema.safeParse({ ...valid, ...invalid }).success).toBe(false);
    }
  });
});

// O cadastro do perfil e o passeio têm conclusões independentes.
describe("elegibilidade do tutorial", () => {
  it("exige perfil pronto e conta real, respeitando conclusão e perfis antigos", async () => {
    const { shouldShowTutorial } = await import("@/lib/core/tutorial");
    const { profileSchema } = await import("@/lib/core/local-validation");
    const profile = profileSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      display_name: "Ana",
      course: "",
      objective: "",
      weekly_hours: 8,
      availability: [60, 60, 60, 60, 60, 0, 0],
      onboarded: true,
    });
    expect(shouldShowTutorial(undefined, "real")).toBe(false);
    expect(shouldShowTutorial(profile, "real")).toBe(true);
    expect(shouldShowTutorial({ ...profile, onboarded: false }, "real")).toBe(false);
    expect(shouldShowTutorial({ ...profile, tutorial_completed: true }, "real")).toBe(false);
    expect(shouldShowTutorial(profile, "demo")).toBe(false);
    expect(profileSchema.parse({ ...profile, tutorial_completed: true }).tutorial_completed).toBe(
      true,
    );
  });
});

describe("posicionamento do tutorial", () => {
  it("centraliza as boas-vindas sem deslocar o cartão para fora da tela", async () => {
    const { tutorialLayout } = await import("@/lib/core/tutorial");
    const layout = tutorialLayout({ width: 390, height: 640 }, 309, null);
    expect(layout.left).toBe(16);
    expect(layout.top).toBe(165.5);
    expect(layout.width).toBe(358);
  });
  it("mantém o cartão na tela e fora dos alvos em celular, paisagem e desktop", async () => {
    const { tutorialLayout } = await import("@/lib/core/tutorial");
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 640 },
      { width: 667, height: 375 },
      { width: 1440, height: 900 },
    ]) {
      for (const target of [
        { left: 16, top: 32, width: 44, height: 44 },
        { left: 16, top: viewport.height - 76, width: 56, height: 44 },
        { left: 16, top: viewport.height / 2, width: 200, height: 44 },
      ]) {
        const layout = tutorialLayout(viewport, 340, target);
        const height = Math.min(340, layout.maxHeight);
        expect(layout.left).toBeGreaterThanOrEqual(16);
        expect(layout.top).toBeGreaterThanOrEqual(16);
        expect(layout.left + layout.width).toBeLessThanOrEqual(viewport.width - 16);
        expect(layout.top + height).toBeLessThanOrEqual(viewport.height - 16);
        expect(layout.maxHeight).toBeGreaterThan(0);
        expect(
          layout.left >= target.left + target.width ||
            layout.left + layout.width <= target.left ||
            layout.top >= target.top + target.height ||
            layout.top + height <= target.top,
        ).toBe(true);
      }
    }
  });
});

import { parsePreferences, preferenceChanges, defaultPreferences } from "@/lib/core/preferences";

describe("preferências da interface", () => {
  it("migra o toque antigo e valida as opções de som", () => {
    expect(parsePreferences({ color: "blue", sound: false })).toMatchObject({
      color: "blue",
      sound: false,
      soundStyle: "glass",
    });
    for (const soundStyle of ["glass", "classic", "bubble", "wood", "bell"]) {
      expect(parsePreferences({ soundStyle }).soundStyle).toBe(soundStyle);
    }
    expect(parsePreferences({ soundStyle: "invalid" })).toEqual(defaultPreferences);
    expect(
      preferenceChanges(defaultPreferences, { ...defaultPreferences, soundStyle: "bell" }),
    ).toEqual(["soundStyle"]);
  });
  it("começa em verde e preserva uma cor escolhida anteriormente", () => {
    expect(parsePreferences({}).color).toBe("green");
    expect(parsePreferences({ color: "violet" }).color).toBe("violet");
    expect(parsePreferences({ color: "black" }).color).toBe("black");
  });
  it("recupera configurações inválidas sem aplicar valores arbitrários", () => {
    expect(parsePreferences({ color: "invalid", font: "invalid" })).toEqual(defaultPreferences);
    expect(parsePreferences(null)).toEqual(defaultPreferences);
    expect(parsePreferences({ color: "rose" })).toEqual({ ...defaultPreferences, color: "rose" });
  });
  it("preserva a paleta antiga e usa a fonte padrão ao migrar o tamanho de texto", () => {
    expect(parsePreferences({ color: "rose", textSize: "xlarge", shape: "crisp" })).toEqual({
      ...defaultPreferences,
      color: "rose",
      shape: "crisp",
      font: "manrope",
    });
  });
  it("revisa somente alterações efetivas, sem modificar as preferências salvas", () => {
    const saved = { ...defaultPreferences };
    expect(preferenceChanges(saved, { ...saved, color: "blue", sound: false })).toEqual([
      "color",
      "sound",
    ]);
    expect(preferenceChanges(saved, { ...saved })).toEqual([]);
    expect(saved).toEqual(defaultPreferences);
  });
});

describe("validação de redefinição de senha", () => {
  it("exige comprimento mínimo e confirmação idêntica", () => {
    expect(passwordResetError("curta", "curta")).toContain("8 caracteres");
    expect(passwordResetError("senha-segura", "outra-senha")).toContain("não coincidem");
    expect(passwordResetError("senha-segura", "senha-segura")).toBeNull();
  });
  it("explica links expirados e reutilização da senha", () => {
    expect(authErrorMessage({ code: "otp_expired" })).toContain("Solicite um novo link");
    expect(authErrorMessage({ code: "same_password" })).toContain("diferente");
  });
});

describe("identificação do link de recuperação", () => {
  it("identifica recovery na consulta ou fragmento sem confundir outros acessos", () => {
    expect(isPasswordRecoveryLink("", "#access_token=token&type=recovery")).toBe(true);
    expect(isPasswordRecoveryLink("?type=recovery", "")).toBe(true);
    expect(isPasswordRecoveryLink("", "#type=signup")).toBe(false);
    expect(isPasswordRecoveryLink("?next=recovery", "#access_token=token")).toBe(false);
    expect(isPasswordRecoveryLink("", "")).toBe(false);
  });
});

import { learningRewards, matchingPairs, materialReviewTasks } from "@/lib/core/engagement";
import { selectAdaptiveQuestions } from "@/lib/core/questions";

describe("estudo integrado e conquistas", () => {
  it("limita XP de tempo por dia e não duplica o mesmo client_id", () => {
    const s = {
      id: "s",
      client_id: "one",
      subject_id: null,
      task_id: null,
      title: "Estudo",
      started_at: "2026-11-25T12:00:00Z",
      ended_at: "2026-11-25T14:00:00Z",
      minutes: 120,
    };
    const answer = {
      id: "a",
      question_id: "q",
      topic: "SQL",
      correct: true,
      answered_at: s.started_at,
    };
    const result = learningRewards([s, s], [answer, answer], "2026-11-25");
    expect(result.xp).toBe(65);
    expect(result.level).toBe(1);
    expect(result.challenge.progress).toBe(1);
    expect(learningRewards([], [], "2026-11-25").xp).toBe(0);
  });
  it("agenda revisões reais e permite retomar um lote parcialmente salvo", () => {
    const material = {
      id: "m",
      name: "Biologia",
      content: "DNA",
      kind: "txt" as const,
      subject_id: "s",
    };
    const tasks = materialReviewTasks(material, "2026-11-25", []);
    expect(tasks.map((t) => t.due_date)).toEqual(["2026-11-26", "2026-12-02", "2026-12-25"]);
    expect(tasks.every((t) => t.subject_id === "s")).toBe(true);
    expect(
      materialReviewTasks(material, "2026-11-25", [{ ...tasks[0]!, id: "task" }]),
    ).toHaveLength(2);
  });
  it("evita pares ambíguos e preserva cartões originais", () => {
    const card = {
      id: "a",
      subject_id: null,
      front: "DNA?",
      back: "Material genético",
      due_date: "2026-11-25",
      interval_days: 0,
      ease: 2.5,
      reps: 0,
    };
    const cards = [
      card,
      { ...card, id: "b", front: "dna?" },
      { ...card, id: "c", front: "Outro?" },
    ];
    expect(matchingPairs(cards)).toEqual([card]);
    expect(cards).toHaveLength(3);
  });
  it("adapta a seleção às dificuldades só com evidência suficiente", () => {
    const question = (id: string, topic: string) => ({
      id,
      topic,
      q: "Pergunta",
      opts: ["A", "B"],
      correct: 0,
      why: "Explicação",
    });
    const pool = [question("a", "Fácil"), question("b", "Difícil")];
    const answers = Array.from({ length: 3 }, (_, i) => ({
      id: String(i),
      question_id: "b",
      topic: "Difícil",
      correct: false,
      answered_at: "2026-11-25T12:00:00Z",
    }));
    expect(selectAdaptiveQuestions(pool, answers, 1)[0]?.id).toBe("b");
    expect(selectAdaptiveQuestions(pool, answers.slice(0, 2), 1)[0]?.id).toBe("a");
  });
});

it("mantém identidade e ordem das fontes mesmo ao transbordar o sufixo UUID", () => {
  const message = "11111111-1111-4111-8111-ffffffffffff";
  const ids = [0, 1, 2, 3, 4].map((i) => messageSourceId(message, i));
  expect(new Set(ids).size).toBe(5);
  expect(ids[0]).toBe(message);
  expect(ids.map((id) => messageSourcePosition(id, message))).toEqual([0, 1, 2, 3, 4]);
});

import {
  quadraticFacts,
  verifiedQuotes,
  normalizeMathDelimiters,
  estimatedReadingMinutes,
} from "@/lib/core/tutoring";
import { examSprint, examSprintTasks, errorNotebook } from "@/lib/core/study-path";
import { timerDurationError } from "@/lib/core/pomodoro";
import { formatCount } from "@/lib/core/dates";

describe("melhorias do relatório de experiência", () => {
  it("verifica os três casos de raízes sem generalizar a parábola", () => {
    const examples = [
      ["Por que x² − 5x + 6 = 0 tem duas raízes?", 1, [2, 3]],
      ["E se x² + 1 = 0?", -4, []],
      ["Resolva x^2 - 6x + 9 = 0", 0, [3]],
    ] as const;
    for (const [question, discriminant, roots] of examples) {
      const [fact] = quadraticFacts(question);
      expect(fact?.discriminant).toBe(discriminant);
      expect(fact?.roots).toEqual(roots);
      for (const x of fact!.roots) expect(fact!.a * x * x + fact!.b * x + fact!.c).toBeCloseTo(0);
    }
    expect(quadraticFacts("x + 1 = 0")).toEqual([]);
    expect(quadraticFacts("1.5x²+1=0")).toEqual([]);
  });
  it("não declara verificáveis trechos inventados ou atribuídos à fonte errada", () => {
    const docs = [
      { content: "O oxigênio liberado vem da água." },
      { content: "O núcleo contém DNA." },
    ];
    expect(
      verifiedQuotes(
        "> [1] O oxigênio liberado vem da água.\n> [2] O oxigênio vem do gás carbônico.",
        docs,
      ),
    ).toEqual([docs[0]!.content, ""]);
    expect(verifiedQuotes("> [2] O oxigênio liberado vem da água.", docs)).toEqual(["", ""]);
  });
  it("normaliza fórmulas sem modificar exemplos de código", () => {
    const text = "Use \\(x^2\\) e \\[x=2\\]. Código: `\\(x\\)`\n```js\n\\[codigo\\]\n```";
    const output = normalizeMathDelimiters(text);
    expect(output).toContain("$x^2$");
    expect(output).toContain("$$\nx=2\n$$");
    expect(output).toContain("`\\(x\\)`");
    expect(output).toContain("\\[codigo\\]");
    expect(estimatedReadingMinutes("a ".repeat(181))).toBe(2);
    expect(formatCount(1, "dia", "dias")).toBe("1 dia");
  });
  it("respeita o orçamento da revisão e vincula as etapas ao material", () => {
    for (const minutes of [15, 40, 180]) {
      const steps = examSprint(minutes);
      expect(steps.reduce((sum, step) => sum + step.minutes, 0)).toBe(minutes);
      expect(steps.every((step) => step.minutes >= 5)).toBe(true);
    }
    expect(() => examSprint(0)).toThrow();
    const tasks = examSprintTasks(
      { id: "m", subject_id: "s", name: "Aula", kind: "md", content: "Conteúdo" },
      40,
      "2026-11-26",
    );
    expect(tasks).toHaveLength(3);
    expect(
      tasks.every(
        (t) => t.subject_id === "s" && t.notes.includes("m") && t.due_date === "2026-11-26",
      ),
    ).toBe(true);
  });
  it("reconstrói erros e reconhece um acerto posterior sem inventar respostas antigas", () => {
    const base = { question_id: "mat-4", topic: "Matemática" };
    const wrong = { ...base, id: "1", correct: false, answered_at: "2026-11-24T12:00:00Z" };
    const right = { ...base, id: "2", correct: true, answered_at: "2026-11-25T12:00:00Z" };
    const [item] = errorNotebook([wrong, right], QUESTIONS, [], [], [], []);
    expect(item?.latestCorrect).toBe(true);
    expect(item?.mistakes).toBe(1);
    expect(item?.lastAnswer).toBeNull();
    expect(item?.question.answer).toBe("−5");
    expect(errorNotebook([right], QUESTIONS, [], [], [], [])).toEqual([]);
    expect(timerDurationError(1)).not.toBeNull();
    expect(timerDurationError(5)).toBeNull();
    expect(
      feedbackSchema.safeParse({
        name: "Ana Silva",
        email: "ana@example.com",
        category: "Sugestão",
        message: "Melhorar o aplicativo",
      }).success,
    ).toBe(true);
  });
});

import { planningScenario } from "@/lib/core/planner";
it("simula capacidade por data sem alterar semanas seguintes ou disponibilidade original", () => {
  const task = {
    id: "scenario-task",
    title: "Estudo",
    notes: "",
    subject_id: null,
    due_date: "2026-12-02",
    duration_min: 120,
    priority: 2 as const,
    done: false,
    completed_at: null,
  };
  const availability = [60, 60, 60, 60, 60, 60, 60];
  const scenario = planningScenario("2026-11-25", 2, 20);
  const plan = buildAdaptivePlan([task], availability, "2026-11-25", [], [], [], 8, 15, scenario);
  expect(plan.blocks.every((b) => b.date >= "2026-11-27")).toBe(true);
  expect(availability).toEqual([60, 60, 60, 60, 60, 60, 60]);
  expect(scenario["2026-12-02"]).toBeUndefined();
  expect(planningScenario("2026-11-25", 0, 20)["2026-11-25"]).toBe(20);
});

import { citationDetails, citationTitle } from "@/lib/core/assistant";
it("preserva a ordem bibliográfica independentemente dos IDs novos de uma restauração", () => {
  const message = "11111111-1111-4111-8111-111111111111";
  const label = citationTitle("Aula de biologia", 1);
  expect(citationDetails(label, "22222222-2222-4222-8222-222222222222", message)).toEqual({
    name: "Aula de biologia",
    position: 1,
  });
  expect(citationDetails("Fonte antiga", messageSourceId(message, 2), message).position).toBe(2);
});

describe("personalização acadêmica por PPC", () => {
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
      {
        code: "AUT",
        name: "Automação",
        phase: 2,
        hours: null,
        syllabus: "",
        contents: [],
        objectives: [],
        competencies: [],
        bibliography: [],
        prerequisites: [],
        evidence: "Automação, segunda fase",
      },
    ],
  };
  it("distingue instituições, cursos semelhantes, câmpus e modalidades", () => {
    expect(matchesAcademic(identity, curriculum)).toBe(true);
    for (const patch of [
      { institution: "Outra universidade" },
      { campus: "Florianópolis" },
      { course: "Engenharia Mecatrônica" },
      { modality: "Integrado" },
    ])
      expect(matchesAcademic({ ...identity, ...patch }, curriculum)).toBe(false);
    expect(academicKey({ ...identity, campus: "LAGES" })).toBe(academicKey(identity));
  });
  it("seleciona disciplinas por fase sem alterar a matriz nem inventar carga horária", () => {
    const document = {
      id: "ppc",
      identity_key: academicKey(identity),
      source_url: "https://www.ifsc.edu.br/ppc.pdf",
      official: true,
      checked_at: "2026-11-25",
      expires_at: "2026-12-25",
      curriculum,
    };
    const p = { identity, document };
    expect(phaseSubjects(p).map((s) => s.name)).toEqual(["Matemática"]);
    expect(phaseSubjects({ ...p, identity: { ...identity, phase: 2 } })[0]?.hours).toBeNull();
    expect(academicMaterial(p, curriculum.subjects[0]!)).toContain(document.source_url);
    expect(academicContext(p)).toContain("2025");
    expect(curriculum.subjects).toHaveLength(2);
  });
  it("rejeita links não oficiais, credenciais, portas e protocolos perigosos", () => {
    expect(isOfficialAcademicUrl("https://www.ifsc.edu.br/ppc.pdf")).toBe(true);
    for (const url of [
      "http://www.ifsc.edu.br/a",
      "https://ifsc.edu.br.attacker.example/a",
      "file:///etc/passwd",
      "https://user:pass@ifsc.edu.br/a",
      "https://ifsc.edu.br:444/a",
      "https://127.0.0.1/a",
    ])
      expect(isOfficialAcademicUrl(url)).toBe(false);
    expect(isOfficialAcademicUrl("https://university.example/ppc", ["university.example"])).toBe(
      true,
    );
  });
});

it("prioriza a versão aplicável ao ingresso e importa sem duplicar nem remover histórico", () => {
  const identity = {
    institution: "Universidade B",
    campus: "B",
    course: "Curso B",
    modality: "Presencial",
    phase: 1,
    entry_year: 2024,
  };
  const document = {
    id: "ppc",
    identity_key: academicKey(identity),
    source_url: "https://example.edu.br/ppc.pdf",
    official: true,
    checked_at: "2026-11-25",
    expires_at: "2026-12-25",
    curriculum: {
      institution: identity.institution,
      campus: identity.campus,
      course: identity.course,
      modality: identity.modality,
      version: "2023",
      effective_from: 2023,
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
          evidence: "Matemática fase 1, 60 horas",
        },
      ],
    },
  };
  const newer = {
    ...document,
    id: "new",
    curriculum: { ...document.curriculum, version: "2025", effective_from: 2025 },
  };
  expect(rankAcademicDocuments([newer, document], identity.entry_year).map((d) => d.id)).toEqual([
    "ppc",
    "new",
  ]);
  const historical = [{ id: "history", name: "Disciplina anterior", color: "blue" }];
  let n = 0;
  const additions = academicImportPlan({ identity, document }, historical, [], () => String(++n));
  expect(additions.subjects).toHaveLength(1);
  expect(additions.materials).toHaveLength(1);
  expect(
    academicImportPlan(
      { identity, document },
      [...historical, ...additions.subjects],
      additions.materials,
      () => String(++n),
    ),
  ).toEqual({ subjects: [], materials: [] });
  expect(historical).toHaveLength(1);
});

it("identifica disciplinas por currículo e prioriza sugestões dependentes da instituição", async () => {
  const { academicRows, academicSuggestions } = await import("@/lib/core/academic-import");
  const identity = {
    institution: "Universidade A",
    campus: "A",
    course: "Curso A",
    modality: "Presencial",
    phase: 1,
  };
  const document = {
    id: "doc",
    identity_key: "key",
    source_url: "https://a.edu.br/ppc",
    official: true,
    checked_at: "2026-11-25",
    expires_at: "2026-12-25",
    curriculum: {
      ...identity,
      version: "1",
      effective_from: 2020,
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
          evidence: "Matemática: fase 1",
        },
      ],
    },
  };
  const other = {
    ...document,
    curriculum: { ...document.curriculum, institution: "Universidade B", campus: "B" },
  };
  expect(academicSuggestions([document, other], identity, "campus")).toEqual(["A"]);
  const first = academicRows("owner", { identity, document }),
    second = academicRows("owner", {
      identity: { ...identity, institution: "Universidade B", campus: "B" },
      document: other,
    });
  expect(first.subjects[0]!.id).not.toBe(second.subjects[0]!.id);
  expect(academicRows("owner", { identity, document })).toEqual(first);
});

it("planeja conteúdo da fase atual dentro da disponibilidade e considera as sessões registradas", async () => {
  const { academicRows, academicStudyNeeds } = await import("@/lib/core/academic-import");
  const { buildAdaptivePlan } = await import("@/lib/core/adaptive-plan");
  const identity = {
    institution: "Universidade de teste",
    campus: "A",
    course: "Curso A",
    modality: "Presencial",
    phase: 1,
  };
  const subject = (code: string, hours: number) => ({
    code,
    name: code,
    phase: 1,
    hours,
    syllabus: "Conteúdo oficial",
    contents: ["Conteúdo"],
    objectives: [],
    competencies: [],
    bibliography: [],
    prerequisites: [],
    evidence: "Disciplina da primeira fase",
  });
  const document = {
    id: "doc",
    identity_key: "key",
    source_url: "https://example.edu.br/ppc",
    official: true,
    checked_at: "2026-11-25",
    expires_at: "2026-12-25",
    curriculum: {
      ...identity,
      version: "1",
      effective_from: 2020,
      subjects: [subject("MAT", 120), subject("FIS", 60)],
    },
  };
  const academic = { identity, document },
    rows = academicRows("owner", academic);
  const plan = buildAdaptivePlan(
    [],
    [60, 60, 60, 60, 60, 0, 0],
    "2026-11-23",
    rows.subjects,
    [],
    [],
    7,
    15,
    {},
    academic,
  );
  expect(plan.blocks.length).toBeGreaterThan(0);
  expect(plan.blocks.reduce((n, b) => n + b.minutes, 0)).toBeLessThanOrEqual(300);
  expect(plan.blocks.every((b) => b.title.startsWith("Estudo sugerido do PPC:"))).toBe(true);
  const before = academicStudyNeeds(academic, rows.subjects, [], 300);
  const sessions = [
    {
      id: "session",
      client_id: "client",
      subject_id: rows.subjects[0]!.id,
      task_id: null,
      title: "MAT",
      started_at: "2026-11-22T10:00:00Z",
      ended_at: "2026-11-22T11:00:00Z",
      minutes: 6000,
    },
  ];
  const after = academicStudyNeeds(academic, rows.subjects, sessions, 300);
  expect(after[0]!.minutes).toBeLessThan(before[0]!.minutes);
});

it("não transforma a menção a um curso semelhante em identidade oficial do PPC", async () => {
  const { extractLabelledCurriculum } = await import("@/lib/core/academic-extract");
  const text =
    "IFSC Campus: Lages\nNome do curso: Curso Técnico em Eletromecânica\nForma de oferta: Concomitante\nEste curso compartilha unidades com Técnico em Mecatrônica.\nUnidade Curricular: Matemática CH*: 60 horas Semestre: I\nConhecimentos: Álgebra\nHabilidades: Calcular";
  expect(
    extractLabelledCurriculum(text, {
      institution: "IFSC",
      campus: "Lages",
      course: "Técnico em Mecatrônica",
      modality: "Concomitante",
      phase: 1,
    }),
  ).toBeNull();
  expect(
    extractLabelledCurriculum(text, {
      institution: "IFSC",
      campus: "Lages",
      course: "Técnico em Eletromecânica",
      modality: "Concomitante",
      phase: 1,
    })?.course,
  ).toBe("Técnico em Eletromecânica");
  expect(
    extractLabelledCurriculum(text, {
      institution: "IFSC",
      campus: "Florianópolis",
      course: "Técnico em Eletromecânica",
      modality: "Concomitante",
      phase: 1,
    }),
  ).toBeNull();
});

// Workspace rules remain independent of React and persistence.
import {
  libraryMaterials,
  reviewWithHistory,
  studyProgress,
  wrongQuestionIds,
} from "@/lib/core/study-workspace";
import {
  parseTranscript,
  transcriptText,
  validateSummaryTimestamps,
  videoSourceUrl,
} from "@/lib/core/video";

describe("biblioteca, revisão e transcrições", () => {
  it("preserva os tempos SRT e remove tags das legendas", () => {
    const segments = parseTranscript(
      "1\n00:00:02,500 --> 00:00:06,000\n<b>SQL</b> consulta dados.\n\n2\n00:00:07,000 --> 00:00:10,000\nWHERE filtra registros.",
    );
    expect(segments[0]).toEqual({ start: 2.5, end: 6, text: "SQL consulta dados." });
    expect(transcriptText(segments)).toContain("[00:00:07] WHERE");
  });
  it("importa WebVTT com identificador e configurações de cue", () => {
    expect(
      transcriptText(
        parseTranscript("WEBVTT\n\nintro\n00:01.000 --> 00:04.000 align:start\nIntrodução"),
      ),
    ).toBe("[00:00:01] Introdução");
  });
  it("não inventa tempos para texto simples", () => {
    expect(transcriptText(parseTranscript("Uma aula sem tempos."))).toBe("Uma aula sem tempos.");
  });
  it("recusa legendas com tempos inválidos ou fora de ordem", () => {
    expect(() => parseTranscript("00:00:09 --> 00:00:01\nInválida")).toThrow();
    expect(() => parseTranscript("00:00:09 --> 00:00:12\nA\n\n00:00:01 --> 00:00:03\nB")).toThrow();
    expect(() => parseTranscript("errado --> errado\nA")).toThrow();
  });
  it("limita a transcrição e rejeita conteúdo vazio", () => {
    expect(() => parseTranscript(" ")).toThrow();
    expect(parseTranscript("a".repeat(200000))[0]!.text).toHaveLength(200000);
    expect(() => parseTranscript("a".repeat(200001))).toThrow();
  });
  it("rejeita tempos inventados em resumos", () => {
    expect(() => validateSummaryTimestamps("[00:00:15] assunto", "[00:00:02] assunto")).toThrow();
    expect(() =>
      validateSummaryTimestamps("[00:00:02] assunto", "[00:00:02] assunto"),
    ).not.toThrow();
    expect(() => validateSummaryTimestamps("[00:00:02] assunto", "sem tempos")).toThrow();
  });
  it("somente aceita links HTTPS sem credenciais", () => {
    expect(videoSourceUrl("")).toBeNull();
    expect(videoSourceUrl("https://example.com/aula")).toBe("https://example.com/aula");
    expect(() => videoSourceUrl("javascript:alert(1)")).toThrow();
    expect(() => videoSourceUrl("https://user:secret@example.com/")).toThrow();
  });
  it("mantém somente os erros ainda não corrigidos pela resposta mais recente", () => {
    const answers = [
      { id: "a", question_id: "q", topic: "SQL", correct: false, answered_at: "2026-11-01" },
      { id: "b", question_id: "q", topic: "SQL", correct: true, answered_at: "2026-11-02" },
      { id: "c", question_id: "r", topic: "SQL", correct: false, answered_at: "2026-11-02" },
    ];
    expect([...wrongQuestionIds(answers.reverse())]).toEqual(["r"]);
  });
  it("combina filtros e ordena a biblioteca pelos arquivos recentes", () => {
    const a = {
      id: "a",
      name: "SQL",
      kind: "md" as const,
      content: "consultas",
      folder: "Aulas",
      favorite: true,
      subject_id: "s",
      updated_at: "2026-11-01",
    };
    const b = { ...a, id: "b", updated_at: "2026-11-02" };
    expect(
      libraryMaterials([a, b, { ...a, id: "c", favorite: false }], {
        query: " CONSULTAS ",
        subject: "s",
        folder: "Aulas",
        favorites: true,
      }).map((m) => m.id),
    ).toEqual(["b", "a"]);
  });
  it("guarda até 200 revisões e conserva o agendamento SRS", () => {
    const card = {
      id: "c",
      subject_id: null,
      front: "Q",
      back: "A",
      due_date: "2026-11-27",
      interval_days: 0,
      ease: 2.5,
      reps: 0,
      reviews: Array.from({ length: 200 }, () => ({ grade: 2 as const, on: "2026-11-26" })),
    };
    const patch = reviewWithHistory(card, 0, "2026-11-27");
    expect(patch.reviews).toHaveLength(200);
    expect(patch.reviews?.at(-1)).toEqual({ grade: 0, on: "2026-11-27" });
    expect(patch.due_date).toBe("2026-11-28");
    expect(card.reviews.at(-1)?.grade).toBe(2);
  });
  it("limita o progresso ao intervalo válido", () => {
    expect(studyProgress(2, 3)).toBe(67);
    expect(studyProgress(20, 10)).toBe(100);
    expect(studyProgress(0, 0)).toBe(0);
  });
});
import { authBuckets, authAttemptAllowed } from "@/lib/core/auth-limits";
import { mediaChunkRange, offsetTranscript, MAX_LESSON_BYTES, lessonMime } from "@/lib/core/video";

it("identifica o tipo de vídeo ou áudio pela extensão sem aceitar arquivos executáveis", () => {
  expect(lessonMime("AULA.MP4")).toBe("video/mp4");
  expect(lessonMime("áudio.flac")).toBe("audio/flac");
  expect(lessonMime("aula.m4a")).toBe("audio/mp4");
  expect(lessonMime("aula.mp4.exe")).toBeNull();
  expect(lessonMime("aula")).toBeNull();
});
import { sourceWindows, sourceWindow, restoredSourceRange } from "@/lib/core/source-window";

describe("limites individuais, mídia segmentada e fontes parciais", () => {
  it("não cria um balde global de autenticação", () => {
    expect(authBuckets("a")).toEqual([{ key: "account:a", limit: 15 }]);
    expect(authBuckets("b", "origin")).toEqual([
      { key: "account:b", limit: 15 },
      { key: "source:origin", limit: 80 },
    ]);
    expect(authAttemptAllowed(14, 15)).toBe(true);
    expect(authAttemptAllowed(15, 15)).toBe(false);
  });
  it("particiona upload sem ultrapassar o arquivo e desloca tempos reais", () => {
    expect(mediaChunkRange(0, MAX_LESSON_BYTES)).toEqual({ start: 0, end: 2 * 1024 * 1024 });
    expect(mediaChunkRange(100, 105)).toEqual({ start: 100, end: 105 });
    expect(() => mediaChunkRange(0, MAX_LESSON_BYTES + 1)).toThrow();
    expect(offsetTranscript([{ start: 2, end: 3, text: "Fala" }], 120, 20)).toEqual([
      { start: 122, end: 123, text: "Fala" },
    ]);
    expect(() => offsetTranscript([{ start: 2, end: 40, text: "Fala" }], 120, 20)).toThrow();
    expect(() => offsetTranscript([{ start: 0, end: null, text: "Sem tempo" }], 0, 20)).toThrow();
  });
  it("preserva cobertura exata por partes e recusa intervalos inválidos", () => {
    const text = "a".repeat(50000) + "[00:02:00] Aula" + "b".repeat(50000);
    const windows = sourceWindows(text);
    expect(windows.map((window) => sourceWindow(text, window)).join("")).toBe(text);
    expect(windows[1]!.label).toContain("[00:02:00]");
    expect(() => sourceWindow(text, { start: 0, end: 60001 })).toThrow();
    expect(restoredSourceRange({ start: 0, end: 50000 })).toEqual({ start: 0, end: 50000 });
    expect(restoredSourceRange({ start: -1, end: 1 })).toBeNull();
  });
});

describe("perfil escolar no cadastro", () => {
  it("exige semestre inteiro válido e nome do curso", () => {
    const input = { level: "technical", course_name: "Mecatrônica", year: 2 };
    expect(educationSchema.safeParse(input).success).toBe(true);
    for (const year of [undefined, 0, 1.5, 31])
      expect(educationSchema.safeParse({ ...input, year }).success).toBe(false);
    expect(educationSchema.safeParse({ ...input, course_name: " " }).success).toBe(false);
    expect(educationSchema.safeParse({ ...input, level: "primary", year: 10 }).success).toBe(false);
    expect(educationSchema.safeParse({ ...input, level: "secondary", year: 4 }).success).toBe(
      false,
    );
  });
  it("inclui formação comum, respeita o ano e mantém matérias específicas da escola", () => {
    const primary = educationSchema.parse({
      level: "primary",
      year: 1,
      course_name: "Ensino fundamental",
    });
    expect(schoolSubjects(primary)).toContain("Ciências");
    expect(schoolSubjects(primary)).not.toContain("Língua Inglesa");
    expect(schoolSubjects({ ...primary, year: 6 })).toContain("Língua Inglesa");
    const secondary = {
      ...primary,
      level: "secondary" as const,
      extra_subjects: ["Espanhol", "Matemática"],
    };
    expect(schoolSubjects(secondary)).toEqual(
      expect.arrayContaining([
        "Biologia",
        "Física",
        "Química",
        "Filosofia",
        "Sociologia",
        "Espanhol",
      ]),
    );
    expect(schoolSubjects(secondary).filter((s) => s === "Matemática")).toHaveLength(1);
    expect(schoolSubjectRows("owner", primary)).toEqual(schoolSubjectRows("owner", primary));
    expect(schoolSubjectRows("other", primary)[0]!.id).not.toBe(
      schoolSubjectRows("owner", primary)[0]!.id,
    );
  });
  it("oculta outros anos sem remover histórico e não inventa módulos técnicos sem PPC", () => {
    const education = educationSchema.parse({
      level: "primary",
      year: 2,
      course_name: "Ensino fundamental",
    });
    const rows = [
      ...schoolSubjectRows("owner", education),
      ...schoolSubjectRows("owner", { ...education, year: 3 }),
    ];
    const profile = {
      id: "owner",
      display_name: "Teste",
      course: "Ensino fundamental",
      objective: "Estudar",
      weekly_hours: 5,
      availability: [60, 60, 60, 60, 60, 0, 0],
      onboarded: true,
      education,
    };
    expect(visibleEducationSubjects(rows, profile)).toEqual(schoolSubjectRows("owner", education));
    expect(
      visibleEducationSubjects(rows, {
        ...profile,
        education: { ...education, level: "technical" },
      }),
    ).toEqual([]);
    expect(rows).toHaveLength(schoolSubjectRows("owner", education).length * 2);
  });
});

describe("isolamento do curso escolhido", () => {
  const profile = {
    id: "owner",
    display_name: "Teste",
    course: "Ensino fundamental",
    objective: "",
    weekly_hours: 5,
    availability: [60, 60, 60, 60, 60, 0, 0],
    onboarded: true,
    education: educationSchema.parse({
      level: "primary",
      year: 2,
      course_name: "Ensino fundamental",
    }),
  };
  it("não oferece questões de outros cursos ou do ensino médio", () => {
    expect(
      educationQuestions(
        [
          { topic: "Matemática" },
          { topic: "Genética" },
          { topic: "Automação e Controle" },
          { topic: "Técnicas de Estudo" },
        ],
        profile,
      ),
    ).toEqual([{ topic: "Matemática" }, { topic: "Técnicas de Estudo" }]);
    expect(educationAllowsCourse(profile, "Mecatrônica")).toBe(false);
    expect(selectedEducationCourse(profile)).toBe("Ensino fundamental");
  });
  it("não deixa registros de disciplinas de outro curso aparecerem nas ferramentas", () => {
    const subjects = [
      { id: "school", name: "Matemática", color: "teal" },
      { id: "other", name: "Automação", color: "teal" },
    ];
    const rows = [{ subject_id: "school" }, { subject_id: "other" }, { subject_id: null }];
    expect(filterEducationReferences(rows, subjects, profile)).toEqual([
      { subject_id: "school" },
      { subject_id: null },
    ]);
  });
  it("atribui chaves distintas a materiais manuais do mesmo curso sem perder o isolamento", () => {
    const first = {
      id: "material-1",
      name: "Resumo",
      kind: "txt" as const,
      content: "Primeiro",
      subject_id: null,
      academic_key: manualEducationKey(profile, "material-1")!,
    };
    const second = {
      ...first,
      id: "material-2",
      academic_key: manualEducationKey(profile, "material-2")!,
    };
    expect(first.academic_key).not.toBe(second.academic_key);
    expect(manualEducationKey(profile, "material-1")).toBe(first.academic_key);
    expect(visibleEducationMaterials([first, second], profile)).toEqual([first, second]);
    expect(
      visibleEducationMaterials([first, second], {
        ...profile,
        education: { ...profile.education, year: 3 },
      }),
    ).toEqual([]);
    expect(manualEducationKey({ ...profile, education: undefined }, "material-1")).toBeNull();
  });
  it("mantém disciplinas manuais somente no curso e período em que foram criadas", () => {
    const technical = {
      ...profile,
      education: educationSchema.parse({ level: "technical", year: 2, course_name: "Mecatrônica" }),
    };
    const row = {
      id: "manual",
      name: "Eletrônica",
      color: "teal",
      academic_key: educationScopeKey(technical) + "manual",
    };
    expect(visibleEducationSubjects([row], technical)).toEqual([row]);
    expect(
      visibleEducationSubjects([row], {
        ...technical,
        education: { ...technical.education, year: 3 },
      }),
    ).toEqual([]);
    expect(visibleEducationSubjects([row], profile)).toEqual([]);
  });
});

// Flashcard rules stay deterministic and independent from React or the provider.
import {
  importCards,
  exportCards,
  shuffled,
  sameAnswer,
  cardOptions,
  filterFlashcards,
  flashcardStats,
  practiceQueue,
} from "@/lib/core/flashcards";
import type { Flashcard as PracticeCard } from "@/lib/core/types";
const practiceCard = (id: string, back = "Resposta"): PracticeCard => ({
  id,
  front: `Pergunta ${id}`,
  back,
  subject_id: null,
  due_date: "2026-11-30",
  interval_days: 0,
  ease: 2.5,
  reps: 0,
});
describe("flashcard collection and practice rules", () => {
  it("parses multiline quoted CSV and validates every row before saving", () => {
    expect(
      importCards(
        'front,back,collection,folder\n"Por quê?","Uma frase,\ncom detalhe",Biologia,Células',
        "csv",
      ),
    ).toEqual([
      {
        front: "Por quê?",
        back: "Uma frase,\ncom detalhe",
        collection: "Biologia",
        folder: "Células",
      },
    ]);
    expect(() => importCards('"unclosed,test', "csv")).toThrow();
    expect(() => importCards("Pergunta\t", "txt")).toThrow();
    expect(() =>
      importCards(JSON.stringify([{ front: "a", back: "b", favorite: "yes" }]), "json"),
    ).toThrow();
  });
  it("exports portable content without IDs, ownership, or study history", () => {
    const card = {
      ...practiceCard("private-id", '=HYPERLINK("url")'),
      collection: "Coleção",
      reviews: [{ grade: 2 as const, on: "2026-11-30" }],
    };
    expect(JSON.parse(exportCards([card], "json"))[0]).not.toHaveProperty("id");
    expect(exportCards([card], "json")).not.toContain("reviews");
    expect(exportCards([card], "csv")).toContain("'=HYPERLINK");
    expect(importCards(exportCards([card], "json"), "json")[0]?.collection).toBe("Coleção");
  });
  it("shuffles without mutation or lost cards and is reproducible", () => {
    const original = [1, 2, 3, 4, 5];
    expect(shuffled(original, 42)).toEqual(shuffled(original, 42));
    expect(shuffled(original, 42).sort()).toEqual(original);
    expect(original).toEqual([1, 2, 3, 4, 5]);
  });
  it("compares lexical answers without claiming semantic understanding", () => {
    expect(sameAnswer("  CÉLULA! ", "célula")).toBe(true);
    expect(sameAnswer("não", "sim")).toBe(false);
    expect(sameAnswer("!!!", "???")).toBe(false);
    expect(sameAnswer("cem", "100")).toBe(false);
  });
  it("deduplicates alternatives and keeps the correct answer exactly once", () => {
    const card = practiceCard("a");
    const options = cardOptions(card, [card, practiceCard("b"), practiceCard("c", "Outra")], 42);
    expect(options).toHaveLength(2);
    expect(options.filter((v) => v === card.back)).toHaveLength(1);
    expect(cardOptions(card, [card], 1)).toEqual([card.back]);
  });
  it("prioritizes mistakes and computes mastery from latest actual reviews", () => {
    const right = { ...practiceCard("a"), reviews: [{ grade: 2 as const, on: "2026-11-29" }] };
    const wrong = {
      ...practiceCard("b"),
      favorite: true,
      collection: "Ciências",
      reviews: [{ grade: 0 as const, on: "2026-11-30" }],
    };
    expect(practiceQueue([right, wrong])[0]?.id).toBe("b");
    expect(filterFlashcards([right, wrong], "ciencias", "Ciências", true)).toEqual([wrong]);
    expect(flashcardStats([right, wrong])).toMatchObject({
      mastery: 50,
      studied: 2,
      correct: 1,
      errors: 1,
    });
    expect(flashcardStats([]).mastery).toBe(0);
  });
});

import { swapPuzzle, adaptiveRetry } from "@/lib/core/flashcards";
it("preserva sinais e decimais na correção matemática local", () => {
  expect(sameAnswer("-1", "1")).toBe(false);
  expect(sameAnswer("1,5", "15")).toBe(false);
  expect(sameAnswer("1,5", "1.5")).toBe(true);
});
it("permite mover apenas peças liberadas e limita repetição adaptativa", () => {
  const pieces = [2, 0, 1];
  expect(swapPuzzle(pieces, 0, 1, 1)).toEqual(pieces);
  expect(swapPuzzle(pieces, 1, 2, 2)).toEqual([2, 1, 0]);
  expect(pieces).toEqual([2, 0, 1]);
  const card = practiceCard("a");
  expect(adaptiveRetry([card], card, true)).toHaveLength(1);
  expect(adaptiveRetry([card], card, false)).toHaveLength(2);
  expect(adaptiveRetry([card, card, card], card, false)).toHaveLength(3);
});

import { flashcardCollections } from "@/lib/core/flashcards";
it("agrupa coleções reais sem misturar disciplinas nem cartões sem coleção", () => {
  const cards = [
    { ...practiceCard("a"), subject_id: "subject-a", collection: "Revisão" },
    { ...practiceCard("b"), subject_id: "subject-b", collection: "Revisão" },
    { ...practiceCard("c"), subject_id: "subject-a", collection: "" },
  ];
  const sets = flashcardCollections(
    cards,
    [
      { id: "subject-a", name: "Biologia" },
      { id: "subject-b", name: "Química" },
    ],
    "2026-11-30",
  );
  expect(sets).toHaveLength(3);
  expect(sets.find((set) => set.name === "Biologia")?.cards.map((c) => c.id)).toEqual(["c"]);
  expect(filterFlashcards(cards, "", "", false, true).map((c) => c.id)).toEqual(["c"]);
  expect(filterFlashcards(cards, "", "", false)).toHaveLength(3);
});

import { flashcardHome } from "@/lib/core/flashcards";
it("a central de flashcards usa revisões reais e não inventa atividades recentes", () => {
  expect(flashcardHome([], [], "2026-11-30")).toEqual({ recent: null, due: 0 });
  const card = {
    id: "home-card",
    subject_id: null,
    collection: "Biologia",
    front: "Q",
    back: "A",
    due_date: "2026-11-30",
    interval_days: 1,
    ease: 2.5,
    reps: 1,
    reviews: [{ grade: 2 as const, on: "2026-11-29" }],
  };
  const result = flashcardHome([card], [], "2026-11-30");
  expect(result.due).toBe(1);
  expect(result.recent?.name).toBe("Biologia");
  expect(result.recent?.mastery).toBe(100);
  expect(flashcardHome([{ ...card, reviews: [] }], [], "2026-11-30").recent).toBeNull();
});

import { practiceSelection, trueFalsePrompt, flashcardSessionMinutes } from "@/lib/core/flashcards";
it("a revisão inteligente seleciona apenas cartões vencidos sem alterar a biblioteca", () => {
  const due = { ...practiceCard("due"), due_date: "2026-11-29" };
  const later = { ...practiceCard("later"), due_date: "2026-12-01" };
  const cards = [later, due];
  expect(practiceSelection(cards, "review", "2026-11-30", 42)).toEqual([due]);
  expect(cards).toEqual([later, due]);
  expect(practiceSelection([later], "review", "2026-11-30", 42)).toEqual([]);
  expect(practiceSelection(cards, "cards", "2026-11-30", 42)).toHaveLength(2);
});
it("verdadeiro ou falso usa alternativas distintas e funciona com um único cartão", () => {
  const first = practiceCard("a", "Primeira resposta");
  const second = practiceCard("b", "Outra resposta");
  expect(trueFalsePrompt(first, [first, second], 1)).toEqual({
    answer: second.back,
    correct: false,
  });
  expect(trueFalsePrompt(first, [first, second], 2)).toEqual({ answer: first.back, correct: true });
  expect(trueFalsePrompt(first, [first], 1)).toEqual({ answer: first.back, correct: true });
  expect(trueFalsePrompt(first, [first, { ...second, back: first.back }], 1).correct).toBe(true);
});
it("a sessão arredonda minutos e limita duração sem produzir valores negativos", () => {
  expect(flashcardSessionMinutes(1000, 2000)).toBe(1);
  expect(flashcardSessionMinutes(1000, 62000)).toBe(2);
  expect(flashcardSessionMinutes(1000, 0)).toBe(1);
  expect(flashcardSessionMinutes(0, 999999999)).toBe(480);
});

it("gera estudo por tema sem material e mantém o modo baseado em fonte", async () => {
  const { studyPrompt } = await import("@/lib/core/study-tools");
  expect(
    generationRequestSchema.safeParse({
      action: "generate",
      tool: "flashcards",
      topic: "Fotossíntese",
    }).success,
  ).toBe(true);
  expect(
    generationRequestSchema.safeParse({ action: "generate", tool: "flashcards", topic: " " })
      .success,
  ).toBe(false);
  expect(studyPrompt("flashcards", 5, 3, "standard", "Fotossíntese")).toContain(
    "conhecimento geral consolidado",
  );
  expect(studyPrompt("flashcards", 5)).toContain("Use exclusivamente o material fornecido");
});

it("prepara roteiro de podcast sem marcações e sem perder texto entre trechos", async () => {
  const { podcastSegments } = await import("@/lib/core/podcast");
  expect(podcastSegments("  ")).toEqual([]);
  expect(podcastSegments("## Introdução\n**Tutor:** Veja [o Sol](https://example.com).")).toEqual([
    "Introdução Tutor: Veja o Sol.",
  ]);
  const text = "Uma explicação clara sobre o sistema solar. ".repeat(40).trim();
  const segments = podcastSegments(text);
  expect(segments.length).toBeGreaterThan(1);
  expect(segments.every((s) => s.length <= 220)).toBe(true);
  expect(segments.join(" ")).toBe(text);
});

it("podcast usa apenas conteúdos do curso e semestre ativos e separa a biblioteca", async () => {
  const { podcastStudyContext, currentPodcasts } = await import("@/lib/core/podcast");
  const { academicProfileSchema } = await import("@/lib/core/academic");
  const { demoSeed } = await import("@/lib/repo/demo-seed");
  const seed = demoSeed();
  const identity = {
    institution: "Instituto",
    campus: "Centro",
    course: "Informática para Internet",
    modality: "Subsequente",
    phase: 1,
  };
  const subject = {
    code: "WEB1",
    name: "Desenvolvimento Web",
    phase: 1,
    hours: 60,
    syllabus: "Fundamentos de páginas web",
    contents: ["HTML", "CSS"],
    objectives: [],
    competencies: [],
    bibliography: [],
    prerequisites: [],
    evidence: "Disciplina do primeiro semestre",
  };
  const academic = academicProfileSchema.parse({
    identity,
    document: {
      id: "ppc",
      identity_key: "curso",
      source_url: null,
      checked_at: "2026-11-30",
      expires_at: "2026-12-30",
      official: true,
      curriculum: {
        ...identity,
        version: "2026",
        effective_from: 2026,
        subjects: [
          subject,
          { ...subject, code: "WEB2", name: "Programação Web", phase: 2, contents: ["JavaScript"] },
        ],
      },
    },
  });
  const profile = {
    ...seed.profile,
    education: {
      level: "technical" as const,
      year: 1,
      course_name: identity.course,
      extra_subjects: [],
    },
    academic,
  };
  const first = podcastStudyContext(profile);
  expect(first.subjects).toEqual([{ name: "Desenvolvimento Web", topics: ["HTML", "CSS"] }]);
  const next = { ...profile, education: { ...profile.education, year: 2 } };
  expect(podcastStudyContext(next).subjects).toEqual([
    { name: "Programação Web", topics: ["JavaScript"] },
  ]);
  expect(
    podcastStudyContext({
      ...profile,
      education: { ...profile.education, course_name: "Administração" },
    }).subjects,
  ).toEqual([]);
  expect(podcastStudyContext({ ...profile, academic: null }).subjects).toEqual([]);
  const episode = {
    id: "episode",
    name: "HTML",
    kind: "md" as const,
    content: "Introdução",
    folder: "Podcasts",
    academic_key: `${first.scope}podcast`,
    subject_id: null,
    user_id: "demo",
    created_at: "2026-11-30",
  };
  expect(currentPodcasts([episode], profile)).toEqual([episode]);
  expect(currentPodcasts([episode], next)).toEqual([]);
  expect(currentPodcasts([{ ...episode, academic_key: null }], profile)).toEqual([]);
});

it("divide o áudio do podcast sem perder texto e com trechos menores que 661 caracteres", async () => {
  const { podcastAudioSegments, podcastSegments } = await import("@/lib/core/podcast");
  const text = "**Tutor:** HTML organiza o conteúdo de uma página. ".repeat(70);
  const parts = podcastAudioSegments(text);
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every((p) => p.length <= 660)).toBe(true);
  expect(parts.join(" ")).toBe(podcastSegments(text).join(" "));
});

it("combina trechos WAV preservando cada amostra e corrigindo o tamanho do arquivo", async () => {
  const { mergePodcastWav } = await import("@/lib/core/podcast");
  const part = (samples: number[]) => {
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const tag = (offset: number, text: string) =>
      [...text].forEach((char, index) => {
        bytes[offset + index] = char.charCodeAt(0);
      });
    tag(0, "RIFF");
    tag(8, "WAVEfmt ");
    tag(36, "data");
    view.setUint32(4, bytes.length - 8, true);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 24000, true);
    view.setUint32(28, 48000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((sample, index) => view.setInt16(44 + index * 2, sample, true));
    return bytes;
  };
  const merged = mergePodcastWav([part([10, -20]), part([30, -40])]);
  const view = new DataView(merged.buffer);
  expect(view.getUint32(40, true)).toBe(8);
  expect(view.getUint32(4, true)).toBe(44);
  expect(merged.length).toBe(52);
  expect([0, 1, 2, 3].map((index) => view.getInt16(44 + index * 2, true))).toEqual([
    10, -20, 30, -40,
  ]);
  expect(() => mergePodcastWav([])).toThrow();
  expect(() => mergePodcastWav([new Uint8Array(10)])).toThrow();
  const invalid = part([1]);
  new DataView(invalid.buffer).setUint32(24, 48000, true);
  expect(() => mergePodcastWav([invalid])).toThrow("compatível");
  const withMetadata = new Uint8Array(60);
  withMetadata.set(part([10, -20]));
  withMetadata.set(new TextEncoder().encode("C2PA"), 48);
  new DataView(withMetadata.buffer).setUint32(4, 52, true);
  new DataView(withMetadata.buffer).setUint32(52, 4, true);
  withMetadata.set([255, 255, 255, 255], 56);
  expect(mergePodcastWav([withMetadata, part([30, -40])])).toEqual(merged);
  new DataView(withMetadata.buffer).setUint32(52, 400, true);
  expect(() => mergePodcastWav([withMetadata])).toThrow("compatível");
});

it("usa duração e dificuldade nas instruções de geração do podcast", async () => {
  const { studyPrompt } = await import("@/lib/core/study-tools");
  for (const minutes of [3, 5, 8]) {
    const prompt = studyPrompt("podcast", 5, minutes, "advanced", "HTML");
    expect(prompt).toContain(`Duração aproximada solicitada: ${minutes} minuto(s)`);
    expect(prompt).toContain(`${minutes * 140} palavras de narração`);
    expect(prompt).toContain("Dificuldade solicitada: avançada");
  }
  expect(studyPrompt("podcast", 5, 3, "simple", "HTML")).toContain(
    "Dificuldade solicitada: iniciante",
  );
  expect(studyPrompt("podcast", 5, 5, "standard", "HTML")).toContain(
    "Dificuldade solicitada: intermediária",
  );
});

it("valida formatos e múltiplas fontes do podcast com limites", async () => {
  const { generationRequestSchema } = await import("@/lib/core/assistant");
  const source = crypto.randomUUID();
  const request = {
    action: "generate",
    tool: "podcast",
    material_ids: [source],
    podcast_format: "debate",
    podcast_focus: "Comparar os argumentos",
  };
  expect(generationRequestSchema.safeParse(request).success).toBe(true);
  expect(generationRequestSchema.safeParse({ ...request, material_ids: [] }).success).toBe(false);
  expect(
    generationRequestSchema.safeParse({ ...request, material_ids: Array(6).fill(source) }).success,
  ).toBe(false);
  expect(generationRequestSchema.safeParse({ ...request, podcast_format: "fake" }).success).toBe(
    false,
  );
  expect(
    generationRequestSchema.safeParse({ ...request, podcast_focus: "x".repeat(1001) }).success,
  ).toBe(false);
});
it("adapta formatos e mantém podcasts com fontes restritos ao material", async () => {
  const { podcastFormats, podcastFormatInstructions } = await import("@/lib/core/podcast");
  const { studyPrompt } = await import("@/lib/core/study-tools");
  expect(Object.keys(podcastFormats)).toEqual([
    "deep_dive",
    "brief",
    "critique",
    "debate",
    "questions",
    "exam",
  ]);
  expect(podcastFormatInstructions("brief")).toContain("única voz");
  expect(podcastFormatInstructions("debate", "comparar", true)).toContain(
    "não crie falsa equivalência",
  );
  expect(podcastFormatInstructions("critique", "revisar", true)).toContain(
    "Use exclusivamente as fontes selecionadas",
  );
  expect(podcastFormatInstructions("deep_dive", "meus exemplos")).toContain('"meus exemplos"');
  const prompt = studyPrompt("podcast", 5, 3, "standard", "HTML", true);
  expect(prompt).toContain("Use exclusivamente o material fornecido");
  expect(prompt).not.toContain("usando conhecimento geral");
});
it("restaura o apresentador de trechos que começam no meio de uma fala", async () => {
  const { podcastSpeechPart, podcastAudioSegments } = await import("@/lib/core/podcast");
  const text =
    "Apresentador: Bem-vindos. Tutor: " + "HTML organiza páginas com elementos. ".repeat(60);
  expect(podcastSpeechPart(text, 0)?.dialogue).toBe(true);
  const parts = podcastAudioSegments(text);
  expect(parts.length).toBeGreaterThan(2);
  expect(podcastSpeechPart(text, 2)?.text).toMatch(/^Tutor:/);
  expect(podcastSpeechPart("Aula sem diálogo", 0)?.dialogue).toBe(false);
  expect(podcastSpeechPart(text, 999)).toBeNull();
});

import {
  accountOnline,
  accountBanned,
  adminEmails,
  adminOnlyAccount,
  isAdminEmail,
  adminTargetError,
  adminRequestSchema,
  ONLINE_WINDOW_MS,
} from "@/lib/core/admin";
describe("regras de administração", () => {
  it("autoriza somente e-mails da configuração, com normalização e sem curingas", () => {
    expect(adminEmails(" Owner@Example.com, ,owner@example.com")).toEqual(["owner@example.com"]);
    expect(isAdminEmail("OWNER@example.com", "owner@example.com")).toBe(true);
    expect(isAdminEmail("other@example.com", "owner@example.com")).toBe(false);
    expect(isAdminEmail("owner@example.com.attacker.test", "owner@example.com")).toBe(false);
    expect(isAdminEmail("owner@example.com", "")).toBe(false);
  });
  it("calcula presença com janela de 90 segundos e rejeita datas futuras", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(accountOnline(new Date(now - ONLINE_WINDOW_MS + 1).toISOString(), now)).toBe(true);
    expect(accountOnline(new Date(now - ONLINE_WINDOW_MS).toISOString(), now)).toBe(false);
    expect(accountOnline(new Date(now + 1).toISOString(), now)).toBe(false);
    expect(accountOnline(null, now)).toBe(false);
    expect(accountOnline("invalid", now)).toBe(false);
  });
  it("expira banimentos somente na data definida", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    expect(accountBanned(new Date(now + 1).toISOString(), now)).toBe(true);
    expect(accountBanned(new Date(now).toISOString(), now)).toBe(false);
    expect(accountBanned(null, now)).toBe(false);
  });
  it("protege a própria conta e os outros administradores", () => {
    expect(adminTargetError("owner", { id: "owner", admin: true })).toBeTruthy();
    expect(adminTargetError("owner", { id: "other", admin: true })).toBeTruthy();
    expect(adminTargetError("owner", { id: "student", admin: false })).toBeNull();
  });
  it("exige motivo, duração permitida e confirmação para excluir", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      adminRequestSchema.safeParse({ action: "ban", id, days: -1, reason: "teste" }).success,
    ).toBe(false);
    expect(adminRequestSchema.safeParse({ action: "ban", id, days: 7, reason: " " }).success).toBe(
      false,
    );
    expect(
      adminRequestSchema.safeParse({
        action: "delete",
        id,
        reason: "teste",
        confirmation: "apagar",
      }).success,
    ).toBe(false);
    expect(
      adminRequestSchema.safeParse({
        action: "delete",
        id,
        reason: "teste",
        confirmation: "APAGAR",
      }).success,
    ).toBe(true);
  });
});

import { accountDeletionConfirmed } from "@/lib/core/account-deletion";
it("exige a palavra completa para excluir, ignorando apenas caixa e espaços externos", () => {
  expect(accountDeletionConfirmed("APAGAR")).toBe(true);
  expect(accountDeletionConfirmed("  apagar  ")).toBe(true);
  expect(accountDeletionConfirmed("Apagar")).toBe(true);
  for (const value of ["", "sim", "apaga", "não apagar", "AP AGAR"])
    expect(accountDeletionConfirmed(value)).toBe(false);
});

describe("contas exclusivas de administração", () => {
  it("exige autorização administrativa e restrição explícita", () => {
    expect(adminOnlyAccount("owner@example.com", "owner@example.com", "OWNER@example.com")).toBe(
      true,
    );
    expect(adminOnlyAccount("owner@example.com", "", "owner@example.com")).toBe(false);
    expect(adminOnlyAccount("owner@example.com", "owner@example.com", "")).toBe(false);
  });
});

import { isStalePageModule, shouldReloadPageModule } from "@/lib/core/page-recovery";
describe("recuperação de página após atualização", () => {
  it("identifica falhas de importação em navegadores diferentes", () => {
    expect(
      isStalePageModule(
        new TypeError("Failed to fetch dynamically imported module: /assets/old.js"),
      ),
    ).toBe(true);
    expect(isStalePageModule(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isStalePageModule("error loading dynamically imported module")).toBe(true);
    expect(isStalePageModule("Loading chunk 12 failed")).toBe(true);
    expect(isStalePageModule(new Error("Failed to fetch"))).toBe(false);
    expect(isStalePageModule(null)).toBe(false);
  });
  it("recupera uma versão antiga sem entrar em loop", () => {
    const error = new Error("Failed to fetch dynamically imported module");
    expect(shouldReloadPageModule(error, NaN, 100000)).toBe(true);
    expect(shouldReloadPageModule(error, 100000, 100001)).toBe(false);
    expect(shouldReloadPageModule(error, 100000, 160001)).toBe(true);
    expect(shouldReloadPageModule(new Error("Erro no banco"), NaN, 100000)).toBe(false);
  });
});

import { selectableAdminAccounts, adminBulkRequests } from "@/lib/core/admin";
describe("operações administrativas em lote", () => {
  const actor = "11111111-1111-4111-8111-111111111111";
  const target = "22222222-2222-4222-8222-222222222222";
  it("exclui a própria conta, administradores e duplicatas da seleção", () => {
    expect(
      selectableAdminAccounts(actor, [
        { id: actor, admin: false },
        { id: target, admin: true },
      ]),
    ).toEqual([]);
    expect(
      selectableAdminAccounts(actor, [
        { id: target, admin: false },
        { id: target, admin: false },
      ]),
    ).toEqual([{ id: target, admin: false }]);
  });
  it("exige confirmação e motivo e mantém os parâmetros por conta", () => {
    const accounts = [{ id: target, admin: false }];
    expect(() => adminBulkRequests(actor, accounts, "delete", "Limpeza", 7, "")).toThrow();
    expect(() => adminBulkRequests(actor, accounts, "ban", "", 7, "")).toThrow();
    expect(adminBulkRequests(actor, accounts, "ban", "Moderação", 7, "")).toEqual([
      { action: "ban", id: target, days: 7, reason: "Moderação" },
    ]);
    expect(adminBulkRequests(actor, accounts, "delete", "Limpeza", 7, "APAGAR")).toEqual([
      { action: "delete", id: target, reason: "Limpeza", confirmation: "APAGAR" },
    ]);
    expect(() => adminBulkRequests(actor, [], "ban", "Moderação", 7, "")).toThrow();
  });
});

it("migra o design clássico e valida a escolha de plasma", () => {
  expect(parsePreferences({ color: "blue" }).design).toBe("classic");
  expect(parsePreferences({ design: "plasma" }).design).toBe("plasma");
  expect(parsePreferences({ design: "invalid" })).toEqual(defaultPreferences);
  expect(
    preferenceChanges(defaultPreferences, { ...defaultPreferences, design: "plasma" }),
  ).toEqual(["design"]);
});

import { creditBalance, creditPeriod, effectivePlan, canSpendCredit } from "@/lib/core/credits";
describe("créditos mensais por plano", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  it("oferece 15, 200 e 600 créditos e desconta uma unidade por operação", () => {
    expect(
      ["free", "premium", "premium_plus"].map(
        (plan) => creditBalance(plan as "free" | "premium" | "premium_plus", 1, now).remaining,
      ),
    ).toEqual([14, 199, 599]);
    expect(canSpendCredit(creditBalance("free", 15, now), 0, 20)).toBe(false);
    expect(canSpendCredit(creditBalance("premium", 0, now), 3, 3)).toBe(false);
  });
  it("permite gastar saldo concedido mesmo após o limite diário do plano", () => {
    expect(canSpendCredit(creditBalance("free", 25, now, undefined, 190, 10), 20, 20)).toBe(true);
    expect(canSpendCredit(creditBalance("free", 25, now, undefined, 0, 10), 20, 20)).toBe(false);
    expect(canSpendCredit(creditBalance("premium", 1, now, undefined, 1), 20, 20)).toBe(true);
    expect(canSpendCredit(creditBalance("premium", 1, now), 20, 20)).toBe(false);
  });
  it("renova no mês UTC, inclusive na virada do ano, sem acumular saldo", () => {
    expect(creditBalance("free", 0, now).renewsAt).toBe("2027-01-01T00:00:00.000Z");
    expect(creditPeriod(new Date("2027-01-01T00:00:00Z")).month).toBe(
      Date.parse("2027-01-01T00:00:00Z"),
    );
  });
  it("reverte assinaturas expiradas para Free e limita o saldo após downgrade", () => {
    expect(effectivePlan("premium_plus", "2026-12-05T12:00:00Z", now)).toBe("free");
    expect(effectivePlan("premium", null, now)).toBe("premium");
    expect(effectivePlan("premium", "inválida", now)).toBe("free");
    expect(creditBalance("free", 30, now).remaining).toBe(0);
    expect(creditBalance("premium_plus", 10, now, 100).remaining).toBe(90);
  });
});

it("preserva créditos extras ao renovar e desconta apenas a franquia usada do plano", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  expect(creditBalance("free", 17, now, undefined, 8, 2)).toMatchObject({
    planRemaining: 0,
    bonusRemaining: 8,
    remaining: 8,
  });
  expect(creditBalance("premium", 17, now, undefined, 8, 2)).toMatchObject({
    planRemaining: 185,
    bonusRemaining: 8,
    remaining: 193,
  });
  expect(creditBalance("free", 0, now, undefined, 8, 0).remaining).toBe(23);
  expect(() => creditBalance("free", 1, now, undefined, 1, 2)).toThrow("INVALID_CREDIT_BONUS");
});

it("preserva perguntas com nome de cabeçalho e tabulações dentro de CSV", () => {
  expect(importCards("Pergunta,Uma resposta válida", "csv")).toMatchObject([
    { front: "Pergunta", back: "Uma resposta válida" },
  ]);
  expect(importCards('"Qual\tconceito?",Uma resposta', "csv")).toMatchObject([
    { front: "Qual\tconceito?", back: "Uma resposta" },
  ]);
  expect(importCards("frente,verso\nQual conceito?,Uma resposta", "csv")).toHaveLength(1);
});

it("a repetição explícita preserva a fila e reinsere o cartão errado em seguida", async () => {
  const { retryPracticeCard } = await import("@/lib/core/flashcards");
  const cards = [practiceCard("first"), practiceCard("second")];
  expect(retryPracticeCard(cards, 0).map((c) => c.id)).toEqual(["first", "first", "second"]);
  expect(cards).toHaveLength(2);
  expect(retryPracticeCard(cards, -1)).toBe(cards);
});

it("o histórico mantém todas as revisões e a fila de erros exclui cartões recuperados", async () => {
  const { flashcardHistory, missedFlashcards } = await import("@/lib/core/flashcards");
  const missed = { ...practiceCard("missed"), reviews: [{ on: "2026-12-01", grade: 1 as const }] };
  const recovered = {
    ...practiceCard("recovered"),
    reviews: [
      { on: "2026-12-01", grade: 0 as const },
      { on: "2026-12-02", grade: 2 as const },
    ],
  };
  const cards = [missed, recovered, practiceCard("new")];
  expect(missedFlashcards(cards).map((c) => c.id)).toEqual(["missed"]);
  const history = flashcardHistory(cards);
  expect(history).toHaveLength(3);
  expect(history[0]).toMatchObject({ cardId: "recovered", grade: 2, on: "2026-12-02" });
  expect(recovered.reviews).toHaveLength(2);
});

it("aceita fonte de flashcards apenas para podcast e recupera uma seleção removida", async () => {
  const { generationRequestSchema } = await import("@/lib/core/assistant");
  const { resolveFlashcardSet } = await import("@/lib/core/flashcards");
  const id = crypto.randomUUID();
  expect(
    generationRequestSchema.safeParse({ action: "generate", tool: "podcast", flashcard_ids: [id] })
      .success,
  ).toBe(true);
  expect(
    generationRequestSchema.safeParse({ action: "generate", tool: "podcast", flashcard_ids: [] })
      .success,
  ).toBe(false);
  expect(
    generationRequestSchema.safeParse({
      action: "generate",
      tool: "flashcards",
      flashcard_ids: [id],
    }).success,
  ).toBe(false);
  const card = { ...practiceCard(id), collection: "Conjunto" };
  const key = JSON.stringify([null, "Conjunto"]);
  expect(resolveFlashcardSet([card], key)).toBe(key);
  expect(resolveFlashcardSet([practiceCard("other")], key)).toBe("");
});

it("preserva episódios antigos e separa a identidade de cada podcast novo", async () => {
  const { podcastAcademicKey, currentPodcasts, podcastStudyContext } =
    await import("@/lib/core/podcast");
  const { demoSeed } = await import("@/lib/repo/demo-seed");
  const profile = demoSeed().profile;
  const { scope } = podcastStudyContext(profile);
  const base = {
    id: "old",
    name: "Anterior",
    content: "Texto",
    kind: "md" as const,
    folder: "Podcasts",
    subject_id: null,
    academic_key: `${scope}podcast`,
  };
  const first = { ...base, id: "one", academic_key: podcastAcademicKey(scope, "one") };
  const second = { ...base, id: "two", academic_key: podcastAcademicKey(scope, "two") };
  expect(first.academic_key).not.toBe(second.academic_key);
  expect(currentPodcasts([base, first, second], profile)).toEqual([base, first, second]);
});

it("resumo breve usa uma única voz sem instruções contraditórias", async () => {
  const { normalizePodcastNarration, podcastFormatInstructions, podcastSpeechPart } =
    await import("@/lib/core/podcast");
  const { studyPrompt } = await import("@/lib/core/study-tools");
  expect(studyPrompt("podcast", 5)).not.toContain("com duas vozes");
  expect(podcastFormatInstructions("brief")).toContain("Use somente Apresentador");
  const content = "Apresentador: A luz fornece energia.\nTutor: A clorofila absorve luz.";
  const brief = normalizePodcastNarration(content, "brief");
  expect(brief).not.toContain("Tutor:");
  expect(brief).toContain("A clorofila absorve luz.");
  expect(podcastSpeechPart(brief, 0)?.dialogue).toBe(false);
  expect(normalizePodcastNarration(content, "debate")).toBe(content);
});

it("usa trechos menores para narração e preserva a divisão dos clientes antigos", async () => {
  const { podcastAudioSegments } = await import("@/lib/core/podcast");
  const text = "Apresentador: A fotossíntese converte energia luminosa em energia química. ".repeat(
    40,
  );
  const current = podcastAudioSegments(text);
  const legacy = podcastAudioSegments(text, 660);
  expect(current.every((part) => part.length <= 120)).toBe(true);
  expect(current.length).toBeGreaterThan(legacy.length);
  expect(current.join(" ")).toBe(legacy.join(" "));
});

it("usa uma só voz por trecho quando apenas um apresentador fala", async () => {
  const { podcastSpeechPart } = await import("@/lib/core/podcast");
  const text =
    "Apresentador: Introdução. Tutor: " +
    "A clorofila absorve luz e permite a fotossíntese. ".repeat(25);
  const part = podcastSpeechPart(text, 2)!;
  expect(part.text).toMatch(/^Tutor:/);
  expect(part.dialogue).toBe(false);
  expect(part.voice).toBe("Puck");
});
it("blocos gera rodadas determinísticas, recusa colisões e repõe três peças após usá-las", async () => {
  const { createBlockGame, placeBlock, canPlaceBlock, hasBlockMove, blockAnswerBonus } =
    await import("@/lib/core/block-game");
  const game = createBlockGame(42);
  expect(game).toEqual(createBlockGame(42));
  expect(game.tray).toHaveLength(3);
  expect(hasBlockMove(game)).toBe(true);
  expect(canPlaceBlock(game.board, game.tray[0]!, -1, 0)).toBe(false);
  const next = placeBlock(game, 0, 0, 0);
  expect(game.board.every((c) => c === 0)).toBe(true);
  expect(next.moves).toBe(1);
  expect(next.tray[0]).toBeNull();
  expect(placeBlock(next, 0, 0, 0)).toBe(next);
  const single = { cells: [[0, 0]] as const, color: 1 };
  const fixture = { ...game, tray: [single, null, null] };
  const dealt = placeBlock(fixture, 0, 0, 0);
  expect(dealt.tray.every(Boolean)).toBe(true);
  expect(dealt.seed).not.toBe(fixture.seed);
  expect(placeBlock(dealt, 1, 0, 0)).toBe(dealt);
  expect(blockAnswerBonus(next, false)).toBe(next);
  expect(blockAnswerBonus(next, true).score).toBe(next.score + 10);
});
it("blocos elimina linhas e colunas simultaneamente e detecta fim de jogo por formato", async () => {
  const { createBlockGame, placeBlock, hasBlockMove, canPlaceBlock } =
    await import("@/lib/core/block-game");
  const game = createBlockGame(7);
  game.tray = [{ cells: [[0, 0]], color: 1 }, null, null];
  for (let i = 1; i < 8; i++) {
    game.board[i] = 2;
    game.board[i * 8] = 2;
  }
  const next = placeBlock(game, 0, 0, 0);
  expect(next.lines).toBe(2);
  expect(next.board.every((c) => c === 0)).toBe(true);
  expect(next.score).toBe(31);
  const square = {
    cells: [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as const,
    color: 1,
  };
  const board = Array.from({ length: 64 }, (_, i) => (Math.floor(i / 8) + (i % 8)) % 2);
  expect(hasBlockMove({ ...game, board, tray: [square, null, null] })).toBe(false);
  expect(canPlaceBlock(Array(64).fill(0), square, 7, 7)).toBe(false);
  expect(placeBlock(game, 0, 0.5, 0)).toBe(game);
});
it("separa assuntos ao gerar novos conjuntos e preserva o nome escolhido explicitamente", async () => {
  const { generatedFlashcardCollection } = await import("@/lib/core/flashcards");
  expect(generatedFlashcardCollection("Fotossíntese", "Fotossíntese", "Álgebra")).toBe("Álgebra");
  expect(generatedFlashcardCollection("Revisão para prova", "Fotossíntese", "Álgebra")).toBe(
    "Revisão para prova",
  );
  expect(generatedFlashcardCollection("", "", "Texto de biologia\nOutro parágrafo")).toBe(
    "Texto de biologia",
  );
});
it("mover cartões altera só o conjunto e a disciplina dos selecionados", async () => {
  const { flashcardMove } = await import("@/lib/core/flashcards");
  const { demoSeed } = await import("@/lib/repo/demo-seed");
  const cards = demoSeed().flashcards;
  const before = structuredClone(cards);
  const patches = flashcardMove(cards, [cards[0]!.id], "  Biologia  ", null);
  expect(patches).toEqual([
    { id: cards[0]!.id, patch: { collection: "Biologia", subject_id: null } },
  ]);
  expect(cards).toEqual(before);
  expect(() => flashcardMove(cards, [cards[0]!.id], "  ", null)).toThrow();
});

import { activeStudyDelta, flashcardReviewStats } from "@/lib/core/practice-session";
import { scientificQualityInstructions, tutorInstructions } from "@/lib/core/assistant";
describe("regressões da auditoria de estudo", () => {
  it("exclui segundo plano, suspensão e o período depois do limite de inatividade", () => {
    expect(activeStudyDelta(1000, 2000, 0, true)).toBe(1000);
    expect(activeStudyDelta(1000, 2000, 0, false)).toBe(0);
    expect(activeStudyDelta(1000, 90000, 0, true)).toBe(0);
    expect(activeStudyDelta(59500, 60500, 0, true)).toBe(500);
    expect(activeStudyDelta(70000, 71000, 0, true)).toBe(0);
  });
  it("mantém autoavaliações separadas dos acertos objetivos", () => {
    const cards = [
      {
        id: "a",
        reviews: [{ on: "2026-12-06", grade: 2 }],
        reps: 1,
        interval_days: 1,
        due_date: "2026-12-07",
      },
      { id: "b", reps: 3, interval_days: 21, due_date: "2026-12-06" },
    ] as PracticeCard[];
    expect(flashcardReviewStats(cards, "2026-12-06")).toEqual({
      reviewed: 1,
      mastered: 1,
      due: 1,
      objective: 0,
      objectiveCorrect: 0,
      self: 1,
      ai: 0,
    });
  });
  it("aplica a regra de acidificação e limita o uso do ano escolar em todos os modos do tutor", () => {
    expect(scientificQualityInstructions).toContain("Acidificação significa diminuição do pH");
    expect(scientificQualityInstructions).toContain("nunca são evidência científica");
    for (const mode of ["teacher", "evaluator", "review"] as const)
      expect(tutorInstructions(mode, "standard")).toContain(scientificQualityInstructions);
  });
});
import { loginAllowed } from "@/lib/core/login-access";

describe("restrição de login", () => {
  const accounts = "admin@example.test,student@example.test";
  it("aceita somente os dois endereços completos autorizados", () => {
    expect(loginAllowed(" ADMIN@example.test ", accounts)).toBe(true);
    expect(loginAllowed("student@example.test", accounts)).toBe(true);
    expect(loginAllowed("other@example.test", accounts)).toBe(false);
    expect(loginAllowed("admin@example.test.attacker.test", accounts)).toBe(false);
  });
  it("permite acesso normal quando a lista não foi configurada", () => {
    expect(loginAllowed("other@example.test", "")).toBe(true);
  });
});

describe("contador da atualização da plataforma", () => {
  const target = Date.parse(PLATFORM_UPDATE_AT);
  it("usa meia-noite de Brasília e decompõe o tempo restante", () => {
    expect(new Date(target).toISOString()).toBe("2027-02-01T03:00:00.000Z");
    expect(platformUpdateCountdown(target - 90061000)).toEqual({
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 1,
      reached: false,
    });
  });
  it("não antecipa a chegada e não apresenta valores negativos", () => {
    expect(platformUpdateCountdown(target - 1).seconds).toBe(1);
    for (const now of [target, target + 86400000]) {
      expect(platformUpdateCountdown(now)).toEqual({
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        reached: true,
      });
    }
  });
});

// Presentations use the existing material repository and a versioned document format.
import { changeSlide, newSlideDeck, readSlideDeck } from "@/lib/core/slides";
describe("apresentações", () => {
  it("valida o formato salvo e rejeita documentos incompatíveis", () => {
    const deck = newSlideDeck();
    expect(readSlideDeck(JSON.stringify(deck))).toEqual(deck);
    expect(readSlideDeck("not json")).toBeNull();
    expect(readSlideDeck(JSON.stringify({ ...deck, version: 2 }))).toBeNull();
    expect(readSlideDeck(JSON.stringify({ ...deck, slides: [] }))).toBeNull();
  });
  it("duplica sem alterar o original, reordena e mantém ao menos um slide", () => {
    const deck = newSlideDeck();
    expect(changeSlide(deck, 0, "remove").slides).toHaveLength(1);
    const copied = changeSlide(deck, 0, "duplicate");
    expect(copied.slides).toHaveLength(2);
    expect(deck.slides).toHaveLength(1);
    copied.slides[1]!.title = "Segundo";
    expect(copied.slides[0]!.title).toBe(deck.slides[0]!.title);
    expect(changeSlide(copied, 1, "up").slides[0]!.title).toBe("Segundo");
    expect(changeSlide(copied, 0, "remove").slides[0]!.title).toBe("Segundo");
    expect(changeSlide(deck, -1, "duplicate")).toBe(deck);
  });
  it("limita a apresentação a 50 slides", () => {
    const deck = newSlideDeck();
    deck.slides = Array.from({ length: 50 }, () => ({ title: "Título", body: "", notes: "" }));
    expect(changeSlide(deck, 0, "duplicate").slides).toHaveLength(50);
  });
});

it("valida a saída de slides da IA e exige o formato solicitado", async () => {
  const { studyPrompt } = await import("@/lib/core/study-tools");
  const output = { type: "slides", deck: newSlideDeck() };
  expect(parseStudyOutput(JSON.stringify(output), "slides")).toEqual(output);
  expect(() => parseStudyOutput(JSON.stringify(output), "summary")).toThrow();
  expect(() =>
    parseStudyOutput(JSON.stringify({ ...output, deck: { ...output.deck, slides: [] } }), "slides"),
  ).toThrow();
  expect(studyPrompt("slides", 8, 3, "standard", "Células")).toContain("8 slides");
  expect(studyPrompt("slides", 8, 3, "standard", "Células", true)).toContain(
    "Use exclusivamente o material fornecido",
  );
});

describe("paisagem pelo horário local", () => {
  it("troca o período nos limites de manhã, tarde e noite", () => {
    expect(dayPeriod(0)).toBe("night");
    expect(dayPeriod(5)).toBe("night");
    expect(dayPeriod(6)).toBe("morning");
    expect(dayPeriod(11)).toBe("morning");
    expect(dayPeriod(12)).toBe("afternoon");
    expect(dayPeriod(17)).toBe("afternoon");
    expect(dayPeriod(18)).toBe("night");
    expect(dayPeriod(23)).toBe("night");
  });
});

import { avatarSchema, avatarFileError } from "@/lib/core/avatar";
describe("foto de perfil", () => {
  it("aceita foto opcional e limita formatos e tamanho", () => {
    expect(avatarSchema.parse(null)).toBeNull();
    expect(avatarSchema.parse("data:image/jpeg;base64,/9j/AA==")).toContain("image/jpeg");
    expect(avatarSchema.safeParse("https://example.com/photo.jpg").success).toBe(false);
    expect(avatarSchema.safeParse("data:image/svg+xml;base64,AAAA").success).toBe(false);
    expect(avatarSchema.safeParse("data:image/jpeg;base64," + "A".repeat(90000)).success).toBe(
      false,
    );
    expect(avatarFileError({ type: "image/png", size: 1024 })).toBeNull();
    expect(avatarFileError({ type: "image/svg+xml", size: 1024 })).toBeTruthy();
    expect(avatarFileError({ type: "image/jpeg", size: 6 * 1024 * 1024 })).toBeTruthy();
  });
});
