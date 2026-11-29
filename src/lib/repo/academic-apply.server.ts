import { academicIdentitySchema, academicProfileSchema } from "@/lib/core/academic";
import { academicRows, checkAcademicSelection } from "@/lib/core/academic-import";
import {
  getAcademicCandidate,
  academicServiceClient,
  storeAcademicCandidate,
} from "./academic.server";
import type { Repo } from "./types";
import { educationAllowsCourse } from "@/lib/core/education";
import { z } from "zod";
export async function applyAcademicSelection(raw: unknown, owner: string, repo: Repo) {
  const body = z
    .object({ document_id: z.string().uuid(), identity: academicIdentitySchema })
    .parse(raw);
  const profile = await repo.getProfile();
  if (
    profile.education &&
    (profile.education.level !== "technical" ||
      !educationAllowsCourse(profile, body.identity.course))
  )
    throw new Error("O PPC deve corresponder ao curso escolhido no cadastro.");
  let document = await getAcademicCandidate(owner, body.document_id);
  if (!document) {
    const previous = (await repo.getProfile()).academic;
    if (previous?.document.id === body.document_id) {
      document = previous.document;
      await storeAcademicCandidate(owner, document);
    }
  }
  if (!document)
    throw new Error("A análise expirou ou pertence a outra conta. Pesquise novamente.");
  checkAcademicSelection(body.identity, document);
  const academic = academicProfileSchema.parse({ identity: body.identity, document });
  if (repo.commitAcademicProfile) await repo.commitAcademicProfile(academic);
  else {
    const rows = academicRows(owner, academic);
    const { error } = await academicServiceClient().rpc("apply_academic_profile", {
      p_user_id: owner,
      p_identity: body.identity,
      p_document_id: document.id,
      p_subjects: rows.subjects,
      p_materials: rows.materials,
    });
    if (error)
      throw new Error(
        "Importação cancelada integralmente. Verifique as migrações e tente novamente.",
      );
  }
  return { applied: true };
}
