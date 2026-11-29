// @vitest-environment node
import { it, expect, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { academicRequest } from "@/lib/ai/academic.server";
import { applyAcademicSelection } from "@/lib/repo/academic-apply.server";
import { academicCatalog } from "@/lib/repo/academic.server";
import type { Repo } from "@/lib/repo/types";

// Explicit opt-in only. Uses real Auth, PostgREST, storage and RLS, never mocks.
it.skipIf(process.env["PPC_PRODUCTION_TEST"] !== "1")(
  "valida PPCs e isolamento no Supabase real com contas descartáveis",
  async () => {
    vi.stubEnv("VITE_BACKEND", "supabase");
    vi.stubEnv("AI_BASE_URL", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("PPC_OFFICIAL_DOMAINS", "ufsc.br,ufpr.br");
    const url = process.env["SUPABASE_URL"]!;
    const service = createClient(url, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
      auth: { persistSession: false },
    });
    const ids: string[] = [],
      createdDocuments: string[] = [];
    const report: Record<string, unknown> = { realSupabase: true, simulated: false, cases: [] };
    try {
      const clients: SupabaseClient[] = [];
      for (let i = 0; i < 2; i++) {
        const email = `ppc-validation-${randomUUID()}@example.test`,
          password = randomUUID() + "aA1!";
        const created = await service.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        });
        if (created.error || !created.data.user)
          throw new Error("Could not create disposable Auth account");
        ids.push(created.data.user.id);
        const client = createClient(
          url,
          process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!,
          { auth: { persistSession: false } },
        );
        const login = await client.auth.signInWithPassword({ email, password });
        expect(login.error).toBeNull();
        const profile = await client
          .from("profiles")
          .upsert({ id: ids[i], display_name: "PPC validation", course: "", onboarded: true });
        expect(profile.error).toBeNull();
        clients.push(client);
      }
      const repo = {
        getProfile: async () => {
          const result = await clients[0]!.from("profiles").select("*").eq("id", ids[0]!).single();
          if (result.error) throw new Error("Profile read failed");
          return result.data;
        },
      } as Repo;
      const cases = [
        {
          id: "ifsc",
          institution: "IFSC",
          campus: "Lages",
          course: "Técnico em Mecatrônica",
          modality: "Concomitante",
          phase: 1,
          expected: 6,
        },
        {
          id: "ifrs",
          institution: "IFRS",
          campus: "Canoas",
          course: "Técnico em Desenvolvimento de Sistemas",
          modality: "Integrado",
          phase: 1,
          expected: 11,
          url: "https://ifrs.edu.br/canoas/wp-content/uploads/sites/6/2024/02/Versao-3-PPC-Tecnico-em-Desenvolvimento-de-Sistemas-Canoas-proposta-2023.pdf",
        },
        {
          id: "ufsc",
          institution: "UFSC",
          campus: "Araranguá",
          course: "Engenharia de Computação",
          modality: "Presencial",
          phase: 1,
          expected: 5,
        },
      ];
      let previousCount = 0;
      for (const c of cases) {
        const { id, expected, url: source, ...identity } = c;
        const existing = new Set((await academicCatalog.find()).map((d) => d.id));
        const result = await academicRequest(
          {
            action: "academic_search",
            identity,
            ...(id === "ifsc"
              ? { pdf: (await readFile(`data/ppc-real/${id}.pdf`)).toString("base64") }
              : source
                ? { url: source }
                : {}),
          },
          ids[0]!,
        );
        expect(result.documents.length).toBeGreaterThan(0);
        const document = result.documents[0]!;
        if (document.official && !existing.has(document.id)) createdDocuments.push(document.id);
        await applyAcademicSelection({ identity, document_id: document.id }, ids[0]!, repo);
        const rows = await clients[0]!.from("subjects").select("id,academic_key");
        expect(rows.error).toBeNull();
        expect(rows.data).toHaveLength(previousCount + expected);
        previousCount += expected;
        // Reapplying is idempotent; switching course retains all historical rows.
        await applyAcademicSelection({ identity, document_id: document.id }, ids[0]!, repo);
        expect((await clients[0]!.from("subjects").select("id")).data).toHaveLength(previousCount);
        const profile = await repo.getProfile();
        expect(profile.academic?.identity.course).toBe(identity.course);
        const foreign = await clients[1]!.from("subjects").select("id").eq("user_id", ids[0]!);
        expect(foreign.data).toEqual([]);
        const forged = await clients[0]!
          .from("profiles")
          .update({ academic: {} })
          .eq("id", ids[0]!);
        expect(forged.error).not.toBeNull();
        const privateRead = await clients[1]!.from("academic_candidates").select("*");
        expect(privateRead.error).not.toBeNull();
        const directRpc = await clients[1]!.rpc("apply_academic_profile", {
          p_user_id: ids[0],
          p_identity: identity,
          p_document_id: document.id,
          p_subjects: [],
          p_materials: [],
        });
        expect(directRpc.error).not.toBeNull();
        if (document.official) {
          const catalogWrite = await clients[0]!
            .from("academic_documents")
            .update({ expires_at: "2000-01-01T00:00:00Z" })
            .eq("id", document.id);
          expect(catalogWrite.error).not.toBeNull();
          const cache = await academicRequest({ action: "academic_search", identity }, ids[1]!);
          expect(cache.cached).toBe(true);
          await service
            .from("academic_documents")
            .update({ expires_at: "2000-01-01T00:00:00Z" })
            .eq("id", document.id);
          expect(
            (await academicCatalog.find(document.identity_key)).some((d) => d.id === document.id),
          ).toBe(false);
          await service
            .from("academic_documents")
            .update({ expires_at: document.expires_at })
            .eq("id", document.id);
        }
        (report["cases"] as unknown[]).push({
          institution: identity.institution,
          automaticDiscovery: id === "ufsc",
          initialCacheHit: Boolean(result.cached),
          subjectsImported: expected,
          official: document.official,
          source: document.source_url,
          source_sha256: document.source_sha256,
          cacheReuseAndExpiry: document.official,
          idempotent: true,
          historyPreserved: true,
          rls: true,
        });
      }
      report["passed"] = true;
    } finally {
      const cleanup = [];
      for (const id of ids) {
        const materials = await service.from("materials").delete().eq("user_id", id);
        const subjects = await service.from("subjects").delete().eq("user_id", id);
        const result = await service.auth.admin.deleteUser(id);
        cleanup.push(!materials.error && !subjects.error && !result.error);
      }
      for (const id of createdDocuments)
        await service.from("academic_documents").delete().eq("id", id);
      report["testAccountsRemoved"] = cleanup.every(Boolean) && cleanup.length === ids.length;
      await writeFile("data/ppc-real/production-results.json", JSON.stringify(report, null, 2));
      vi.unstubAllEnvs();
      expect(report["testAccountsRemoved"]).toBe(true);
    }
  },
  240000,
);
