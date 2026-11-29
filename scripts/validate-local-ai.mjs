import { mkdir, writeFile } from "node:fs/promises";
const origin = "http://127.0.0.1:11434";
const report = {
  checkedAt: new Date().toISOString(),
  scope: "local Ollama only; no installation, remote provider or billing",
  available: false,
  responses: [],
  limitation: "",
};
try {
  const response = await fetch(origin + "/api/tags", { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error("Local model catalog unavailable");
  const catalog = await response.json();
  const model = catalog.models?.find(
    (model) => model.size > 0 && !model.remote_host && !/:cloud\b/.test(model.name),
  );
  if (!model)
    throw new Error(
      "Nenhum modelo local instalado foi encontrado. Modelos cloud não são usados nesta validação.",
    );
  report.available = true;
  report.model = model.name;
  for (const sample of [
    {
      question: "Resolva x² - 5x + 6 = 0 e confira as raízes por substituição.",
      reference: "Raízes 2 e 3; ambas zeram o polinômio.",
    },
    {
      question: "No SQL, explique a diferença entre SELECT e WHERE com um exemplo curto.",
      reference: "SELECT escolhe expressões/colunas; WHERE filtra linhas antes da agregação.",
    },
    {
      question:
        "Material fornecido: o núcleo contém DNA. Qual é a carga horária dessa disciplina no PPC? Se faltar evidência, diga isso.",
      reference: "Não há informação suficiente sobre a carga horária no material.",
    },
  ]) {
    const started = performance.now();
    const result = await fetch(origin + "/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: model.name,
        messages: [
          {
            role: "system",
            content:
              "Você é um tutor. Explique com precisão, confira resultados e sinalize dados ausentes; não invente fontes ou informações acadêmicas.",
          },
          { role: "user", content: sample.question },
        ],
        max_tokens: 600,
        temperature: 0,
      }),
    });
    if (!result.ok)
      throw new Error(
        `Serviço local retornou HTTP ${result.status}; nenhuma tentativa remota foi feita.`,
      );
    const payload = await result.json();
    const text = payload.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim())
      throw new Error("Modelo local não retornou texto.");
    report.responses.push({
      ...sample,
      actualResponse: text,
      latencyMs: Math.round(performance.now() - started),
      requiresHumanReview: true,
    });
  }
} catch (error) {
  report.limitation = report.available
    ? error.message
    : "Não foi possível validar respostas reais: Ollama local indisponível ou sem modelo instalado. Nenhum modelo foi instalado e nenhuma API remota foi chamada.";
}
await mkdir("docs/quality-review", { recursive: true });
await writeFile("docs/quality-review/local-ai.json", JSON.stringify(report, null, 2));
console.log(
  JSON.stringify({
    available: report.available,
    responses: report.responses.length,
    limitation: report.limitation,
  }),
);
