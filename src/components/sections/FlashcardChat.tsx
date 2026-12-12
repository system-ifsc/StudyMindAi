import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  Plus,
  Headphones,
  MessageCircle,
  Pencil,
  Check,
  X,
  Camera,
  Image,
  Paperclip,
  NotebookPen,
  Layers,
  List,
  ClipboardCheck,
  Youtube,
  Target,
  BookHeart,
  MessageCircleQuestion,
} from "lucide-react";
import { useAssistantSession } from "@/hooks/use-assistant-session";
import { MarkdownContent } from "@/components/app/MarkdownContent";
import { modes, modeDetails, type Mode } from "./flashcard-modes";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDelete } from "@/components/app/ui";
import "./FlashcardChat.css";
import { ChatCamera } from "./ChatCamera";

export function FlashcardChat({
  selection,
  onBack,
  onSelect,
}: {
  selection: Mode | "podcast";
  onBack: () => void;
  onOpen: () => void;
  onSelect: (selection: Mode | "podcast") => void;
}) {
  const chat = useAssistantSession();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  function preparePrompt(prompt: string) {
    chat.setInput(prompt);
    setAddOpen(false);
    requestAnimationFrame(() => composer.current?.focus());
  }
  const studyActions = [
    {
      label: "Me faça um quiz",
      icon: NotebookPen,
      color: "#e86bb1",
      prompt: "Crie um quiz sobre ",
    },
    {
      label: "Criar Cartões de estudo",
      icon: Layers,
      color: "#13bd91",
      prompt: "Crie cartões de estudo sobre ",
    },
    {
      label: "Guia de estudo",
      icon: List,
      color: "#a78bea",
      prompt: "Crie um guia de estudo sobre ",
    },
    {
      label: "Criar simulado",
      icon: ClipboardCheck,
      color: "#71aafa",
      prompt: "Crie um simulado sobre ",
    },
    {
      label: "Analisar vídeo do YouTube",
      icon: Youtube,
      color: "#f18b68",
      prompt:
        "Quero estudar este vídeo do YouTube. Vou fornecer o link e a transcrição para análise: ",
    },
    {
      label: "Plano de Prova",
      icon: Target,
      color: "#13bd91",
      prompt: "Me ajude a preparar um plano de estudo para a prova de ",
    },
    { label: "Resumir", icon: BookHeart, color: "#f18b68", prompt: "Resuma este conteúdo: " },
    {
      label: "Explique",
      icon: MessageCircleQuestion,
      color: "#f18b68",
      prompt: "Explique este assunto: ",
    },
  ];
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  function openConversation(id: string) {
    const conversation = chat.conversations.data?.find((item) => item.id === id);
    chat.setConversationId(id);
    chat.setInput("");
    chat.setError("");
    chat.setSubjectId(conversation?.subject_id ?? "");
    chat.setMat(conversation?.material_id ?? "");
    chat.setMode(
      conversation?.mode === "review"
        ? "review"
        : conversation?.mode === "questions"
          ? "evaluator"
          : "teacher",
    );
    chat.setLevel(
      conversation?.level === "beginner"
        ? "simple"
        : conversation?.level === "advanced"
          ? "advanced"
          : "standard",
    );
    setHistoryOpen(false);
  }
  const cannotSwitch =
    chat.busy ||
    chat.attaching ||
    !!chat.unsaved ||
    chat.renameConversation.isPending ||
    chat.deleteConversation.isPending;
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const shortcuts = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = shortcuts.current;
    if (!strip) return;
    function handleWheel(event: WheelEvent) {
      if (!strip || event.ctrlKey || strip.scrollWidth <= strip.clientWidth) return;
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const delta =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1);
      const previous = strip.scrollLeft;
      strip.scrollLeft += delta;
      if (strip.scrollLeft !== previous) event.preventDefault();
    }
    strip.addEventListener("wheel", handleWheel, { passive: false });
    return () => strip.removeEventListener("wheel", handleWheel);
  }, []);
  useEffect(() => {
    const field = composer.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 144)}px`;
  }, [chat.input]);
  const title = selection === "podcast" ? "Podcast" : modes[selection];
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: "nearest" });
  }, [chat.msgs.length, chat.partial]);
  return (
    <section className="fc-chat" aria-label={`Chat de ${title}`}>
      <header className="fc-chat-header">
        <button onClick={onBack} aria-label="Voltar ao painel">
          <ArrowLeft />
        </button>
        <div>
          <small>STUDYMIND</small>
          <h2>{title}</h2>
        </div>
        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              className="fc-chat-history-trigger"
              aria-label="Abrir histórico de conversas"
              title="Histórico de conversas"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 8h16M4 16h11" />
              </svg>
            </button>
          </SheetTrigger>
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
              disabled={cannotSwitch}
              onClick={() => openConversation("")}
            >
              <Plus className="size-4" aria-hidden />
              Nova conversa
            </Button>
            <div className="mt-7 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Conversas recentes</h2>
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="Conversas salvas">
              {chat.conversations.isPending && (
                <p role="status" className="py-4 text-sm text-muted-foreground">
                  Carregando conversas…
                </p>
              )}
              {chat.conversations.isError && (
                <p role="alert" className="text-sm text-destructive">
                  Não foi possível carregar o histórico.{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void chat.conversations.refetch()}
                  >
                    Tentar novamente
                  </button>
                </p>
              )}
              {!chat.conversations.isPending &&
                !chat.conversations.isError &&
                !chat.conversations.data?.length && (
                  <p className="px-3 py-4 text-xs text-muted-foreground">Nenhuma conversa ainda.</p>
                )}
              {[...(chat.conversations.data ?? [])]
                .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
                .map((conversation) => (
                  <div key={conversation.id} className="flex min-w-0 items-center gap-1">
                    {editing?.id === conversation.id ? (
                      <form
                        className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border bg-muted/30 p-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (!editing.title.trim() || cannotSwitch) return;
                          chat.renameConversation.mutate(editing, {
                            onSuccess: () => setEditing(null),
                          });
                        }}
                      >
                        <Input
                          autoFocus
                          aria-label="Título da conversa"
                          maxLength={200}
                          value={editing.title}
                          disabled={cannotSwitch}
                          onChange={(event) =>
                            setEditing({ ...editing, title: event.target.value })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Escape" && !cannotSwitch) {
                              event.preventDefault();
                              setEditing(null);
                            }
                          }}
                        />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          aria-label="Salvar título"
                          disabled={cannotSwitch || !editing.title.trim()}
                        >
                          <Check className="size-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Cancelar edição"
                          disabled={cannotSwitch}
                          onClick={() => setEditing(null)}
                        >
                          <X className="size-4" aria-hidden />
                        </Button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={cannotSwitch}
                          aria-current={
                            chat.conversationId === conversation.id ? "true" : undefined
                          }
                          className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-3 py-4 text-left transition-colors hover:bg-accent aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground disabled:opacity-50"
                          onClick={() => openConversation(conversation.id)}
                        >
                          <MessageCircle
                            aria-hidden
                            className="mt-0.5 size-4 shrink-0 text-primary"
                          />
                          <span className="min-w-0">
                            <span className="line-clamp-2 block text-sm font-medium leading-relaxed">
                              {conversation.title || "Conversa sem título"}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {conversation.created_at
                                ? new Date(conversation.created_at).toLocaleDateString("pt-BR")
                                : "Conversa salva"}
                            </span>
                          </span>
                        </button>
                        <fieldset
                          disabled={cannotSwitch}
                          className="flex shrink-0 items-center disabled:opacity-50"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Editar título de ${conversation.title}`}
                            title="Editar título"
                            onClick={() =>
                              setEditing({ id: conversation.id, title: conversation.title })
                            }
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          <ConfirmDelete
                            what={conversation.title || "esta conversa"}
                            onConfirm={() => chat.deleteConversation.mutate(conversation.id)}
                          />
                        </fieldset>
                      </>
                    )}
                  </div>
                ))}
            </div>
          </SheetContent>
        </Sheet>
      </header>
      <div className="fc-chat-transcript" aria-live="polite" aria-busy={chat.busy}>
        {!chat.msgs.length && !chat.busy && (
          <div className="fc-chat-welcome">
            <div className="fc-chat-mascot-peek">
              <img
                className="fc-cat-mascot"
                src="/studymind-cat.svg"
                alt="Gatinho de óculos do StudyMind"
              />
            </div>
            <div className="fc-chat-bubble">
              <h3>
                {selection === "cards"
                  ? "Bora aprender? Transforme seu conteúdo em flashcards!"
                  : `Hora de estudar! Escolha um tema para praticar ${title.toLowerCase()}.`}
              </h3>
            </div>
          </div>
        )}
        {chat.msgs.map((message) => (
          <article
            key={message.id}
            className={`fc-chat-message fc-chat-message-${message.role} ${message.role !== "user" ? "fc-chat-message-with-cat" : ""}`}
          >
            {message.role !== "user" && (
              <div className="fc-chat-message-author">
                <img
                  className="fc-cat-mascot"
                  src="/studymind-cat-avatar.svg?v=3"
                  alt="Gatinho do StudyMind"
                />
              </div>
            )}
            <MarkdownContent
              content={
                message.role === "user"
                  ? message.content.replace(/^Contexto da atividade: [^\n]*\n/, "")
                  : message.content
              }
            />
          </article>
        ))}
        {chat.busy && (
          <article className="fc-chat-message fc-chat-message-with-cat" role="status">
            <div className="fc-chat-message-author">
              <img
                className="fc-cat-mascot"
                src="/studymind-cat-avatar.svg?v=3"
                alt="Gatinho do StudyMind"
              />
            </div>
            <MarkdownContent content={chat.partial || "Preparando resposta…"} />
          </article>
        )}
        <div ref={bottom} />
      </div>
      <ChatCamera open={cameraOpen} onOpenChange={setCameraOpen} onCapture={chat.attach} />
      <footer className="fc-chat-footer">
        <div
          ref={shortcuts}
          className="fc-chat-shortcuts"
          aria-label="Métodos de estudo"
          role="group"
          tabIndex={0}
        >
          {Object.entries(modes).map(([value, label]) => {
            const mode = value as Mode;
            const Icon = modeDetails[mode].icon;
            return (
              <button
                key={mode}
                type="button"
                aria-label={`Estudar: ${label}`}
                title={modeDetails[mode].description}
                aria-pressed={selection === mode}
                onClick={() => onSelect(mode)}
              >
                <Icon aria-hidden />
                {label}
              </button>
            );
          })}
          <button
            type="button"
            aria-label="Criar podcast"
            aria-pressed={selection === "podcast"}
            onClick={() => onSelect("podcast")}
          >
            <Headphones aria-hidden />
            Podcast
          </button>
        </div>
        {chat.status === "off" && (
          <p role="status">
            {chat.repo.mode === "demo"
              ? "O chat com IA não está disponível na demonstração."
              : "IA indisponível neste ambiente."}
          </p>
        )}
        {chat.error && <p role="alert">{chat.error}</p>}
        {chat.unsaved && (
          <button
            onClick={() => {
              if (chat.unsaved)
                void chat
                  .persistAnswer(chat.unsaved)
                  .catch((cause: unknown) =>
                    chat.setError(
                      cause instanceof Error
                        ? cause.message
                        : "Não foi possível salvar a resposta.",
                    ),
                  );
            }}
          >
            Tentar salvar resposta novamente
          </button>
        )}
        {chat.attachmentStatus && <p role="status">{chat.attachmentStatus}</p>}
        {chat.activeMaterial && (
          <p>
            Material: {chat.activeMaterial.name}
            <button onClick={() => chat.setMat("")}> Remover</button>
          </p>
        )}
        <form
          className="fc-chat-composer"
          onSubmit={(event) => void chat.send(event, undefined, title)}
        >
          <input
            ref={chat.attachmentInput}
            type="file"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                setAddOpen(false);
                void chat.attach(file);
              }
              event.target.value = "";
            }}
          />
          <Sheet open={addOpen} onOpenChange={setAddOpen}>
            <SheetTrigger asChild>
              <button type="button" className="fc-chat-add-trigger" aria-label="Adicionar ao chat">
                <Plus aria-hidden />
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="fc-chat-add-sheet">
              <div className="fc-chat-add-handle" aria-hidden />
              <SheetHeader>
                <SheetTitle>Adicionar ao chat</SheetTitle>
                <SheetDescription className="sr-only">
                  Anexe um material, escolha o modo de resposta ou prepare uma atividade.
                </SheetDescription>
              </SheetHeader>
              {([photoInput] as const).map((ref, index) => (
                <input
                  key={index}
                  ref={ref}
                  type="file"
                  aria-label="Escolher foto da galeria"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      setAddOpen(false);
                      void chat.attach(file);
                    }
                    event.target.value = "";
                  }}
                />
              ))}
              <div className="fc-chat-add-media">
                <button
                  type="button"
                  disabled={chat.busy || chat.attaching || chat.status !== "ready"}
                  onClick={() => {
                    setAddOpen(false);
                    setCameraOpen(true);
                  }}
                >
                  <Camera aria-hidden /> Câmera
                </button>
                <button
                  type="button"
                  disabled={chat.busy || chat.attaching || chat.status !== "ready"}
                  onClick={() => photoInput.current?.click()}
                >
                  <Image aria-hidden /> Fotos
                </button>
              </div>
              <button
                className="fc-chat-add-file"
                type="button"
                disabled={chat.busy || chat.attaching || chat.status !== "ready"}
                onClick={() => chat.attachmentInput.current?.click()}
              >
                <Paperclip aria-hidden /> Enviar arquivo
              </button>
              {chat.status !== "ready" && (
                <p className="fc-chat-add-notice" role="status">
                  Anexos disponíveis quando a IA estiver conectada.
                </p>
              )}
              <div className="fc-chat-add-response">
                <h3>Modo de Resposta</h3>
                <div role="group" aria-label="Modo de Resposta">
                  {(
                    [
                      ["teacher", "Me Ensina"],
                      ["evaluator", "Resolver"],
                      ["review", "Focar"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={chat.mode === mode}
                      disabled={chat.busy}
                      onClick={() => chat.setMode(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="fc-chat-add-actions">
                {studyActions.map(({ label, icon: Icon, color, prompt }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={chat.busy}
                    onClick={() => preparePrompt(prompt)}
                  >
                    <Icon aria-hidden style={{ color }} />
                    {label}
                  </button>
                ))}
              </div>
            </SheetContent>
          </Sheet>
          <textarea
            ref={composer}
            aria-label="Mensagem"
            placeholder={
              selection === "cards"
                ? "Qual assunto vamos estudar?"
                : `Pergunte sobre ${title.toLowerCase()}…`
            }
            value={chat.input}
            onChange={(event) => chat.setInput(event.target.value)}
            maxLength={4000}
            rows={1}
            disabled={chat.busy}
          />
          <button
            type="submit"
            aria-label="Enviar mensagem"
            disabled={
              !chat.input.trim() ||
              chat.busy ||
              chat.attaching ||
              chat.status !== "ready" ||
              !!chat.unsaved
            }
          >
            <ArrowUp />
          </button>
        </form>
      </footer>
    </section>
  );
}
