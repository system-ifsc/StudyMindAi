import { z } from "zod";
import { studyActionSchema, studyQuestionSchema } from "./study-tools";

export const ASSISTANT_NAME = "Assistente IA";

/** Regras comuns à conversa, geração e correção, sem chamadas extras ao provedor. */
export const scientificQualityInstructions = `Precisão: confira conceitos, sinais, unidades, fórmulas e contradições antes de responder. Acidificação significa diminuição do pH (aumento da atividade de H+), inclusive quando a solução permanece básica; não significa aumento do pH. O ano escolar e o perfil pessoal servem apenas para adaptar linguagem e dificuldade, nunca são evidência científica nem explicação causal de um fenômeno. Não mencione dados pessoais sem necessidade. Se faltarem dados para cálculos, explicite a lacuna; apresente fórmula, substituição dos dados e resultado com unidades quando disponíveis. Diferencie fatos do material, conhecimento complementar e hipóteses. Não invente referências. Respeite o tamanho pedido e corrija erros anteriores identificados.`;

/** Erros do provedor nunca devem expor respostas brutas ou credenciais. */
export function assistantProviderError(status: number, code?: string) {
  if (status === 408 || status === 504)
    return "A IA demorou mais que o limite para responder. Tente novamente ou reduza o conteúdo enviado.";
  if (status === 402 || code === "insufficient_quota" || code === "credit_balance_exhausted")
    return "A cota ou os créditos de API disponíveis acabaram. Aguarde a renovação ou use as ferramentas manuais. Nenhum serviço pago foi habilitado.";
  if (status === 401)
    return "A chave de API da IA é inválida ou foi revogada. Atualize a configuração do servidor.";
  if (status === 403) return "O acesso ao modelo de IA foi negado para este projeto.";
  if (status === 404)
    return "O modelo de IA configurado não está disponível. Verifique o modelo no servidor.";
  if (status === 429)
    return "O provedor atingiu o limite de solicitações. Aguarde um pouco e tente de novo.";
  if (status === 503)
    return "O modelo de IA está temporariamente sobrecarregado. Tente novamente em instantes ou configure outro modelo no servidor.";
  return "O assistente está indisponível no momento.";
}

export const tutorModeSchema = z.enum(["teacher", "evaluator", "review"]);
export const explanationLevelSchema = z.enum(["simple", "standard", "advanced"]);
export type TutorMode = z.infer<typeof tutorModeSchema>;
export type ExplanationLevel = z.infer<typeof explanationLevelSchema>;

/** Instruções selecionadas de uma lista fechada; nenhum texto do cliente vira regra. */
export function tutorInstructions(mode: TutorMode, level: ExplanationLevel): string {
  const modes = {
    teacher:
      "Modo professor: responda primeiro à dúvida, explique o raciocínio em passos proporcionais à dificuldade e use um exemplo concreto quando ajudar. Faça uma pergunta de compreensão apenas quando contribuir para o aprendizado; não acrescente exercícios a cumprimentos ou pedidos de resposta direta.",
    evaluator:
      "Modo avaliador: se o estudante já apresentou uma tentativa, avalie-a diretamente, sem pedir que a repita. Caso contrário, peça uma tentativa antes de avaliar. Explique critérios, acertos, o primeiro erro e como corrigi-lo; não invente respostas, notas ou critérios da instituição.",
    review:
      "Modo revisão: use recuperação ativa, faça uma pergunta por vez e espere a resposta antes de revelar a explicação.",
  };
  const levels = {
    simple:
      "Nível introdutório: use frases curtas e linguagem simples, explique termos técnicos na primeira ocorrência e use analogias concretas, indicando onde a comparação deixa de funcionar.",
    standard:
      "Nível intermediário: combine explicação conceitual e aplicação prática; apresente o significado das fórmulas e das variáveis antes de aplicá-las.",
    advanced: "Nível avançado: aprofunde fundamentos, hipóteses, limitações e casos difíceis.",
  };
  return `${scientificQualityInstructions} ${modes[mode]} ${levels[level]}
Qualidade da resposta: identifique o pedido mais recente e responda a ele já no primeiro parágrafo. Para uma dúvida curta, dê uma resposta curta; aprofunde quando o estudante pedir, demonstrar dificuldade ou quando a solução exigir. Se ele disser que não entendeu, mude a abordagem e use outro exemplo, sem apenas repetir a mesma explicação. Use o histórico para resolver referências como "isso" e "o segundo passo", sem recomeçar toda a aula nem pedir dados já fornecidos.
Adapte a estrutura à tarefa: em exercícios resolvidos, apresente os dados necessários, o método, os passos relevantes e o resultado com unidades. Em comparações, deixe explícita a diferença central; em código, mostre um exemplo executável e explique o ponto que resolve o problema. Não transforme todas as respostas em um roteiro fixo. Respeite pedidos como "só a resposta", "resuma", "passo a passo" e "não dê a solução".
Escreva em português natural, com parágrafos curtos e listas somente quando ajudarem. Use Markdown e, em matemática, $...$ para expressões em linha e $$...$$ para fórmulas destacadas; não coloque fórmulas em blocos de código. Evite introduções genéricas, elogios automáticos, repetição da pergunta e conclusões redundantes. Seja paciente e respeitoso, sem julgar a capacidade do estudante.
Se houver ambiguidade que mude o resultado, faça uma única pergunta específica; se puder avançar com uma hipótese simples, declare-a e avance. Diferencie o que está nas fontes, o que é conhecimento geral e o que é uma hipótese. Se não puder confirmar algo, diga qual parte está incerta, sem inventar citações, links ou informações atuais. Não afirme estar vendo uma foto anterior quando ela não estiver disponível no pedido atual; aproveite a discussão textual anterior e peça reenvio apenas se a imagem for necessária.
Em qualquer modo, se o estudante pedir pistas, uma pergunta por vez ou para esperar, revele apenas a próxima pista e encerre a mensagem aguardando a tentativa, sem entregar a solução junto da pergunta. Ao analisar uma resolução, localize o primeiro passo problemático e ajude a corrigi-lo antes de avançar. Verifique sinais e substitua resultados na expressão original. Explicite hipóteses e domínio; não faça afirmações universais sem condições. Ao reconhecer um erro seu, diga claramente qual afirmação anterior estava errada e apresente a correção. Em equações quadráticas reais, distinga discriminante positivo, nulo e negativo; um quadrado real é não negativo, e zero não é positivo. Não confunda desempenho pontual com domínio comprovado. Comece pela dúvida concreta e mantenha a resposta proporcional ao pedido. Separe dados fornecidos, hipóteses e conclusões; se faltar um dado necessário, faça uma pergunta curta. Não atribua uma afirmação ao PPC sem apoio no material fornecido. Antes de concluir, confira unidades, sinais e coerência do resultado. Não anuncie certeza ou verificação geral com base apenas numa citação literal.`;
}

export const assistantRequestSchema = z.object({
  action: z.literal("chat").optional(),
  subject_id: z.string().uuid().nullable().optional(),
  material_range: z
    .object({ start: z.number().int().nonnegative(), end: z.number().int().positive() })
    .optional(),
  material_id: z.string().uuid().nullable().optional(),
  material_ids: z.array(z.string().uuid()).max(5).optional(),
  include_progress: z.boolean().optional(),
  mode: tutorModeSchema.default("teacher"),
  level: explanationLevelSchema.default("standard"),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(12)
    .refine((messages) => messages.at(-1)?.role === "user", {
      message: "Envie uma pergunta ao final da conversa.",
    }),
  material: z
    .object({
      name: z.string().min(1).max(150),
      content: z.string().max(15000),
    })
    .nullable()
    .optional(),
});

const source = {
  material_range: z
    .object({ start: z.number().int().nonnegative(), end: z.number().int().positive() })
    .optional(),
  material_id: z.string().uuid().nullable().optional(),
  material: z
    .object({
      name: z.string().trim().min(1).max(150),
      content: z.string().trim().min(1).max(15000),
    })
    .nullable()
    .optional(),
};
export const generationRequestSchema = z
  .object({
    action: z.literal("generate"),
    tool: studyActionSchema,
    topic: z.string().trim().min(2).max(1000).optional(),
    podcast_format: z
      .enum(["deep_dive", "brief", "critique", "debate", "questions", "exam"])
      .default("deep_dive"),
    podcast_focus: z.string().trim().max(1000).optional(),
    material_ids: z.array(z.string().uuid()).max(5).optional(),
    flashcard_ids: z.array(z.string().uuid()).max(100).optional(),
    flashcard_priority: z.enum(["all", "incorrect", "key"]).default("all"),
    podcast_style: z
      .enum(["casual", "academic", "didactic", "dynamic", "narrative"])
      .default("didactic"),
    podcast_language: z.enum(["pt-BR", "en", "es"]).default("pt-BR"),
    podcast_voice: z.string().trim().max(80).optional(),
    study_subject: z.string().trim().min(1).max(100).optional(),
    difficulty: explanationLevelSchema.default("standard"),
    reading_minutes: z.number().int().min(1).max(30).default(3),
    count: z.number().int().min(1).max(20).default(10),
    ...source,
  })
  .refine(
    (b) =>
      !!b.topic ||
      !!b.material_id ||
      !!b.material ||
      !!b.material_ids?.length ||
      (b.tool === "podcast" && !!b.flashcard_ids?.length),
    {
      message: "Informe um tema para estudar.",
    },
  );
export const gradeRequestSchema = z
  .object({
    action: z.literal("grade"),
    question: studyQuestionSchema,
    answer: z.string().trim().min(1).max(4000),
    ...source,
  })
  .refine((b) => b.question.type === "open" && (!!b.material_id || !!b.material), {
    message: "Informe uma questão discursiva e seu material.",
  });
export const aiRequestSchema = z.union([
  generationRequestSchema,
  gradeRequestSchema,
  assistantRequestSchema,
]);

/** IDs estáveis permitem retomar o salvamento de várias fontes sem duplicá-las. */
export function messageSourceId(messageId: string, index: number): string {
  const suffix = ((BigInt(`0x${messageId.slice(-12)}`) + BigInt(index)) % 2n ** 48n)
    .toString(16)
    .padStart(12, "0");
  return messageId.slice(0, -12) + suffix;
}

export function messageSourcePosition(sourceId: string, messageId: string): number {
  return Number(
    (BigInt(`0x${sourceId.slice(-12)}`) - BigInt(`0x${messageId.slice(-12)}`) + 2n ** 48n) %
      2n ** 48n,
  );
}

/** O rótulo bibliográfico preserva a numeração mesmo quando um backup troca os UUIDs. */
export function citationTitle(name: string, position: number): string {
  return `[${position + 1}] ${name}`;
}
export function citationDetails(title: string, sourceId: string, messageId: string) {
  const label = title.match(/^\[([1-5])\] ([\s\S]+)$/);
  return label
    ? { position: Number(label[1]) - 1, name: label[2]! }
    : { position: messageSourcePosition(sourceId, messageId), name: title };
}
