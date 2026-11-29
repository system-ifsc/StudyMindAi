// @vitest-environment node
import { it, expect } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { freeAcademicSearch } from "@/lib/ai/academic-search.server";
import { isOfficialAcademicUrl } from "@/lib/core/academic";
import { fetchAcademicDocument, academicPdfText } from "@/lib/ai/academic-document.server";
import { extractLabelledCurriculum } from "@/lib/core/academic-extract";

const cases = [
  {
    institution: "IFSC",
    campus: "Lages",
    course: "Técnico em Mecatrônica",
    modality: "Concomitante",
  },
  {
    institution: "IFRS",
    campus: "Canoas",
    course: "Técnico em Desenvolvimento de Sistemas",
    modality: "Integrado",
  },
  {
    institution: "Universidade Tecnológica Federal do Paraná (UTFPR)",
    campus: "Curitiba",
    course: "Bacharelado em Sistemas de Informação",
    modality: "Presencial",
  },
];
it.skipIf(process.env["PPC_DISCOVERY_LIVE"] !== "1").each(cases)(
  "descobre fontes sem cache ou URLs fornecidas: $institution / $course",
  async (identity) => {
    const trace: unknown[] = [];
    const sources = await freeAcademicSearch(identity, (event) => trace.push(event));
    let sourceValidation: Record<string, unknown> = { attempted: false };
    if (sources[0])
      try {
        const source = await fetchAcademicDocument(sources[0].url);
        const pdf = source.bytes.subarray(0, 5).toString() === "%PDF-";
        sourceValidation = { attempted: true, readable: true, pdf, url: source.url };
        if (pdf) {
          const text = await academicPdfText(source.bytes);
          const curriculum = extractLabelledCurriculum(text.text, { ...identity, phase: 1 });
          sourceValidation["sha256"] = text.sha256;
          sourceValidation["extractedSubjects"] = curriculum?.subjects.length ?? 0;
          sourceValidation["firstPhaseSubjects"] =
            curriculum?.subjects
              .filter((s) => s.phase === 1)
              .map((s) => ({ name: s.name, hours: s.hours })) ?? [];
        }
      } catch (error) {
        sourceValidation = { attempted: true, readable: false, error: (error as Error).message };
      }
    const outcome = {
      identity,
      noCache: true,
      suppliedDocumentUrls: false,
      sources,
      trace,
      success: sources.length > 0,
      sourceValidation,
      checkedAt: new Date().toISOString(),
    };
    await mkdir("data/ppc-real", { recursive: true });
    let previous: { identity: typeof identity }[] = [];
    try {
      previous = JSON.parse(await readFile("data/ppc-real/discovery-final-results.json", "utf8"));
    } catch {
      /* first opt-in run */
    }
    const outcomes = [
      ...previous.filter((item) => item.identity.institution !== identity.institution),
      outcome,
    ];
    await writeFile(
      "data/ppc-real/discovery-final-results.json",
      JSON.stringify(outcomes, null, 2),
    );
    expect(sources.every((s) => isOfficialAcademicUrl(s.url, []))).toBe(true);
    // A zero-result live case is a failure to discover, never a simulated success.
    expect(sources.length).toBeGreaterThan(0);
  },
  120000,
);
