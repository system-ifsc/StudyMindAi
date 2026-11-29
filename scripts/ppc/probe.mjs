const key = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
console.log(
  JSON.stringify({
    environment: Object.fromEntries(
      [
        "GEMINI_API_KEY",
        "AI_API_KEY",
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "DATABASE_URL",
      ].map((k) => [k, Boolean(process.env[k])]),
    ),
    configuredModel: process.env.GEMINI_PPC_MODEL || process.env.AI_MODEL,
  }),
);
const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
  headers: { "x-goog-api-key": key },
});
const data = await response.json();
console.log(
  JSON.stringify({
    modelsStatus: response.status,
    models: data.models
      ?.filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
      .map((m) => m.name),
  }),
);
const configured = process.env.GEMINI_PPC_MODEL || process.env.AI_MODEL;
for (const model of [...new Set([configured, "gemini-3.8-flash"])].filter(Boolean)) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: "Localize o projeto pedagógico oficial do curso Técnico em Mecatrônica concomitante do IFSC câmpus Lages. Informe o link oficial direto do PPC.",
              },
            ],
          },
        ],
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: 3000 },
      }),
    },
  );
  const j = await r.json();
  console.log(
    JSON.stringify({
      model,
      status: r.status,
      error: j.error
        ? {
            status: j.error.status,
            message: String(j.error.message).replaceAll(key, "[redacted]").slice(0, 1800),
          }
        : undefined,
      candidate: j.candidates?.[0],
    }),
  );
  if (r.ok) break;
}
if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  for (const path of ["academic_documents?select=id&limit=1", "profiles?select=academic&limit=0"]) {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    console.log(JSON.stringify({ supabaseReadOnly: path, status: r.status }));
  }
}
