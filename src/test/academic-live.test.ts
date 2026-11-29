// @vitest-environment node
import { it, expect, vi } from "vitest";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { academicRequest } from "@/lib/ai/academic.server";
import { closeLocalDatabase } from "@/lib/local/database.server";
import { freeAcademicSearch } from "@/lib/ai/academic-search.server";
const cases = [
  {
    identity: {
      institution: "IFSC",
      campus: "Lages",
      course: "Técnico em Mecatrônica",
      modality: "Concomitante",
      phase: 1,
    },
    url: "https://sig.ifsc.edu.br/sigrh/downloadArquivo?idArquivo=285685&key=c7ea0167e292e630373fe94e0c1be42d",
  },
  {
    identity: {
      institution: "IFRS",
      campus: "Canoas",
      course: "Técnico em Desenvolvimento de Sistemas",
      modality: "Integrado",
      phase: 1,
    },
    url: "https://ifrs.edu.br/canoas/wp-content/uploads/sites/6/2024/02/Versao-3-PPC-Tecnico-em-Desenvolvimento-de-Sistemas-Canoas-proposta-2023.pdf",
  },
  {
    identity: {
      institution: "UFSC",
      campus: "Araranguá",
      course: "Engenharia de Computação",
      modality: "Presencial",
      phase: 1,
    },
    url: "https://computacao.paginas.ufsc.br/files/2020/06/PPC2020EngComputacao.pdf",
  },
];
it.skipIf(process.env["PPC_LIVE_TEST"] !== "1")(
  "busca gratuita e análise real de três instituições (sem respostas simuladas)",
  async () => {
    mkdirSync("data", { recursive: true });
    const directory = mkdtempSync(resolve("data/ppc-live-"));
    vi.stubEnv("VITE_BACKEND", "local");
    vi.stubEnv("LOCAL_DATA_DIR", directory);
    vi.stubEnv("AI_BASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("PPC_OFFICIAL_DOMAINS", "ufsc.br,ufpr.br");
    const outcomes = [];
    try {
      for (const c of cases) {
        const trace: unknown[] = [];
        const found = await freeAcademicSearch(c.identity, (event) => trace.push(event));
        const automatic = await academicRequest(
          { action: "academic_search", identity: c.identity },
          "automatic-" + c.identity.institution,
        );
        let result = await academicRequest(
          { action: "academic_search", identity: c.identity, url: c.url },
          "live-test",
        );
        const directDocuments = result.documents.length;
        if (!directDocuments && c.identity.institution === "IFSC")
          result = await academicRequest(
            {
              action: "academic_search",
              identity: c.identity,
              pdf: (await readFile("data/ppc-real/ifsc.pdf")).toString("base64"),
            },
            "live-test",
          );
        const cached = await academicRequest(
          { action: "academic_search", identity: c.identity },
          "another-student",
        );
        outcomes.push({
          institution: c.identity.institution,
          directDocuments,
          automaticDocuments: automatic.documents.length,
          official: result.documents[0]?.official,
          source: c.url,
          freeSearch: found,
          trace,
          documents: result.documents.length,
          subjects: result.documents[0]?.curriculum.subjects.length,
          cached: cached.cached,
          warnings: result.warnings,
        });
      }
      await writeFile("data/ppc-real/live-results.json", JSON.stringify(outcomes, null, 2));
      expect(outcomes.every((o) => o.documents > 0 && (!o.official || o.cached))).toBe(true);
    } finally {
      closeLocalDatabase();
      vi.unstubAllEnvs();
      rmSync(directory, { recursive: true, force: true });
    }
  },
  360000,
);
