import { MaterialImage } from "@/components/app/MaterialImage";
import { TwoLineMenuIcon } from "@/components/ui/two-line-menu-icon";
import { detectKind } from "@/lib/core/files";
import { useEffect, useRef, useState } from "react";
import { CameraCapture } from "@/components/app/CameraCapture";
import { SourcePreview } from "./SourcePreview";
import { MarkdownContent, CopyText } from "@/components/app/MarkdownContent";
import {
  ArrowUp,
  Info,
  Plus,
  Square,
  Paperclip,
  RotateCcw,
  MessageCircle,
  Pencil,
  Check,
  X,
  Camera,
  Images,
  FileUp,
} from "lucide-react";
import { ConfirmDelete, Spin } from "@/components/app/ui";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useAssistantSession } from "@/hooks/use-assistant-session";

export function Assistant() {
  const workspace = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const shell = workspace.current?.closest<HTMLElement>(".assistant-shell");
    if (!shell) return;
    const viewport = window.visualViewport;
    const fitViewport = () =>
      shell.style.setProperty(
        "--assistant-viewport-height",
        `${viewport?.height ?? window.innerHeight}px`,
      );
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    window.addEventListener("resize", fitViewport);
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      window.removeEventListener("resize", fitViewport);
      shell.style.removeProperty("--assistant-viewport-height");
    };
  }, []);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const photosInput = useRef<HTMLInputElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const {
    renameConversation,
    deleteConversation,
    repo,
    mats,
    attachmentInput,
    attachmentStatus,
    uploadPreview,
    activeMaterial,
    attaching,
    partial,
    status,
    conversations,
    messages,
    sources,
    feedback,
    conversationId,
    setConversationId,
    setSubjectId,
    input,
    setInput,
    setMat,
    busy,
    setBusy,
    error,
    setError,
    setMode,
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
  } = useAssistantSession();

  const [uploadUrl, setUploadUrl] = useState("");
  useEffect(() => {
    if (!uploadPreview) {
      setUploadUrl("");
      return;
    }
    const url = URL.createObjectURL(uploadPreview);
    setUploadUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [uploadPreview]);

  const imageAttachment = Boolean(
    uploadPreview || (activeMaterial && detectKind(activeMaterial.name) === "image"),
  );

  function openConversation(id: string) {
    const conversation = conversations.data?.find((item) => item.id === id);
    setConversationId(id);
    setError("");
    if (!conversation) return;
    setSubjectId(conversation.subject_id ?? "");
    const storedMaterial = mats.data?.find((material) => material.id === conversation.material_id);
    setMat(
      storedMaterial && detectKind(storedMaterial.name) === "image"
        ? ""
        : (conversation.material_id ?? ""),
    );
    setMode(
      conversation.mode === "review"
        ? "review"
        : conversation.mode === "questions"
          ? "evaluator"
          : "teacher",
    );
    setLevel(
      conversation.level === "beginner"
        ? "simple"
        : conversation.level === "advanced"
          ? "advanced"
          : "standard",
    );
  }

  return (
    <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
      {cameraOpen && (
        <CameraCapture
          onClose={() => setCameraOpen(false)}
          onCapture={(file) => void attach(file)}
        />
      )}
      <div ref={workspace} className="assistant-workspace flex min-h-0 min-w-0 flex-1">
        <div className="assistant-main flex min-h-0 min-w-0 flex-1 flex-col">
          {status === "off" ? (
            <div
              role="status"
              className="flex max-h-[16dvh] shrink-0 gap-3 overflow-y-auto rounded-2xl border bg-surface p-3 text-sm"
            >
              <Info className="mt-0.5 size-4 text-primary" aria-hidden />
              <p>
                {repo.mode === "demo"
                  ? "O assistente não funciona no modo demonstração. Crie uma conta para usá-lo."
                  : "IA indisponível. Configure um provedor para enviar mensagens."}
              </p>
            </div>
          ) : null}
          <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Abrir conversas"
                    title="Conversas"
                    className="size-9 shrink-0 rounded-xl border-border/70 bg-background text-muted-foreground shadow-none hover:bg-accent hover:text-foreground"
                  >
                    <TwoLineMenuIcon className="size-4" />
                  </Button>
                </SheetTrigger>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <div
                className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain px-4 pb-4 pt-3 sm:px-6 [&>div]:mx-auto [&>div]:max-w-3xl"
                ref={transcript}
                onScroll={(event) => {
                  const el = event.currentTarget;
                  followMessages.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                }}
                role="log"
                aria-label="Conversa de estudo"
                aria-live="polite"
                aria-busy={busy}
              >
                {msgs.length === 0 && (
                  <div className="flex h-full min-h-40 items-center justify-center px-4 text-center">
                    <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                      Como posso ajudar?
                    </h2>
                  </div>
                )}
                {msgs.map((m) => (
                  <div
                    key={m.id}
                    className={
                      m.role === "user"
                        ? "ml-auto max-w-[92%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-muted px-4 py-3 text-sm leading-relaxed text-foreground sm:max-w-[85%]"
                        : "mx-auto w-full max-w-3xl break-words px-1 py-4 text-sm leading-relaxed sm:px-4"
                    }
                  >
                    {m.role === "user" &&
                      m.sources
                        ?.filter((source) => source.id && detectKind(source.name) === "image")
                        .map((source) => (
                          <div key={source.id} className="mb-3">
                            <MaterialImage materialId={source.id!} name={source.name} />
                          </div>
                        ))}
                    {m.role === "assistant" ? <MarkdownContent content={m.content} /> : m.content}
                    {m.role === "assistant" && (
                      <div className="mt-3 flex flex-wrap gap-1 border-t pt-2">
                        <CopyText text={m.content} />
                        {m.id === msgs.at(-1)?.id && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy || !!unsaved || status !== "ready"}
                            onClick={(e) => {
                              const previous = msgs
                                .slice(
                                  0,
                                  msgs.findIndex((row) => row.id === m.id),
                                )
                                .filter((row) => row.role === "user")
                                .at(-1);
                              if (previous) void send(e, previous.content);
                            }}
                          >
                            <RotateCcw className="size-3" />
                            Regenerar
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={rate.isPending || feedback.isLoading || !!feedback.error}
                          aria-pressed={
                            feedback.data?.some((f) => f.message_id === m.id && f.rating === 1) ??
                            false
                          }
                          onClick={() => rate.mutate({ messageId: m.id, rating: 1 })}
                        >
                          Útil
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={rate.isPending || feedback.isLoading || !!feedback.error}
                          aria-pressed={
                            feedback.data?.some((f) => f.message_id === m.id && f.rating === -1) ??
                            false
                          }
                          onClick={() => rate.mutate({ messageId: m.id, rating: -1 })}
                        >
                          Precisa melhorar
                        </Button>
                      </div>
                    )}
                    {m.role === "assistant" &&
                      Array.isArray(m.sources) &&
                      m.sources.some((source) => detectKind(source.name) !== "image") && (
                        <div className="mt-3 border-t pt-2 text-xs text-muted-foreground">
                          Material fornecido como contexto:{" "}
                          {m.sources
                            .map((s, index) =>
                              detectKind(s.name) !== "image" ? `[${index + 1}] ${s.name}` : null,
                            )
                            .filter(Boolean)
                            .join(", ")}
                          . Confira a resposta no original.
                          {m.sources.map(
                            (source, index) =>
                              source.id &&
                              detectKind(source.name) !== "image" && (
                                <SourcePreview
                                  key={`${source.id}-${index}`}
                                  materialId={source.id}
                                  title={`[${index + 1}] ${source.name}`}
                                  excerpt={source.excerpt}
                                />
                              ),
                          )}
                        </div>
                      )}
                  </div>
                ))}
                {partial && (
                  <div className="rounded-2xl bg-muted/20 p-4 text-sm">
                    <MarkdownContent content={partial} />
                  </div>
                )}
                {busy && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Spin />
                    Pensando…
                  </p>
                )}
                {!busy && !unsaved && msgs.at(-1)?.role === "user" && status === "ready" && (
                  <Button
                    className="mt-3 self-start"
                    variant="outline"
                    onClick={(e) => void send(e, msgs.at(-1)!.content)}
                  >
                    <RotateCcw className="size-4" aria-hidden /> Responder à última pergunta
                  </Button>
                )}
                {(sources.error || feedback.error) && (
                  <p role="status" className="mt-3 text-sm text-muted-foreground">
                    Fontes ou avaliações ainda não puderam ser carregadas.{" "}
                    <button
                      className="underline"
                      onClick={() => {
                        void sources.refetch();
                        void feedback.refetch();
                      }}
                    >
                      Tentar novamente
                    </button>
                  </p>
                )}
                {unsaved && !busy && !msgs.some((m) => m.id === unsaved.id) && (
                  <div role="status" className="mt-3 space-y-2 rounded-xl border p-4">
                    <MarkdownContent content={unsaved.content} />
                    <p className="text-sm">
                      Resposta recebida. O salvamento ainda não foi confirmado.
                    </p>
                    <Button
                      disabled={busy || context.isPending}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await persistAnswer(unsaved);
                          setError("");
                        } catch (e) {
                          setError((e as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Tentar salvar resposta
                    </Button>
                  </div>
                )}
                {error && (
                  <p
                    role="alert"
                    className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
              <div
                className="assistant-composer shrink-0 px-4 pb-3 pt-3 sm:px-6"
                aria-label="Escrever mensagem"
              >
                {(attaching || activeMaterial) && (
                  <div
                    role="status"
                    className={
                      imageAttachment
                        ? "mx-auto mb-3 max-h-28 w-full max-w-3xl overflow-y-auto p-2"
                        : "mx-auto mb-3 flex max-h-28 w-full max-w-3xl items-center gap-2 overflow-y-auto rounded-xl border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
                    }
                  >
                    <div
                      className={
                        imageAttachment
                          ? "relative w-fit rounded-2xl border border-border/60 bg-muted/20 p-1.5"
                          : "contents"
                      }
                    >
                      {uploadUrl ? (
                        <img
                          src={uploadUrl}
                          alt="Imagem sendo anexada"
                          className="size-20 shrink-0 rounded-xl object-cover"
                        />
                      ) : activeMaterial && detectKind(activeMaterial.name) === "image" ? (
                        <div className="w-20 shrink-0 overflow-hidden rounded-xl">
                          <MaterialImage
                            materialId={activeMaterial.id}
                            name={activeMaterial.name}
                          />
                        </div>
                      ) : null}
                      {imageAttachment ? (
                        attaching && (
                          <span
                            className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/30 text-white"
                            aria-label="Anexando imagem"
                          >
                            <Spin />
                          </span>
                        )
                      ) : (
                        <>
                          {attaching ? (
                            <Spin />
                          ) : (
                            <Paperclip className="size-4 shrink-0" aria-hidden />
                          )}
                          <span className="min-w-0 break-words">
                            {attaching ? attachmentStatus : activeMaterial?.name}
                          </span>
                        </>
                      )}
                      {!attaching && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={
                            imageAttachment
                              ? "absolute -right-2 -top-2 size-6 rounded-full border bg-background p-0 shadow-sm hover:bg-muted"
                              : "ml-auto size-7 shrink-0"
                          }
                          aria-label="Remover anexo da conversa"
                          disabled={busy || !!unsaved || context.isPending}
                          onClick={() => void changeContext({ material: "" })}
                        >
                          <X className="size-3" aria-hidden />
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                <form
                  onSubmit={(e) => void send(e)}
                  className="assistant-input-panel mx-auto flex w-full max-w-3xl shrink-0 items-end gap-2 rounded-[28px] border border-border/70 bg-muted/35 p-2.5 shadow-[0_4px_24px_-12px_rgba(0,0,0,0.25)] transition-[border-color,box-shadow] focus-within:border-primary/50 focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_8%,transparent)] sm:gap-3 sm:p-3"
                >
                  <input
                    ref={attachmentInput}
                    type="file"
                    className="sr-only"
                    aria-label="Anexar material"
                    accept=".txt,.md,.markdown,.pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void attach(file);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={photosInput}
                    type="file"
                    className="sr-only"
                    aria-label="Selecionar foto"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void attach(file);
                      event.target.value = "";
                    }}
                  />
                  <DropdownMenu open={attachmentsOpen} onOpenChange={setAttachmentsOpen}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="!size-10 shrink-0 rounded-full border border-border/50 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground"
                        aria-label="Anexar arquivo de estudo"
                        disabled={
                          attaching ||
                          busy ||
                          !!unsaved ||
                          context.isPending ||
                          repo.mode === "demo"
                        }
                      >
                        {attaching ? <Spin /> : <Plus className="!size-5" aria-hidden />}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      side="top"
                      align="start"
                      sideOffset={12}
                      className="w-64 rounded-2xl p-2"
                    >
                      <DropdownMenuItem
                        className="gap-3 rounded-xl p-3"
                        onSelect={() => {
                          setAttachmentsOpen(false);
                          setCameraOpen(true);
                        }}
                      >
                        <Camera className="size-5 text-primary" aria-hidden />
                        <span>
                          <span className="block font-medium">Câmera</span>
                          <span className="block text-xs text-muted-foreground">
                            Tirar uma foto
                          </span>
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-3 rounded-xl p-3"
                        onSelect={() => photosInput.current?.click()}
                      >
                        <Images className="size-5 text-primary" aria-hidden />
                        <span>
                          <span className="block font-medium">Fotos</span>
                          <span className="block text-xs text-muted-foreground">
                            Analisar o conteúdo da imagem
                          </span>
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="gap-3 rounded-xl p-3"
                        onSelect={() => attachmentInput.current?.click()}
                      >
                        <FileUp className="size-5 text-primary" aria-hidden />
                        <span>
                          <span className="block font-medium">Arquivos</span>
                          <span className="block text-xs text-muted-foreground">
                            PDF, documentos e texto
                          </span>
                        </span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Textarea
                    id="assistant-question"
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Envie uma mensagem…"
                    aria-label="Pergunta"
                    maxLength={4000}
                    className="!min-h-10 max-h-40 resize-none !rounded-none !border-0 !bg-transparent !bg-none px-1 py-2.5 !font-sans text-sm leading-5 !shadow-none !backdrop-blur-none placeholder:text-muted-foreground/75 focus-visible:!border-transparent focus-visible:!ring-0 sm:text-[15px]"
                    disabled={status === "checking"}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        send(e);
                      }
                    }}
                  />
                  {busy ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 shrink-0 rounded-full border-border/60 bg-background/60 px-3"
                      onClick={() => abort.current?.abort()}
                    >
                      <Square className="size-3" aria-hidden /> Parar
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      aria-label="Enviar"
                      className="!size-10 shrink-0 rounded-full bg-foreground p-0 text-background shadow-none transition-[background-color,transform,opacity] hover:bg-foreground/85 active:scale-95 disabled:bg-foreground/10 disabled:text-muted-foreground disabled:opacity-100"
                      disabled={
                        status !== "ready" ||
                        attaching ||
                        context.isPending ||
                        !input.trim() ||
                        !!unsaved ||
                        messages.isLoading ||
                        !!messages.error ||
                        !!conversations.error
                      }
                    >
                      <ArrowUp className="!size-5" strokeWidth={2.25} aria-hidden />
                    </Button>
                  )}
                </form>
                <div className="mx-auto mt-2 flex w-full max-w-3xl justify-center text-[11px] text-muted-foreground">
                  <span>A IA pode cometer erros. Confira as respostas.</span>
                </div>
              </div>
            </div>
          </section>
        </div>
        <SheetContent
          side="left"
          className="flex w-[min(360px,90vw)] flex-col gap-5 bg-background p-5 sm:max-w-sm"
        >
          <SheetHeader className="pr-8 text-left">
            <SheetTitle>Conversas</SheetTitle>
            <SheetDescription>Inicie uma conversa ou retome o histórico.</SheetDescription>
          </SheetHeader>
          <Button
            size="sm"
            className="w-full bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
            onClick={() => {
              setConversationId("");
              setError("");
              setHistoryOpen(false);
            }}
            disabled={
              busy ||
              !!unsaved ||
              context.isPending ||
              deleteConversation.isPending ||
              renameConversation.isPending
            }
          >
            <Plus className="size-4" aria-hidden />
            Nova conversa
          </Button>
          <div className="mt-7 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Conversas recentes</h2>
            <Button
              size="sm"
              variant="ghost"
              disabled={
                busy ||
                !!unsaved ||
                context.isPending ||
                deleteConversation.isPending ||
                renameConversation.isPending ||
                !conversations.data?.length
              }
              onClick={() => {
                setSelecting(!selecting);
                setSelected([]);
                setEditing(null);
              }}
            >
              {selecting ? "Cancelar" : "Selecionar"}
            </Button>
          </div>
          {selecting && (
            <div className="flex items-center justify-between gap-2 rounded-xl border p-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={deleteConversation.isPending}
                onClick={() =>
                  setSelected(
                    selected.length === conversations.data?.length
                      ? []
                      : (conversations.data ?? []).map((item) => item.id),
                  )
                }
              >
                {selected.length === conversations.data?.length
                  ? "Desmarcar todas"
                  : "Selecionar todas"}
              </Button>
              <fieldset
                disabled={!selected.length || deleteConversation.isPending}
                className="flex items-center gap-1 disabled:opacity-50"
              >
                <span className="text-xs" aria-live="polite">
                  {selected.length} selecionadas
                </span>
                <ConfirmDelete
                  what={`${selected.length} conversas selecionadas`}
                  onConfirm={() =>
                    deleteConversation.mutate(selected, {
                      onError: () => {
                        setSelected([]);
                        void conversations.refetch();
                        void messages.refetch();
                      },
                      onSuccess: () => {
                        setSelected([]);
                        setSelecting(false);
                      },
                    })
                  }
                />
              </fieldset>
            </div>
          )}
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {conversations.isLoading ? (
              <p className="py-4 text-sm text-muted-foreground">Carregando conversas…</p>
            ) : conversations.error ? (
              <p role="status" className="py-4 text-sm text-muted-foreground">
                Não foi possível carregar as conversas.
              </p>
            ) : !conversations.data?.length ? (
              <p className="px-3 py-4 text-xs text-muted-foreground">Nenhuma conversa ainda.</p>
            ) : (
              [...conversations.data]
                .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
                .map((conversation) => (
                  <div key={conversation.id} className="flex min-w-0 items-center gap-1">
                    {selecting ? (
                      <label className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-4 hover:bg-accent">
                        <input
                          type="checkbox"
                          className="mt-1 size-4 shrink-0 accent-primary"
                          aria-label={`Selecionar ${conversation.title}`}
                          checked={selected.includes(conversation.id)}
                          disabled={deleteConversation.isPending}
                          onChange={(event) =>
                            setSelected((ids) =>
                              event.target.checked
                                ? [...ids, conversation.id]
                                : ids.filter((id) => id !== conversation.id),
                            )
                          }
                        />
                        <span className="line-clamp-2 text-sm">{conversation.title}</span>
                      </label>
                    ) : editing?.id === conversation.id ? (
                      <form
                        className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border bg-muted/30 p-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (!editing.title.trim() || renameConversation.isPending) return;
                          renameConversation.mutate(editing, { onSuccess: () => setEditing(null) });
                        }}
                      >
                        <Input
                          autoFocus
                          aria-label="Nome da conversa"
                          value={editing.title}
                          maxLength={200}
                          disabled={renameConversation.isPending}
                          className="min-w-0 flex-1"
                          onChange={(event) =>
                            setEditing({ ...editing, title: event.target.value })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Escape" && !renameConversation.isPending) {
                              event.preventDefault();
                              setEditing(null);
                            }
                          }}
                        />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          aria-label="Salvar nome"
                          disabled={!editing.title.trim() || renameConversation.isPending}
                        >
                          <Check className="size-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Cancelar renomeação"
                          disabled={renameConversation.isPending}
                          onClick={() => setEditing(null)}
                        >
                          <X className="size-4" aria-hidden />
                        </Button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            !!unsaved ||
                            context.isPending ||
                            deleteConversation.isPending ||
                            renameConversation.isPending
                          }
                          onClick={() => {
                            openConversation(conversation.id);
                            setHistoryOpen(false);
                          }}
                          aria-current={conversationId === conversation.id ? "true" : undefined}
                          className={`flex w-full items-start gap-3 rounded-xl px-3 py-4 text-left transition-colors hover:bg-accent disabled:opacity-50 ${conversationId === conversation.id ? "bg-accent text-accent-foreground" : ""}`}
                        >
                          <MessageCircle
                            className="mt-0.5 size-4 shrink-0 text-primary"
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span className="line-clamp-2 block text-sm font-medium leading-relaxed">
                              {conversation.title}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {conversation.created_at
                                ? new Date(conversation.created_at).toLocaleDateString("pt-BR")
                                : "Conversa salva"}
                            </span>
                          </span>
                        </button>
                        <fieldset
                          disabled={
                            busy ||
                            !!unsaved ||
                            context.isPending ||
                            deleteConversation.isPending ||
                            renameConversation.isPending
                          }
                          className="flex shrink-0 items-center disabled:opacity-50"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Renomear ${conversation.title}`}
                            title="Renomear conversa"
                            className="text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              setEditing({ id: conversation.id, title: conversation.title })
                            }
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <ConfirmDelete
                            what={conversation.title}
                            onConfirm={() => deleteConversation.mutate(conversation.id)}
                          />
                        </fieldset>
                      </>
                    )}
                  </div>
                ))
            )}
          </div>
        </SheetContent>
      </div>
    </Sheet>
  );
}
