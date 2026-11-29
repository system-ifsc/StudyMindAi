import type { Repo } from "./types";

/** Remove a conversa e seus dependentes, preservando exercícios gerados. */
export async function removeConversation(repo: Repo, id: string) {
  const messages = await repo.list("study_messages", { field: "conversation_id", values: [id] });
  const ids = messages.map((message) => message.id);
  if (ids.length) {
    for (const table of ["study_message_sources", "study_message_feedback"] as const) {
      const rows = await repo.list(table, { field: "message_id", values: ids });
      for (const row of rows) await repo.remove(table, row.id);
    }
  }
  const sets = await repo.list("generated_question_sets", {
    field: "conversation_id",
    values: [id],
  });
  for (const set of sets)
    await repo.update("generated_question_sets", set.id, { conversation_id: null });
  for (const message of messages) await repo.remove("study_messages", message.id);
  await repo.remove("study_conversations", id);
}
