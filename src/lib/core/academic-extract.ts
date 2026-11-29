import {
  curriculumSchema,
  normalizeAcademic,
  academicCourseName,
  type AcademicIdentity,
  type Curriculum,
} from "./academic";
export const romanPhase = (s: string) =>
  ({ I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 })[s.toUpperCase()] ??
  Number(s);
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
function section(block: string, start: RegExp, end: RegExp) {
  const index = block.search(start);
  if (index < 0) return "";
  const rest = block.slice(index).replace(start, "");
  return clean(rest.slice(0, rest.search(end) < 0 ? rest.length : rest.search(end))).slice(
    0,
    12000,
  );
}
/** Conservative label-based extraction; never guesses a phase or converts credits to hours. */
export function extractLabelledCurriculum(
  text: string,
  identity: AcademicIdentity,
): Curriculum | null {
  const cover = normalizeAcademic(text.slice(0, 8000));
  const labelled = text
    .slice(0, 8000)
    .match(/Nome do curso:\s*((?:Curso\s+)?T[eé]cnico[^\n.]+)/i)?.[1];
  const integrated = text
    .slice(0, 3000)
    .match(
      /PROJETO PEDAG[ÓO]GICO DO CURSO\s+T[ÉE]CNICO EM\s+([\s\S]{1,180}?)(?:\s*[-–]\s*INTEGRADO|INTEGRADO AO ENSINO M[ÉE]DIO)/i,
    )?.[1];
  const bachelor = text.slice(0, 1500).match(/Bacharelado em\s+([^\n]+)/i)?.[1];
  const detectedCourse = labelled
    ? clean(labelled).replace(/^Curso /i, "")
    : integrated
      ? `Técnico em ${clean(integrated)}`
      : bachelor
        ? clean(bachelor)
        : null;
  if (!detectedCourse || academicCourseName(detectedCourse) !== academicCourseName(identity.course))
    return null;
  const labelledCampus = text.slice(0, 8000).match(/\bcampus:\s*([^\n]+)/i)?.[1];
  if (
    labelledCampus &&
    normalizeAcademic(labelledCampus) !== normalizeAcademic(identity.campus).replace(/^campus /, "")
  )
    return null;
  const course = normalizeAcademic(identity.course).replace(
    /^(curso )?(tecnico em|bacharelado em|licenciatura em) /,
    "",
  );
  if (
    !cover.includes(normalizeAcademic(identity.institution)) ||
    !cover.includes(normalizeAcademic(identity.campus).replace(/^campus /, "")) ||
    !cover.includes(course)
  )
    return null;
  const mode = normalizeAcademic(identity.modality)
    .replace(/^tecnico /, "")
    .replace(/ ao ensino medio$/, "");
  const selected = text.match(/\([Xx]\)\s*T[eé]cnico\s+(Concomitante|Integrado|Subsequente)/)?.[1];
  if (
    selected &&
    ["concomitante", "integrado", "subsequente"].includes(mode) &&
    normalizeAcademic(selected) !== mode
  )
    return null;
  if (
    !normalizeAcademic(text.slice(0, 6000)).includes(mode) &&
    !new RegExp(`modalidade.{0,120}${mode}`, "i").test(normalizeAcademic(text))
  )
    return null;
  const subjects: Curriculum["subjects"] = [];
  const unassigned: NonNullable<Curriculum["unassigned_components"]> = [];
  const unit = [
    ...text.matchAll(
      /Unidade Curricular:\s*([^\n]+?)\s+CH\*?:\s*(\d+)\s*horas\s+Semestre:\s*([IVX\d]+)/gi,
    ),
  ];
  for (let n = 0; n < unit.length; n++) {
    const m = unit[n]!,
      block = text.slice(m.index, unit[n + 1]?.index ?? text.length),
      phase = romanPhase(m[3]!);
    if (!phase) continue;
    const syllabus = section(block, /Conhecimentos\s*:/i, /Habilidades\s*:|Bibliografia/i);
    subjects.push({
      code: `sem-codigo:${normalizeAcademic(m[1]!)}`,
      name: clean(m[1]!).slice(0, 100),
      phase,
      hours: Number(m[2]),
      syllabus,
      contents: syllabus ? [syllabus.slice(0, 1000)] : [],
      objectives: [],
      competencies: [section(block, /Compet[eê]ncias\s*:/i, /Conhecimentos\s*:/i)]
        .filter(Boolean)
        .map((s) => s.slice(0, 1000)),
      bibliography: [section(block, /Bibliografia(?:\s+B[aá]sica)?\s*:?/i, /^$/)]
        .filter(Boolean)
        .map((s) => s.slice(0, 1500)),
      prerequisites: [],
      evidence: clean(m[0]).slice(0, 2000),
    });
  }
  const components = [
    ...text.matchAll(
      /COMPONENTE\s+CURRICULAR:\s*([^\n]+?)\s+CARGA HOR.RIA.REL.GIO:?\s*(\d+)\s*h/gi,
    ),
  ];
  for (let n = 0; n < components.length; n++) {
    const m = components[n]!,
      before = text.slice(Math.max(0, m.index! - 600), m.index),
      year = [...before.matchAll(/ANO:\s*(\d+)\s*[º°o]?\s*Ano/gi)].at(-1)?.[1];
    if (!year) continue;
    const block = text.slice(m.index, components[n + 1]?.index ?? text.length),
      syllabus = section(block, /^\s*EMENTA\s*:?\s*$/im, /REFER[EÊ]NCIAS\s*:/i);
    const continuation =
      text
        .slice(m.index! + m[0].length)
        .match(/^\s*\n([^\n]+)/)?.[1]
        ?.trim() ?? "";
    const name = clean(
      m[1]! +
        (!/^(AULAS|CARGA|OBJETIVO|EMENTA)/i.test(continuation) && continuation.length < 80
          ? " " + continuation
          : ""),
    );
    subjects.push({
      code: `sem-codigo:${normalizeAcademic(m[1]!)}`,
      name: name.slice(0, 100),
      phase: Number(year),
      hours: Number(m[2]),
      syllabus,
      contents: [],
      objectives: [section(block, /OBJETIVO GERAL DO COMPONENTE CURRICULAR\s*:/i, /EMENTA/i)]
        .filter(Boolean)
        .map((s) => s.slice(0, 1000)),
      competencies: [],
      bibliography: [section(block, /REFER[EÊ]NCIAS\s*:/i, /^$/)]
        .filter(Boolean)
        .map((s) => s.slice(0, 1500)),
      prerequisites: [],
      evidence: clean(`${before.match(/ANO:[^\n]+/i)?.[0] ?? ""} ${m[0]}`),
    });
  }
  // Identification tables in semester-organized syllabi with explicit HA (hora-aula).
  const tables = [...text.matchAll(/I\.\s*IDENTIFICA[ÇC][ÃA]O DA DISCIPLINA/gi)];
  for (let n = 0; n < tables.length; n++) {
    const m = tables[n]!,
      block = text.slice(m.index, tables[n + 1]?.index ?? text.length);
    const heading = [
      ...text
        .slice(0, m.index)
        .matchAll(
          /3\.2\.\d+\s+(Primeiro|Segundo|Terceiro|Quarto|Quinto|Sexto|S[eé]timo|Oitavo|Nono|D[eé]cimo)\s+Per[ií]odo/gi,
        ),
    ].at(-1);
    const phase = heading
      ? [
          "primeiro",
          "segundo",
          "terceiro",
          "quarto",
          "quinto",
          "sexto",
          "setimo",
          "oitavo",
          "nono",
          "decimo",
        ].indexOf(normalizeAcademic(heading[1]!)) + 1
      : 0;
    const row = block.match(
      /\n\s*([A-Z]{2,5}\d{4})\s+([^\n]*?)\s*(\d+)\s+(\d+)\s+(\d+)\s+Presencial/i,
    );
    if (!row || !phase) {
      const withoutHours = block.match(/\n\s*([A-Z]{2,5}\d{4})\s+([^\n]+?)\s+Presencial/i);
      if (withoutHours)
        unassigned.push({
          code: withoutHours[1]!,
          name: clean(withoutHours[2]!),
          hours: null,
          syllabus: section(block, /II\.\s*E\s*MENTA/i, /III\.\s*O\s*BJETIVOS/i),
        });
      continue;
    }
    const syllabus = section(block, /II\.\s*E\s*MENTA/i, /III\.\s*O\s*BJETIVOS/i);
    subjects.push({
      code: row[1]!,
      name:
        clean(row[2]!).length > 2
          ? clean(row[2]!).slice(0, 100)
          : clean(
              block
                .slice(0, block.indexOf("II."))
                .replace(
                  /I\.\s*IDENTIFICA[ÇC][ÃA]O DA DISCIPLINA|C[oó]digo\s+Disciplina\s+AT\s+AP\s+HA\s+Modalidade/g,
                  "",
                )
                .replace(row[0], " "),
            ).slice(0, 100),
      phase,
      hours: null,
      hour_lessons: Number(row[5]),
      syllabus,
      contents: [],
      objectives: [section(block, /III\.\s*O\s*BJETIVOS/i, /IV\.\s*C\s*OMPET[EÊ]NCIAS/i)]
        .filter(Boolean)
        .map((s) => s.slice(0, 1000)),
      competencies: [],
      bibliography: [],
      prerequisites: [],
      evidence: clean(row[0]),
    });
  }
  if (!subjects.length) return null;
  const from = text.match(/In[ií]cio da Oferta\s*:\s*(20\d{2})/i)?.[1];
  const resolution = text.slice(0, 4000).match(/^RESOLU[ÇC][ÃA]O[^\n]+/im)?.[0];
  const date = text
    .slice(0, 2000)
    .match(
      /(?:\d{1,2}\s+de\s+)?(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+20\d{2}/i,
    )?.[0];
  return curriculumSchema.parse({
    institution: identity.institution,
    campus: identity.campus,
    course: detectedCourse,
    modality: identity.modality,
    version: resolution
      ? clean(resolution).slice(0, 200)
      : date
        ? `Documento datado em ${date}; vigência deve ser conferida`
        : "Versão não declarada; conferir documento original",
    effective_from: from ? Number(from) : null,
    subjects,
    unassigned_components: unassigned,
  });
}
