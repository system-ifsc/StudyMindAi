import { avatarSchema } from "@/lib/core/avatar";
import { readCreditBalance } from "./credits-client";
import { verifyFullBackup, fullBackupAdditions, base64ToBytes } from "@/lib/core/full-backup";
import { supabase } from "@/integrations/supabase/client";
import { educationSchema } from "@/lib/core/education";
import { requireCourse } from "@/lib/core/courses";
import type { Profile, TableName, Tables } from "@/lib/core/types";
import type { Repo } from "./types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function fail(error: { message: string } | null, what: string) {
  if (error) throw new Error(`Não foi possível ${what}: ${error.message}`);
}
// O cliente gerado é tipado por tabela; aqui a tabela é dinâmica, então usamos uma visão sem tipos.
export function createCloudRepo(userId: string, client: SupabaseClient<Database> = supabase): Repo {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const from = (t: string) => (client as any).from(t);
  return {
    mode: "real",
    getCredits: readCreditBalance,
    async deleteAccount(confirmation) {
      if (confirmation !== "APAGAR") throw new Error("Digite APAGAR para confirmar.");
      const { data: identity, error: identityError } = await client.auth.getUser();
      if (identityError || identity.user?.id !== userId)
        throw new Error("Entre novamente na sua conta.");
      // Ensure the account-deletion migration is installed before removing any files.
      const rpc = (client as SupabaseClient).rpc.bind(client);
      const ready = await rpc("delete_own_account", { confirmation, dry_run: true });
      fail(ready.error, "preparar a exclusão da conta");
      const bucket = client.storage.from("study-materials");
      // Collect each page before removal so pagination cannot skip objects.
      const paths: string[] = [];
      async function collect(prefix: string) {
        for (let offset = 0; ; offset += 100) {
          const { data, error } = await bucket.list(prefix, {
            limit: 100,
            offset,
            sortBy: { column: "name", order: "asc" },
          });
          fail(error, "listar os arquivos da conta");
          if (!data) throw new Error("Não foi possível listar os arquivos da conta.");
          for (const entry of data) {
            const path = `${prefix}/${entry.name}`;
            if (entry.id) paths.push(path);
            else await collect(path);
          }
          if (data.length < 100) break;
        }
      }
      await collect(userId);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error } = await bucket.remove(paths.slice(offset, offset + 100));
        fail(error, "apagar os arquivos da conta. Tente novamente para concluir");
      }
      // This security-definer RPC derives the owner from auth.uid(), never from a supplied ID.
      const { error } = await rpc("delete_own_account", { confirmation, dry_run: false });
      fail(error, "concluir a exclusão da conta");
    },
    videoParts: {
      async put(job, offset, bytes) {
        const path = `${userId}/video-parts/${job}/${offset}`;
        const bucket = client.storage.from("study-materials");
        const { error } = await bucket.upload(path, bytes, {
          contentType: "application/octet-stream",
          upsert: false,
        });
        if (error) {
          // A retried part must contain the same bytes; overwrite is intentionally disabled.
          const previous = await bucket.download(path);
          if (previous.error || !previous.data)
            throw new Error("Não foi possível guardar parte do vídeo. Tente novamente.");
          const old = new Uint8Array(await previous.data.arrayBuffer());
          if (old.length !== bytes.length || old.some((value, i) => value !== bytes[i]))
            throw new Error(
              "Parte do vídeo diferente do envio original. Selecione o arquivo novamente.",
            );
        }
      },
      async get(job, offset) {
        const { data, error } = await client.storage
          .from("study-materials")
          .download(`${userId}/video-parts/${job}/${offset}`);
        if (error || !data)
          throw new Error(
            "Não foi possível recuperar parte do vídeo. Selecione o arquivo novamente.",
          );
        return new Uint8Array(await data.arrayBuffer());
      },
      async remove(job, offsets) {
        if (!offsets.length) return;
        const { error } = await client.storage
          .from("study-materials")
          .remove(offsets.map((offset) => `${userId}/video-parts/${job}/${offset}`));
        fail(error, "limpar as partes temporárias do vídeo");
      },
    },
    async getProfile() {
      const { data, error } = await client
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      fail(error, "carregar o perfil");
      if (!data) {
        const blank = {
          id: userId,
          display_name: "",
          course: "",
          objective: "",
          weekly_hours: 8,
          availability: [60, 60, 60, 60, 60, 0, 0],
          onboarded: false,
        };
        const ins = await client.from("profiles").insert(blank);
        fail(ins.error, "criar o perfil");
        return blank;
      }
      return data as Profile;
    },
    async updateProfile(patch) {
      if ("academic" in patch) throw new Error("Use a seleção de PPC validada no servidor.");
      patch = Object.fromEntries(
        Object.entries(patch).filter(([key]) =>
          [
            "avatar_url",
            "display_name",
            "course",
            "education",
            "objective",
            "weekly_hours",
            "availability",
            "onboarded",
            "tutorial_completed",
          ].includes(key),
        ),
      );
      if (patch.avatar_url !== undefined)
        patch = { ...patch, avatar_url: avatarSchema.parse(patch.avatar_url) };
      if (patch.education != null)
        patch = { ...patch, education: educationSchema.parse(patch.education) };
      if (patch.course !== undefined) patch = { ...patch, course: requireCourse(patch.course) };
      // A migração do tutorial estende o perfil sem editar os tipos gerados.
      const { error } = await from("profiles")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", userId);
      fail(error, "salvar o perfil");
    },
    async list(table, filter) {
      const order =
        table === "study_sessions"
          ? "started_at"
          : table === "quiz_answers" || table === "question_attempt_answers"
            ? "answered_at"
            : table === "question_attempts"
              ? "started_at"
              : table === "generated_question_options" || table === "generated_question_sources"
                ? "id"
                : "created_at";
      // Páginas pequenas respeitam o limite padrão do PostgREST. Nunca devolver um
      // histórico parcial como se estivesse completo (inclusive na exportação).
      const rows: Tables[typeof table][] = [];
      const pageSize = 500;
      const batches = filter
        ? Array.from({ length: Math.ceil(filter.values.length / 100) }, (_, i) =>
            filter.values.slice(i * 100, i * 100 + 100),
          )
        : [null];
      for (const values of batches)
        for (let offset = 0; ; offset += pageSize) {
          let query = from(table).select("*").eq("user_id", userId);
          if (filter && values) query = query.in(filter.field, values);
          const { data, error } = await query
            .order(order, { ascending: true })
            .order("id", { ascending: true })
            .range(offset, offset + pageSize - 1);
          fail(error, "carregar os dados");
          rows.push(...(data ?? []));
          if (!data || data.length < pageSize) break;
        }
      return rows;
    },
    async get(table, id) {
      const { data, error } = await from(table)
        .select("*")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      fail(error, "carregar o registro");
      return data ?? null;
    },
    async insert(table, row) {
      const { error } = await from(table).insert({ ...row, user_id: userId });
      fail(error, "salvar");
    },
    async update(table, id, patch) {
      const p = { ...patch } as Record<string, unknown>;
      delete p["id"];
      if (table === "materials") p["updated_at"] = new Date().toISOString();
      delete p["user_id"];
      const { error } = await from(table).update(p).eq("id", id).eq("user_id", userId);
      fail(error, "atualizar");
    },
    async remove(table: TableName, id) {
      if (table === "materials") {
        // Preserva o histórico, removendo somente o vínculo com o material excluído.
        for (const linked of [
          "study_conversations",
          "study_message_sources",
          "generated_question_sets",
          "generated_question_sources",
        ]) {
          const result = await from(linked)
            .update({ material_id: null })
            .eq("user_id", userId)
            .eq("material_id", id);
          fail(result.error, "desvincular o material do histórico");
        }
        const originals = (await this.list("material_files")).filter((f) => f.material_id === id);
        if (originals.length) {
          const result = await client.storage
            .from("study-materials")
            .remove(originals.map((f) => f.object_path));
          fail(result.error, "excluir os arquivos privados");
          const removed = await from("material_files")
            .delete()
            .eq("user_id", userId)
            .eq("material_id", id);
          fail(removed.error, "excluir os metadados dos arquivos");
        }
      }
      if (table === "subjects") {
        for (const linked of [
          "tasks",
          "flashcards",
          "study_sessions",
          "materials",
          "study_conversations",
          "generated_question_sets",
        ]) {
          const result = await from(linked)
            .update({ subject_id: null })
            .eq("user_id", userId)
            .eq("subject_id", id);
          fail(result.error, "desvincular a disciplina do histórico");
        }
      }
      if (table === "tasks") {
        for (const linked of ["study_sessions", "study_conversations", "generated_question_sets"]) {
          const result = await from(linked)
            .update({ task_id: null })
            .eq("user_id", userId)
            .eq("task_id", id);
          fail(result.error, "desvincular a atividade do histórico");
        }
      }
      const { error } = await from(table).delete().eq("id", id).eq("user_id", userId);
      fail(error, "excluir");
    },
    async recordSession(row) {
      const { error } = await from("study_sessions").upsert(
        { ...row, user_id: userId },
        { onConflict: "user_id,client_id", ignoreDuplicates: true },
      );
      fail(error, "registrar a sessão");
    },
    async uploadMaterialFile(materialId, file) {
      // Confere acesso antes de criar o objeto. O nome original fica só no metadado.
      if (!(await this.get("materials", materialId))) throw new Error("Material não encontrado.");
      const id = crypto.randomUUID();
      const objectPath = `${userId}/${id}`;
      const bucket = client.storage.from("study-materials");
      const { error } = await bucket.upload(objectPath, file, {
        upsert: false,
        contentType: "application/octet-stream",
      });
      fail(error, "guardar o arquivo privado");
      try {
        await this.insert("material_files", {
          id,
          material_id: materialId,
          bucket_id: "study-materials",
          object_path: objectPath,
          original_name: file.name.slice(0, 255),
          mime_type: file.type || "application/octet-stream",
          size_bytes: file.size,
          sha256: null,
          extraction_status: "ready",
          extraction_error: null,
        });
      } catch (e) {
        await bucket.remove([objectPath]);
        throw e;
      }
    },
    async downloadMaterialFile(fileId) {
      const row = await this.get("material_files", fileId);
      if (!row || !row.object_path.startsWith(`${userId}/`))
        throw new Error("Arquivo não encontrado.");
      const { data, error } = await client.storage
        .from("study-materials")
        .download(row.object_path);
      fail(error, "baixar o arquivo privado");
      if (!data) throw new Error("Arquivo indisponível.");
      return data;
    },
    async importAll(b) {
      if (b.version === 2) {
        const backup = await verifyFullBackup(b);
        const records = fullBackupAdditions(backup, userId, () => crypto.randomUUID());
        const bucket = client.storage.from("study-materials");
        const uploaded: string[] = [];
        try {
          for (let i = 0; i < backup.records.material_files.length; i++) {
            const original = backup.records.material_files[i]!;
            const restored = records.material_files[i]!;
            const file = backup.files.find((f) => f.id === original.id)!;
            const result = await bucket.upload(restored.object_path, base64ToBytes(file.base64), {
              upsert: false,
              contentType: "application/octet-stream",
            });
            fail(result.error, "restaurar o arquivo privado");
            uploaded.push(restored.object_path);
          }
          // Nova RPC versionada: as linhas e o perfil são inseridos na mesma transação.
          const result = await client.rpc(
            "import_full_user_data" as never,
            { payload: { ...backup, records, files: [] } } as never,
          );
          fail(result.error, "restaurar o backup completo");
        } catch (error) {
          // Se a resposta da RPC se perder, não apagar objetos já referenciados por uma transação confirmada.
          const persisted = records.material_files.length
            ? await this.get("material_files", records.material_files[0]!.id).catch(() => undefined)
            : null;
          if (persisted === null && uploaded.length) await bucket.remove(uploaded);
          throw error;
        }
        return;
      }
      const { error } = await client.rpc("import_user_data", {
        payload: b,
      });
      fail(error, "importar o backup");
    },
  };
}
