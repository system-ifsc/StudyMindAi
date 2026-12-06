import { questionsForCourse } from "./courses";
import { z } from "zod";
import type { Profile, Subject, Material } from "./types";
import { academicSubjectKey, academicUuid } from "./academic-import";
import { phaseSubjects, academicCourseName, normalizeAcademic } from "./academic";

export const educationSchema = z
  .object({
    level: z.enum(["technical", "secondary", "primary"]),
    year: z.number().int().min(1).max(30),
    course_name: z.string().trim().min(1).max(150),
    extra_subjects: z.array(z.string().trim().min(1).max(100)).max(40).default([]),
  })
  .superRefine((value, ctx) => {
    const max = value.level === "primary" ? 9 : value.level === "secondary" ? 3 : 30;
    if (value.year > max)
      ctx.addIssue({ code: "custom", path: ["year"], message: "Ano escolar inválido." });
  });
export type Education = z.infer<typeof educationSchema>;

/** Formação comum; a parte diversificada depende da escola e deve ser conferida. */
export function schoolSubjects(education: Education): string[] {
  if (education.level === "technical") return [];
  const common = [
    "Língua Portuguesa",
    "Matemática",
    "Arte",
    "Educação Física",
    "História",
    "Geografia",
  ];
  const specific =
    education.level === "secondary"
      ? ["Língua Inglesa", "Biologia", "Física", "Química", "Filosofia", "Sociologia"]
      : ["Ciências", ...(education.year >= 6 ? ["Língua Inglesa"] : [])];
  return [
    ...new Set([
      ...common,
      ...specific,
      "Educação Digital / Computação",
      ...education.extra_subjects,
    ]),
  ];
}
export function schoolSubjectRows(owner: string, education: Education): Subject[] {
  return schoolSubjects(education).map((name) => ({
    id: academicUuid(`${owner}|school|${education.level}|${education.year}|${name}`),
    name,
    color: "teal",
    academic_phase: education.year,
    academic_key: `school|${education.level}|${education.year}|${name}`,
  }));
}
/** Filter presentation only: records and study history are never deleted. */
export function visibleEducationSubjects(subjects: Subject[], profile?: Profile | null): Subject[] {
  const education = profile?.education;
  if (!education) return subjects;
  if (education.level === "technical") {
    const academic = profile.academic;
    if (
      !academic ||
      academic.identity.phase !== education.year ||
      academicCourseName(academic.identity.course) !== academicCourseName(education.course_name)
    )
      return subjects.filter((s) => !!s.academic_key?.startsWith(educationScopeKey(profile!)!));
    const keys = new Set(phaseSubjects(academic).map((s) => academicSubjectKey(academic, s.code)));
    return subjects.filter(
      (s) =>
        keys.has(s.academic_key ?? "") ||
        !!s.academic_key?.startsWith(educationScopeKey(profile!)!),
    );
  }
  const prefix = `school|${education.level}|${education.year}|`;
  return subjects.filter(
    (s) =>
      (!s.academic_key &&
        schoolSubjects(education).some(
          (name) => normalizeAcademic(name) === normalizeAcademic(s.name),
        )) ||
      !!s.academic_key?.startsWith(prefix) ||
      !!s.academic_key?.startsWith(educationScopeKey(profile!)!),
  );
}

export function visibleEducationMaterials(
  materials: Material[],
  profile?: Profile | null,
): Material[] {
  if (!profile?.education) return materials;
  if (profile.education.level !== "technical")
    return materials.filter(
      (m) =>
        !m.academic_key ||
        m.academic_key.startsWith(
          `school|${profile.education!.level}|${profile.education!.year}|`,
        ) ||
        m.academic_key.startsWith(educationScopeKey(profile)!),
    );
  const academic = profile.academic;
  const active =
    academic &&
    academic.identity.phase === profile.education.year &&
    academicCourseName(academic.identity.course) ===
      academicCourseName(profile.education.course_name)
      ? new Set(phaseSubjects(academic).map((s) => academicSubjectKey(academic, s.code)))
      : new Set<string>();
  return materials.filter(
    (m) =>
      !m.academic_key ||
      active.has(m.academic_key) ||
      m.academic_key.startsWith(educationScopeKey(profile)!),
  );
}

/** One source of truth for the selected course across menus, practice and AI. */
export function selectedEducationCourse(profile?: Profile | null): string {
  return (
    profile?.education?.course_name ?? profile?.academic?.identity.course ?? profile?.course ?? ""
  );
}
export function educationScopeKey(profile: Profile): string | null {
  const e = profile.education;
  return e ? `study|${e.level}|${academicCourseName(e.course_name)}|${e.year}|` : null;
}
/** Each manual record has its own identity while retaining course/year filtering. */
export function manualEducationKey(profile: Profile, recordId: string): string | null {
  const scope = educationScopeKey(profile);
  return scope ? `${scope}manual|${recordId}` : null;
}
export function educationQuestions<T extends { topic: string }>(
  questions: T[],
  profile?: Profile | null,
): T[] {
  if (!profile) return [];
  const e = profile.education;
  if (!e) return questionsForCourse(questions, selectedEducationCourse(profile));
  const names =
    e.level === "technical"
      ? profile.academic &&
        academicCourseName(profile.academic.identity.course) === academicCourseName(e.course_name)
        ? phaseSubjects({
            ...profile.academic,
            identity: { ...profile.academic.identity, phase: e.year },
          }).map((s) => s.name)
        : []
      : schoolSubjects(e);
  const allowed = new Set(names.map(normalizeAcademic));
  return questions.filter(
    (q) => q.topic === "Técnicas de Estudo" || allowed.has(normalizeAcademic(q.topic)),
  );
}
export function educationAllowsCourse(profile: Profile, course: string): boolean {
  return academicCourseName(selectedEducationCourse(profile)) === academicCourseName(course);
}
export function filterEducationReferences<T>(
  rows: T[],
  subjects: Subject[],
  profile?: Profile | null,
): T[] {
  if (!profile?.education) return rows;
  const active = new Set(visibleEducationSubjects(subjects, profile).map((s) => s.id));
  return rows.filter((row) => {
    const reference = row as { subject_id?: string | null };
    return !reference.subject_id || active.has(reference.subject_id);
  });
}
