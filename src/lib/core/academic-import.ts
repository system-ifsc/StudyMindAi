import {
  academicKey,
  academicMaterial,
  matchesAcademic,
  phaseSubjects,
  normalizeAcademic,
  type AcademicIdentity,
  type AcademicProfile,
  type AcademicDocument,
} from "./academic";
import type { Subject, Material, StudySession } from "./types";
import { academicEducationPriority } from "./academic-discovery";

export function academicSubjectKey(p: AcademicProfile, code: string) {
  const c = p.document.curriculum;
  return [
    academicKey({ ...c, phase: 1 }),
    c.version,
    p.document.source_sha256 ?? p.document.source_url ?? p.document.id,
    normalizeAcademic(code),
    String(p.identity.phase),
  ].join("|");
}
/** Stable IDs are scoped to the owner; no name-based matching or cross-account references. */
export function academicUuid(value: string) {
  const words = [2166136261, 2246822507, 3266489909, 668265263]
    .map((seed) => {
      let h = seed;
      for (let i = 0; i < value.length; i++) {
        h ^= value.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16).padStart(8, "0");
    })
    .join("");
  return `${words.slice(0, 8)}-${words.slice(8, 12)}-4${words.slice(13, 16)}-a${words.slice(17, 20)}-${words.slice(20, 32)}`;
}
export function checkAcademicSelection(identity: AcademicIdentity, document: AcademicDocument) {
  if (!matchesAcademic(identity, document.curriculum))
    throw new Error("O PPC não corresponde ao perfil selecionado.");
  if (
    identity.entry_year !== undefined &&
    document.curriculum.effective_from !== null &&
    identity.entry_year < document.curriculum.effective_from
  )
    throw new Error("Este PPC inicia após seu ano de ingresso. Escolha uma versão aplicável.");
  if (!phaseSubjects({ identity, document }).length)
    throw new Error("A fase selecionada não consta neste PPC.");
}
export function academicRows(owner: string, p: AcademicProfile) {
  checkAcademicSelection(p.identity, p.document);
  const subjects: Subject[] = [],
    materials: Material[] = [];
  for (const s of phaseSubjects(p)) {
    const key = academicSubjectKey(p, s.code);
    const id = academicUuid(`${owner}|subject|${key}`);
    if (subjects.some((x) => x.id === id))
      throw new Error("O PPC contém códigos de disciplina duplicados nesta fase.");
    subjects.push({
      id,
      name: s.name,
      color: "#6366f1",
      academic_key: key,
      academic_phase: s.phase,
      academic_hours: s.hours,
    });
    materials.push({
      id: academicUuid(`${owner}|material|${key}`),
      subject_id: id,
      name: `PPC ${p.document.curriculum.version} · ${s.name}`.slice(0, 150),
      kind: "txt",
      content: academicMaterial(p, s),
      academic_key: key,
    });
  }
  return { subjects, materials };
}
export function academicSuggestions(
  documents: AcademicDocument[],
  identity: Partial<AcademicIdentity>,
  field: "institution" | "campus" | "course" | "modality" | "phase",
) {
  const order = ["institution", "campus", "course", "modality", "phase"] as const;
  const previous = order.slice(0, order.indexOf(field));
  const matches = documents.filter((d) =>
    previous.every(
      (k) =>
        k === "phase" ||
        !identity[k] ||
        (k === "institution"
          ? [d.curriculum.institution, ...(d.curriculum.institution_aliases ?? [])].some(
              (v) => normalizeAcademic(v) === normalizeAcademic(identity[k]!),
            )
          : normalizeAcademic(d.curriculum[k]) === normalizeAcademic(identity[k]!)),
    ),
  );
  return [
    ...new Set(
      matches.flatMap((d) =>
        field === "phase"
          ? d.curriculum.subjects.map((s) => String(s.phase))
          : [d.curriculum[field]],
      ),
    ),
  ].sort((a, b) => {
    const priority = (value: string) =>
      Math.max(
        0,
        ...matches
          .filter((d) => field !== "phase" && d.curriculum[field] === value)
          .map((d) => academicEducationPriority(`${d.curriculum.course} ${d.curriculum.modality}`)),
      );
    return priority(b) - priority(a) || a.localeCompare(b, "pt-BR");
  });
}
export function prioritizeAcademicSubjects<T extends Subject>(
  subjects: T[],
  p?: AcademicProfile | null,
) {
  if (!p) return subjects;
  const active = new Set(phaseSubjects(p).map((s) => academicSubjectKey(p, s.code)));
  return [...subjects].sort(
    (a, b) => Number(active.has(b.academic_key ?? "")) - Number(active.has(a.academic_key ?? "")),
  );
}
export function academicStudyNeeds(
  p: AcademicProfile,
  subjects: Subject[],
  sessions: StudySession[],
  minutes: number,
) {
  const active = prioritizeAcademicSubjects(subjects, p).filter(
    (s) =>
      s.academic_key &&
      phaseSubjects(p).some((c) => academicSubjectKey(p, c.code) === s.academic_key),
  );
  const weights = active.map((s) => ({
    subject: s,
    weight:
      Math.max(1, s.academic_hours ?? 30) /
      (1 + sessions.filter((x) => x.subject_id === s.id).reduce((n, x) => n + x.minutes, 0) / 60),
  }));
  const total = weights.reduce((n, x) => n + x.weight, 0);
  return weights.map((x) => ({
    subject: x.subject,
    minutes: Math.max(0, Math.floor((minutes * x.weight) / total / 5) * 5),
    contents:
      phaseSubjects(p).find((s) => academicSubjectKey(p, s.code) === x.subject.academic_key)
        ?.contents ?? [],
  }));
}

export function prioritizeAcademicMaterials<T extends Material>(
  materials: T[],
  p?: AcademicProfile | null,
) {
  if (!p) return materials;
  const active = new Set(phaseSubjects(p).map((s) => academicSubjectKey(p, s.code)));
  return [...materials].sort(
    (a, b) => Number(active.has(b.academic_key ?? "")) - Number(active.has(a.academic_key ?? "")),
  );
}

export function academicDefaultMaterial(materials: Material[], p?: AcademicProfile | null) {
  if (!p) return undefined;
  const keys = new Set(phaseSubjects(p).map((s) => academicSubjectKey(p, s.code)));
  return materials.find((m) => m.academic_key && keys.has(m.academic_key));
}
