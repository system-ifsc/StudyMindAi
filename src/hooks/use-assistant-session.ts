import { isNetworkFailure, connectionInterruptedMessage } from "@/lib/connection-error";
import { detectKind } from "@/lib/core/files";
import { conversationTitleSchema } from "@/lib/core/local-validation";
import { removeConversation } from "@/lib/repo/conversations";
import { sourceWindows } from "@/lib/core/source-window";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { validateFile, validateContent } from "@/lib/core/files";
import { auth } from "@/lib/auth/client";
import { readAssistantReply } from "@/lib/assistant-client";
import { useRepo, useTable, useSave } from "@/hooks/use-data";
import {
  messageSourceId,
  citationDetails,
  citationTitle,
  type TutorMode,
  type ExplanationLevel,
} from "@/lib/core/assistant";

type Msg = {
  role: "user" | "assistant";
  content: string;
  sources?: { name: string; id: string | null; excerpt?: string }[];
};

export function useAssistantSession() {
  const repo = useRepo();
  const mats = useTable("materials");
  const attachmentInput = useRef<HTMLInputElement>(null);
  const [uploadPreview, setUploadPreview] = useState<File | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachmentStatus, setAttachmentStatus] = useState("");
  const [partial, setPartial] = useState("");
  const [status, setStatus] = useState<"checking" | "ready" | "off">("checking");
  const subjects = useTable("subjects");
  const conversations = useTable("study_conversations");

  const qc = useQueryClient();
  const [conversationId, setConversationId] = useState("");
  const messages = useTable("study_messages", {
    field: "conversation_id",
    values: conversationId ? [conversationId] : [],
  });
  const messageIds = (messages.data ?? []).map((m) => m.id);
  const sources = useTable("study_message_sources", { field: "message_id", values: messageIds });
  const feedback = useTable("study_message_feedback", { field: "message_id", values: messageIds });
  const [subjectId, setSubjectId] = useState("");
  const [input, setInput] = useState(""),
    [mat, setMat] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [sourcePart, setSourcePart] = useState(0);
  useEffect(() => setSourcePart(0), [mat]);
  const activeMaterial = mats.data?.find((m) => m.id === mat);
  const materialWindows =
    activeMaterial && activeMaterial.content.length > 60000
      ? sourceWindows(activeMaterial.content)
      : [];
  const [extraMaterials, setExtraMaterials] = useState<string[]>([]);
  const [includeProgress, setIncludeProgress] = useState(false);
  const [mode, setMode] = useState<TutorMode>("teacher");
  const [level, setLevel] = useState<ExplanationLevel>("standard");
  const context = useSave<Partial<import("@/lib/core/types").Tables["study_conversations"]>>(
    async (r, patch) => {
      if (conversationId) await r.update("study_conversations", conversationId, patch);
    },
    { invalidate: ["study_conversations"] },
  );
  const renameConversation = useSave<{ id: string; title: string }>(
    async (r, value) => {
      const title = value.title.trim();
      if (!conversationTitleSchema.safeParse(title).success)
        throw new Error("Use um nome de 1 a 200 caracteres.");
      await r.update("study_conversations", value.id, { title });
    },
    { invalidate: ["study_conversations"], success: "Nome atualizado" },
  );
  const deleteConversation = useSave<string | string[]>(
    async (r, value) => {
      for (const id of typeof value === "string" ? [value] : value) {
        await removeConversation(r, id);
        if (conversationId === id) {
          setConversationId("");
          setInput("");
          setError("");
        }
      }
    },
    {
      invalidate: [
        "study_conversations",
        "study_messages",
        "study_message_sources",
        "study_message_feedback",
        "generated_question_sets",
      ],
      success: "Exclusão concluída",
    },
  );
  async function changeContext(values: {
    material?: string;
    mode?: TutorMode;
    level?: ExplanationLevel;
  }) {
    try {
      await context.mutateAsync({
        ...(values.material !== undefined ? { material_id: values.material || null } : {}),
        ...(values.mode
          ? {
              mode:
                values.mode === "review"
                  ? "review"
                  : values.mode === "evaluator"
                    ? "questions"
                    : "tutor",
            }
          : {}),
        ...(values.level
          ? {
              level:
                values.level === "simple"
                  ? "beginner"
                  : values.level === "advanced"
                    ? "advanced"
                    : "intermediate",
            }
          : {}),
      });
      if (values.material !== undefined) setMat(values.material);
      if (values.mode) setMode(values.mode);
      if (values.level) setLevel(values.level);
    } catch {
      setError("Não foi possível salvar o contexto. Tente novamente.");
    }
  }
  const transcript = useRef<HTMLDivElement>(null);
  const followMessages = useRef(true);
  const abort = useRef<AbortController | null>(null);
  const [unsaved, setUnsaved] = useState<{
    id: string;
    conversationId: string;
    content: string;
    sources: { name: string; id: string | null; excerpt?: string }[];
  } | null>(null);
  const msgs: (Msg & { id: string })[] = (messages.data ?? [])
    .filter((m) => m.conversation_id === conversationId)
    .map((m) => ({
      ...m,
      sources: (sources.data ?? [])
        .filter((s) => s.message_id === m.id)
        .map((s) => ({ ...s, citation: citationDetails(s.title, s.id, m.id) }))
        .sort((a, b) => a.citation.position - b.citation.position)
        .map((s) => ({ name: s.citation.name, id: s.material_id, excerpt: s.excerpt })),
    }));
  useEffect(() => {
    followMessages.current = true;
    setExtraMaterials([]);
  }, [conversationId]);
  useEffect(() => {
    if (transcript.current && followMessages.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [msgs.length, busy, conversationId, partial.length]);
  const rate = useSave<{ messageId: string; rating: -1 | 1 }>(
    async (r, value) => {
      const existing = feedback.data?.find((f) => f.message_id === value.messageId);
      if (existing) await r.update("study_message_feedback", existing.id, { rating: value.rating });
      else
        await r.insert("study_message_feedback", {
          id: value.messageId,
          message_id: value.messageId,
          rating: value.rating,
          comment: "",
        });
    },
    { invalidate: ["study_message_feedback"], success: "Feedback registrado" },
  );
  async function persistAnswer(answer: NonNullable<typeof unsaved>) {
    if (!(await repo.get("study_messages", answer.id)))
      await repo.insert("study_messages", {
        id: answer.id,
        client_id: answer.id,
        conversation_id: answer.conversationId,
        role: "assistant",
        content: answer.content,
        model: null,
      });
    for (const [index, source] of answer.sources.entries()) {
      const sourceId = messageSourceId(answer.id, index);
      if (!(await repo.get("study_message_sources", sourceId)))
        await repo.insert("study_message_sources", {
          id: sourceId,
          message_id: answer.id,
          material_id: source.id,
          title: citationTitle(source.name, index),
          url: null,
          excerpt: source.excerpt ?? "",
          page_number: null,
        });
    }
    await qc.invalidateQueries({ queryKey: [repo.mode] });
    setUnsaved(null);
  }

  useEffect(() => {
    if (repo.mode === "demo") return setStatus("off");
    fetch("/api/assistant")
      .then((r) => r.json())
      .then((j: { configured: boolean }) => setStatus(j.configured ? "ready" : "off"))
      .catch(() => setStatus("off"));
  }, [repo.mode]);

  useEffect(() => () => abort.current?.abort(), []);

  async function attach(file: File) {
    if (attaching || busy || unsaved || repo.mode === "demo") return;
    setError("");
    setAttachmentStatus("Lendo arquivo…");
    setAttaching(true);
    setUploadPreview(detectKind(file.name) === "image" ? file : null);
    try {
      const valid = validateFile(file.name, file.size);
      if (!valid.ok) throw new Error(valid.error);
      let content: string;
      if (valid.kind === "pdf") {
        const { extractPdfText } = await import("@/lib/pdf-extract");
        content = await extractPdfText(file, { ocr: true, onProgress: setAttachmentStatus });
      } else if (valid.kind === "txt" || valid.kind === "md") content = await file.text();
      else if (valid.kind === "image") {
        content =
          "Imagem anexada para análise visual. Consulte o arquivo original; este texto não descreve o conteúdo da imagem.";
      } else {
        const { extractOfficeText } = await import("@/lib/document-extract");
        content = await extractOfficeText(file, valid.kind);
      }
      const invalid = validateContent(content);
      if (invalid) throw new Error(invalid);
      if (content.length > 60000)
        throw new Error("O contexto aceita até 60 mil caracteres. Divida este material.");
      const id = crypto.randomUUID();
      await repo.insert("materials", {
        id,
        name: file.name.slice(0, 150),
        kind: valid.kind === "pdf" ? "pdf" : "md",
        content,
        subject_id: subjectId || null,
      });
      // Imagens precisam do original disponível antes de liberar a pergunta.
      if (valid.kind === "image") await repo.uploadMaterialFile(id, file);
      await changeContext({ material: id });
      await qc.invalidateQueries({ queryKey: [repo.mode] });
      try {
        if (valid.kind !== "image") await repo.uploadMaterialFile(id, file);
      } catch {
        setError(
          "Texto anexado e salvo. O arquivo original não pôde ser guardado; tente enviá-lo pela biblioteca.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAttaching(false);
      setUploadPreview(null);
      setAttachmentStatus("");
    }
  }

  async function send(e: FormEvent, regenerateText?: string, activityContext?: string) {
    e.preventDefault();
    const rawText = regenerateText ?? input.trim();
    const text =
      rawText && activityContext
        ? `Contexto da atividade: ${activityContext}.\n${rawText}`
        : rawText;
    if (!text || busy || attaching || deleteConversation.isPending || status !== "ready" || unsaved)
      return;
    const lastUserIndex = msgs.map((m) => m.role).lastIndexOf("user");
    const previousImage = regenerateText
      ? msgs[lastUserIndex]?.sources
          ?.map((source) =>
            mats.data?.find(
              (material) => material.id === source.id && detectKind(material.name) === "image",
            ),
          )
          .find(Boolean)
      : undefined;
    const material = previousImage ?? activeMaterial;
    const image = material && detectKind(material.name) === "image";
    const history = regenerateText ? msgs.slice(0, lastUserIndex) : msgs;
    const next = [...history, { role: "user" as const, content: text }];
    setError("");
    setBusy(true);
    setPartial("");
    abort.current = new AbortController();
    try {
      let activeId = conversationId;
      if (!activeId) {
        activeId = crypto.randomUUID();
        await repo.insert("study_conversations", {
          id: activeId,
          subject_id: subjectId || null,
          material_id: image ? null : mat || null,
          task_id: null,
          title: text.slice(0, 200),
          mode: mode === "review" ? "review" : mode === "evaluator" ? "questions" : "tutor",
          level:
            level === "simple" ? "beginner" : level === "advanced" ? "advanced" : "intermediate",
        });
        setConversationId(activeId);
      }
      const userMessageId = crypto.randomUUID();
      if (!regenerateText) {
        await repo.insert("study_messages", {
          id: userMessageId,
          client_id: userMessageId,
          conversation_id: activeId,
          role: "user",
          content: text,
          model: null,
        });
        const attached = material;
        if (attached && detectKind(attached.name) === "image") {
          await repo.insert("study_message_sources", {
            id: messageSourceId(userMessageId, 0),
            message_id: userMessageId,
            material_id: attached.id,
            title: citationTitle(attached.name, 0),
            url: null,
            excerpt: "",
            page_number: null,
          });
          // Photos belong to this message, never to the next message's composer.
          setMat("");
          await repo.update("study_conversations", activeId, { material_id: null });
        }
      }
      setInput("");
      await qc.invalidateQueries({ queryKey: [repo.mode] });
      const { data } = await auth.getSession();
      const r = await fetch("/api/assistant", {
        method: "POST",
        signal: abort.current.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
        body: JSON.stringify({
          messages: next
            .slice(-12)
            .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
          material_id: material?.id ?? null,
          ...(materialWindows[sourcePart]
            ? {
                material_range: {
                  start: materialWindows[sourcePart]!.start,
                  end: materialWindows[sourcePart]!.end,
                },
              }
            : {}),
          material_ids: extraMaterials.filter((id) => id !== mat),
          include_progress: includeProgress,
          subject_id: subjectId || null,
          mode,
          level,
        }),
      });
      let lastUpdate = 0;
      const j = await readAssistantReply(r, (text) => {
        const now = performance.now();
        if (now - lastUpdate >= 50) {
          setPartial(text);
          lastUpdate = now;
        }
      });
      if (!r.ok || !j.text) throw new Error(j.error || "O assistente não respondeu.");
      const answer = {
        id: crypto.randomUUID(),
        conversationId: activeId,
        content: j.text,
        sources: j.sources ?? [],
      };
      setPartial("");
      setUnsaved(answer);
      await persistAnswer(answer);
    } catch (err) {
      if ((err as Error).name !== "AbortError")
        setError(isNetworkFailure(err) ? connectionInterruptedMessage : (err as Error).message);
    } finally {
      void qc.invalidateQueries({ queryKey: ["credit-balance"] });
      setBusy(false);
      setPartial("");
    }
  }

  return {
    renameConversation,
    deleteConversation,
    sourcePart,
    setSourcePart,
    materialWindows,
    qc,
    repo,
    mats,
    attachmentInput,
    attachmentStatus,
    uploadPreview,
    activeMaterial,
    attaching,
    partial,
    status,
    subjects,
    conversations,
    messages,
    sources,
    feedback,
    conversationId,
    setConversationId,
    subjectId,
    setSubjectId,
    input,
    setInput,
    mat,
    setMat,
    busy,
    setBusy,
    error,
    setError,
    extraMaterials,
    setExtraMaterials,
    includeProgress,
    setIncludeProgress,
    mode,
    setMode,
    level,
    setLevel,
    context,
    changeContext,
    transcript,
    followMessages,
    abort,
    unsaved,
    msgs,
    rate,
    persistAnswer,
    attach,
    send,
  };
}
