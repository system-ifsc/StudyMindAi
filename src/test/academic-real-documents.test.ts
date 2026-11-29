// @vitest-environment node
import { it, expect } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { academicPdfText } from "@/lib/ai/academic-document.server";
import { extractLabelledCurriculum } from "@/lib/core/academic-extract";
const cases = [
  {
    id: "ifsc",
    institution: "IFSC",
    campus: "Lages",
    course: "Técnico em Mecatrônica",
    modality: "Concomitante",
    phase: 1,
  },
  {
    id: "ifrs",
    institution: "IFRS",
    campus: "Canoas",
    course: "Técnico em Desenvolvimento de Sistemas",
    modality: "Integrado",
    phase: 1,
  },
  {
    id: "ufsc",
    institution: "UFSC",
    campus: "Araranguá",
    course: "Engenharia de Computação",
    modality: "Presencial",
    phase: 1,
  },
];
it.skipIf(process.env["PPC_REAL_FILES"] !== "1")(
  "extrai três PDFs oficiais reais baixados, sem simular provedor",
  async () => {
    const report = [];
    for (const c of cases) {
      const source = await academicPdfText(
        new Uint8Array(await readFile(`data/ppc-real/${c.id}.pdf`)),
      );
      await writeFile(`data/ppc-real/${c.id}-server.txt`, source.text);
      const curriculum = extractLabelledCurriculum(source.text, c);
      if (curriculum)
        await writeFile(
          `data/ppc-real/${c.id}-curriculum.json`,
          JSON.stringify(curriculum, null, 2),
        );
      expect(curriculum).not.toBeNull();
      const first = curriculum!.subjects.filter((s) => s.phase === 1);
      if (c.id === "ifsc") {
        expect(first.map((s) => [s.name, s.hours])).toEqual([
          ["Cálculo Técnico", 80],
          ["Informática", 40],
          ["Desenho Técnico", 40],
          ["Metrologia", 40],
          ["Eletricidade", 80],
          ["Linguagem e Comunicação", 40],
        ]);
        expect(first.every((s) => s.syllabus.length > 30)).toBe(true);
      }
      if (c.id === "ifrs") {
        expect(first).toHaveLength(11);
        expect(first.map((s) => s.hours)).toEqual([66, 66, 100, 66, 100, 66, 66, 66, 66, 66, 100]);
        expect(first.find((s) => s.name === "Lógica de Programação")?.syllabus).toContain(
          "algoritmos",
        );
      }
      if (c.id === "ufsc") {
        expect(first.map((s) => [s.code, s.hour_lessons, s.hours])).toEqual([
          ["DEC7546", 72, null],
          ["FQM7103", 72, null],
          ["DEC7070", 36, null],
          ["DEC0012", 108, null],
          ["FQM7001", 72, null],
        ]);
        expect(first[0]?.syllabus).toContain("Álgebra de Boole");
      }
      report.push({
        version: curriculum!.version,
        effective_from: curriculum!.effective_from,
        id: c.id,
        pages: source.pages,
        sha256: source.sha256,
        subjects: curriculum?.subjects.length ?? 0,
        first: curriculum?.subjects
          .filter((s) => s.phase === 1)
          .map((s) => ({
            code: s.code,
            name: s.name,
            hours: s.hours,
            hour_lessons: s.hour_lessons,
            syllabus: s.syllabus.slice(0, 120),
          })),
      });
    }
    await writeFile("data/ppc-real/comparison.json", JSON.stringify(report, null, 2));
    console.info("REAL DOCUMENTS", JSON.stringify(report));
    expect(report.every((r) => r.subjects > 0)).toBe(true);
  },
  120000,
);
