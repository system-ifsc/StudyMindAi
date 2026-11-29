import { auth } from "@/lib/auth/client";
import type { AcademicProfile } from "@/lib/core/academic";
import type { Repo } from "./types";
export async function applyAcademicProfile(repo: Repo, academic: AcademicProfile) {
  if (repo.mode === "demo") throw new Error("Aplicação de PPC indisponível na demonstração.");
  const { data } = await auth.getSession();
  if (!data.session) throw new Error("Entre novamente na sua conta.");
  const r = await fetch("/api/assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({
      action: "academic_apply",
      document_id: academic.document.id,
      identity: academic.identity,
    }),
  });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error ?? "Não foi possível aplicar o PPC.");
  const profile = await repo.getProfile();
  if (profile.education?.level === "technical")
    await repo.updateProfile({
      education: {
        ...profile.education,
        course_name: academic.identity.course,
        year: academic.identity.phase,
      },
    });
}
