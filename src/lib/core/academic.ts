import { z } from "zod";
const text = z.string().trim().min(1).max(200);
export const academicIdentitySchema = z.object({
  institution: text,
  campus: text,
  course: text,
  modality: text,
  phase: z.number().int().min(1).max(30),
  entry_year: z.number().int().min(1950).max(2200).optional(),
});
export const curriculumSchema = z.object({
  institution_aliases: z.array(text).max(20).optional(),
  unassigned_components: z
    .array(
      z.object({
        code: text,
        name: text,
        hours: z.number().nullable(),
        syllabus: z.string().max(12000),
      }),
    )
    .max(100)
    .optional(),
  institution: text,
  campus: text,
  course: text,
  modality: text,
  version: text,
  effective_from: z.number().int().min(1950).max(2200).nullable(),
  subjects: z
    .array(
      z.object({
        code: text,
        name: z.string().trim().min(1).max(100),
        phase: z.number().int().min(1).max(30),
        hours: z.number().min(0).max(5000).nullable(),
        hour_lessons: z.number().min(0).max(5000).optional(),
        syllabus: z.string().max(12000),
        contents: z.array(z.string().max(1000)).max(100),
        objectives: z.array(z.string().max(1000)).max(50),
        competencies: z.array(z.string().max(1000)).max(50),
        bibliography: z.array(z.string().max(1500)).max(100),
        prerequisites: z.array(text).max(40),
        evidence: z.string().min(10).max(2000),
      }),
    )
    .min(1)
    .max(500),
});
export type AcademicIdentity = z.infer<typeof academicIdentitySchema>;
export type Curriculum = z.infer<typeof curriculumSchema>;
export interface AcademicDocument {
  extraction_method?: string | undefined;
  source_sha256?: string | undefined;
  id: string;
  identity_key: string;
  source_url: string | null;
  checked_at: string;
  expires_at: string;
  official: boolean;
  curriculum: Curriculum;
}
export interface AcademicProfile {
  identity: AcademicIdentity;
  document: AcademicDocument;
}
export const normalizeAcademic = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function academicKey(i: AcademicIdentity) {
  return [i.institution, i.campus, i.course, i.modality].map(normalizeAcademic).join("|");
}
export function academicCourseName(value: string) {
  return normalizeAcademic(value)
    .replace(/\btec\b/g, "tecnico")
    .replace(/\bciencias\b/g, "ciencia")
    .replace(/^curso (de |em )?/, "")
    .replace(/^(tecnico|bacharelado|licenciatura|tecnologia) (em |de )?/, "")
    .replace(
      / integrado ao ensino medio$| concomitante( ao ensino medio)?$| subsequente( ao ensino medio)?$/,
      "",
    )
    .trim();
}
export function academicModality(value: string) {
  return normalizeAcademic(value)
    .replace(/^(curso )?tecnico /, "")
    .replace(/ (ao ensino medio|ao ensino medio presencial)$/, "");
}
export function matchesAcademic(i: AcademicIdentity, c: Curriculum) {
  const institutionMatches = [c.institution, ...(c.institution_aliases ?? [])].some(
    (name) => normalizeAcademic(name) === normalizeAcademic(i.institution),
  );
  const level = (s: string) =>
    normalizeAcademic(s).match(/\b(tecnico|bacharelado|licenciatura|engenharia|tecnologia)\b/)?.[1];
  const a = level(i.course),
    b = level(c.course);
  const campus = (v: string) => normalizeAcademic(v).replace(/^campus /, "");
  return (
    institutionMatches &&
    campus(i.campus) === campus(c.campus) &&
    (!a || !b || a === b) &&
    academicCourseName(i.course) === academicCourseName(c.course) &&
    academicModality(i.modality) === academicModality(c.modality)
  );
}

export function phaseSubjects(p: AcademicProfile) {
  return p.document.curriculum.subjects.filter((s) => s.phase === p.identity.phase);
}
export function academicMaterial(p: AcademicProfile, s: Curriculum["subjects"][number]) {
  return [
    `PPC: ${p.document.curriculum.course} — ${p.document.curriculum.version}`,
    `Fonte: ${p.document.source_url ?? "PDF enviado pelo estudante (origem não verificada)"}`,
    `Consultado: ${p.document.checked_at}`,
    `Disciplina: ${s.name}; fase ${s.phase}; carga horária: ${s.hours ?? "não informada"}`,
    `Horas-aula: ${s.hour_lessons ?? "não informadas"} (não convertidas para horas-relógio)`,
    `Ementa: ${s.syllabus}`,
    ...s.contents,
    ...s.objectives,
    ...s.competencies,
    `Pré-requisitos: ${s.prerequisites.join("; ")}`,
    `Bibliografia: ${s.bibliography.join("; ")}`,
  ].join("\n");
}
export function academicContext(p?: AcademicProfile | null) {
  if (!p) return "";
  const selected = phaseSubjects(p),
    subjects: unknown[] = [];
  const header = {
    identity: p.identity,
    source: p.document.source_url,
    version: p.document.curriculum.version,
    checked_at: p.document.checked_at,
    official: p.document.official,
    context_is_excerpt: true,
    notice:
      "Contexto resumido para orientação. Consulte os materiais do PPC para a ementa integral; não preencha lacunas por suposição.",
  };
  for (const s of selected) {
    const row = {
      code: s.code,
      name: s.name,
      phase: s.phase,
      hours: s.hours,
      hour_lessons: s.hour_lessons,
      syllabus_excerpt: s.syllabus.slice(0, 1000),
    };
    if (JSON.stringify({ ...header, subjects: [...subjects, row] }).length > 18000) break;
    subjects.push(row);
  }
  return JSON.stringify({
    ...header,
    subjects,
    omitted_subjects: selected.length - subjects.length,
  });
}

export function isOfficialAcademicUrl(value: string, extraDomains: string[] = []) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      (!u.port || u.port === "443") &&
      (/\.(edu|gov)\.br$/.test(u.hostname) ||
        extraDomains.some((d) => u.hostname === d || u.hostname.endsWith("." + d)))
    );
  } catch {
    return false;
  }
}

export const academicProfileSchema = z.object({
  identity: academicIdentitySchema,
  document: z.object({
    extraction_method: z.string().optional(),
    source_sha256: z.string().optional(),
    id: z.string(),
    identity_key: z.string(),
    source_url: z.string().nullable(),
    checked_at: z.string(),
    expires_at: z.string(),
    official: z.boolean(),
    curriculum: curriculumSchema,
  }),
});

export function rankAcademicDocuments(documents: AcademicDocument[], entryYear?: number) {
  return [...documents].sort((a, b) => {
    const applicable = (d: AcademicDocument) =>
      entryYear === undefined ||
      d.curriculum.effective_from === null ||
      d.curriculum.effective_from <= entryYear;
    return (
      Number(applicable(b)) - Number(applicable(a)) ||
      (b.curriculum.effective_from ?? 0) - (a.curriculum.effective_from ?? 0)
    );
  });
}
export function academicImportPlan(
  profile: AcademicProfile,
  subjects: import("./types").Subject[],
  materials: import("./types").Material[],
  newId: () => string,
) {
  const selected = phaseSubjects(profile);
  if (!selected.length)
    throw new Error("O documento não contém disciplinas identificadas para esta fase.");
  const newSubjects: import("./types").Subject[] = [];
  const newMaterials: import("./types").Material[] = [];
  for (const s of selected) {
    const key = [
      academicKey({ ...profile.document.curriculum, phase: 1 }),
      profile.document.curriculum.version,
      profile.document.source_sha256 ?? profile.document.source_url ?? profile.document.id,
      s.code,
    ].join("|");
    let subject = [...subjects, ...newSubjects].find((x) => x.academic_key === key);
    if (!subject) {
      subject = { id: newId(), name: s.name, color: "#6366f1", academic_key: key };
      newSubjects.push(subject);
    }
    const name = `PPC ${profile.document.curriculum.version} · ${s.name}`.slice(0, 150);
    if (
      ![...materials, ...newMaterials].some(
        (m) => m.academic_key === key && m.subject_id === subject.id,
      )
    )
      newMaterials.push({
        id: newId(),
        name,
        kind: "txt",
        subject_id: subject.id,
        content: academicMaterial(profile, s),
        academic_key: key,
      });
  }
  return { subjects: newSubjects, materials: newMaterials };
}
