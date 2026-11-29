import { SourcePreview } from "./SourcePreview";
import { MarkdownContent, CopyText } from "@/components/app/MarkdownContent";
import {
  Send,
  Sparkles,
  Info,
  Plus,
  SlidersHorizontal,
  Square,
  ChevronDown,
  Paperclip,
  RotateCcw,
} from "lucide-react";
import { NativeSelect, PageHeader, Panel, Spin } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useAssistantSession } from "@/hooks/use-assistant-session";
import type { TutorMode, ExplanationLevel } from "@/lib/core/assistant";

export function Assistant() {
  const {
    sourcePart,
    setSourcePart,
    materialWindows,
    qc,
    repo,
    mats,
    attachmentInput,
    attaching,
    partial,
    status,
    subjects,
    conversations,
    messages,
    sources,
    feedback,
    contextOpen,
    setContextOpen,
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
  } = useAssistantSession();

  return (
    <div className="space-y-6">
      <PageHeader title="Assistente IA" />
      {status === "off" ? (
        <div role="status" className="flex gap-3 rounded-2xl border bg-surface p-5 text-sm">
          <Info className="mt-0.5 size-4 text-primary" aria-hidden />
          <p>
            {repo.mode === "demo"
              ? "O assistente não funciona no modo demonstração. Crie uma conta para usá-lo."
              : "A IA está indisponível neste ambiente. Histórico e materiais continuam acessíveis. Nenhuma resposta será simulada."}
          </p>
        </div>
      ) : null}
      <Panel className="overflow-hidden p-0 sm:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-sm font-semibold">Seu tutor de estudos</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {status === "checking"
                  ? "Verificando disponibilidade…"
                  : status === "off"
                    ? "IA indisponível · histórico acessível"
                    : "Pronto para ajudar"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={contextOpen}
              aria-controls="assistant-study-context"
              onClick={() => setContextOpen((open) => !open)}
              className="gap-2 text-muted-foreground"
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              Contexto do estudo
              <ChevronDown
                className={`size-3.5 transition-transform ${contextOpen ? "rotate-180" : ""}`}
                aria-hidden
              />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setConversationId("");
                setError("");
              }}
              disabled={busy || !!unsaved || context.isPending}
            >
              <Plus className="size-4" aria-hidden />
              Nova conversa
            </Button>
          </div>
        </div>
        <div
          className="flex flex-wrap items-center gap-2 border-b px-5 py-3 text-xs text-muted-foreground"
          aria-label="Contexto ativo"
        >
          <span>
            {mode === "teacher"
              ? "Professor: explicações e exemplos"
              : mode === "review"
                ? "Revisão ativa: uma pergunta por vez"
                : "Avaliador: feedback da sua tentativa"}
          </span>
          <span>
            ·{" "}
            {level === "simple"
              ? "Introdutório"
              : level === "advanced"
                ? "Avançado"
                : "Intermediário"}
          </span>
          <span>
            · {mats.data?.find((m) => m.id === mat)?.name ?? "Sem material principal"}
            {extraMaterials.length > 0 ? ` + ${extraMaterials.length} fonte(s)` : ""}
            {materialWindows.length > 0
              ? ` · análise parcial: parte ${sourcePart + 1}/${materialWindows.length}`
              : ""}
          </span>
          {includeProgress && <span>· Uso do progresso autorizado</span>}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || context.isPending || !!unsaved}
            onClick={() => void changeContext({ mode: "review" })}
          >
            Praticar sem revelar a resposta
          </Button>
        </div>
        <div
          className={`grid ${contextOpen ? "lg:grid-cols-[280px_minmax(0,1fr)]" : "grid-cols-1"}`}
        >
          <aside
            id="assistant-study-context"
            hidden={!contextOpen}
            aria-label="Configurações do contexto do estudo"
            className="border-b bg-muted/20 p-5 lg:border-r lg:border-b-0"
          >
            <div className="mb-5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Personalize a conversa
            </div>
            <p className="mb-5 -mt-3 text-xs leading-relaxed text-muted-foreground">
              Escolha o assunto e o modo de estudo.
            </p>
            {materialWindows.length > 0 && (
              <div className="mb-4 space-y-2">
                <Label htmlFor="ai-source-window">Trecho do material</Label>
                <NativeSelect
                  id="ai-source-window"
                  value={String(sourcePart)}
                  onChange={(e) => setSourcePart(Number(e.target.value))}
                  disabled={busy}
                >
                  {materialWindows.map((window, index) => (
                    <option key={window.start} value={index}>
                      {window.label}
                    </option>
                  ))}
                </NativeSelect>
                <p className="text-xs text-muted-foreground">
                  Apenas o trecho selecionado será analisado.
                </p>
              </div>
            )}
            <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="space-y-1.5">
                <Label htmlFor="ai-subject">Disciplina</Label>
                <NativeSelect
                  id="ai-subject"
                  value={subjectId}
                  disabled={busy || !!unsaved || context.isPending}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    setConversationId("");
                  }}
                >
                  <option value="">Geral</option>
                  {subjects.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ai-history">Histórico salvo</Label>
                <NativeSelect
                  id="ai-history"
                  value={conversationId}
                  disabled={busy || !!unsaved || context.isPending}
                  onChange={(e) => {
                    setConversationId(e.target.value);
                    const c = conversations.data?.find((c) => c.id === e.target.value);
                    if (c) {
                      setMat(c.material_id ?? "");
                      setMode(
                        c.mode === "review"
                          ? "review"
                          : c.mode === "questions"
                            ? "evaluator"
                            : "teacher",
                      );
                      setLevel(
                        c.level === "beginner"
                          ? "simple"
                          : c.level === "advanced"
                            ? "advanced"
                            : "standard",
                      );
                    }
                  }}
                >
                  <option value="">Nova conversa</option>
                  {conversations.data
                    ?.filter((c) => c.subject_id === (subjectId || null))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </NativeSelect>
              </div>
            </div>
            {[conversations, messages, sources, subjects].some((q) => q.error) && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                Não foi possível carregar o histórico.{" "}
                <button onClick={() => qc.invalidateQueries({ queryKey: [repo.mode] })}>
                  Tentar novamente
                </button>
              </p>
            )}
            <div className="mb-4 space-y-1.5">
              <Label htmlFor="ai-mat">Material de referência</Label>
              <NativeSelect
                id="ai-mat"
                value={mat}
                disabled={busy || !!unsaved || context.isPending}
                onChange={(e) => void changeContext({ material: e.target.value })}
              >
                <option value="">Sem material selecionado</option>
                {mats.data?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {materialWindows.length > 0 && (
              <div className="mb-4 space-y-2">
                <Label htmlFor="ai-source-window">Trecho do material</Label>
                <NativeSelect
                  id="ai-source-window"
                  value={String(sourcePart)}
                  onChange={(e) => setSourcePart(Number(e.target.value))}
                  disabled={busy}
                >
                  {materialWindows.map((window, index) => (
                    <option key={window.start} value={index}>
                      {window.label}
                    </option>
                  ))}
                </NativeSelect>
                <p className="text-xs text-muted-foreground">
                  Apenas o trecho selecionado será analisado.
                </p>
              </div>
            )}
            <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="space-y-1.5">
                <Label htmlFor="tutor-mode">Como estudar</Label>
                <NativeSelect
                  id="tutor-mode"
                  value={mode}
                  disabled={busy || context.isPending}
                  onChange={(e) => void changeContext({ mode: e.target.value as TutorMode })}
                >
                  <option value="teacher">Professor</option>
                  <option value="evaluator">Avaliador</option>
                  <option value="review">Revisão ativa</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tutor-level">Nível de explicação</Label>
                <NativeSelect
                  id="tutor-level"
                  value={level}
                  disabled={busy || context.isPending}
                  onChange={(e) =>
                    void changeContext({ level: e.target.value as ExplanationLevel })
                  }
                >
                  <option value="simple">Introdutório</option>
                  <option value="standard">Intermediário</option>
                  <option value="advanced">Avançado</option>
                </NativeSelect>
              </div>
            </div>
            <fieldset className="space-y-2 text-sm" disabled={busy || context.isPending}>
              <legend className="mb-2 font-medium">Comparar outros materiais</legend>
              <p className="text-xs text-muted-foreground">
                Até 5 fontes · 60 mil caracteres no total.
              </p>
              {mats.data
                ?.filter((m) => m.id !== mat)
                .map((m) => (
                  <label key={m.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={extraMaterials.includes(m.id)}
                      disabled={
                        !extraMaterials.includes(m.id) &&
                        extraMaterials.filter((id) => id !== mat).length >= (mat ? 4 : 5)
                      }
                      onChange={(e) =>
                        setExtraMaterials((ids) =>
                          e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id),
                        )
                      }
                    />
                    {m.name}
                  </label>
                ))}
            </fieldset>
            <label className="mt-5 flex items-start gap-2.5 border-t pt-4 text-sm leading-relaxed">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0 accent-primary"
                checked={includeProgress}
                onChange={(e) => setIncludeProgress(e.target.checked)}
                disabled={busy || context.isPending}
              />
              <span>
                Incluir meu progresso
                <span className="mt-1 block text-xs text-muted-foreground">
                  Considere minhas dificuldades e revisões pendentes nas respostas.
                </span>
              </span>
            </label>
          </aside>
          <div className="flex min-w-0 flex-col p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap gap-2" aria-label="Modos de estudo">
              {[
                { label: "Tutor", mode: "teacher" as const, level: "standard" as const },
                { label: "Revisão", mode: "review" as const, level: "standard" as const },
                { label: "Explicação simples", mode: "teacher" as const, level: "simple" as const },
                {
                  label: "Preparação para provas",
                  mode: "evaluator" as const,
                  level: "standard" as const,
                },
              ].map((item) => (
                <Button
                  key={item.label}
                  size="sm"
                  variant={mode === item.mode && level === item.level ? "secondary" : "ghost"}
                  aria-pressed={mode === item.mode && level === item.level}
                  disabled={busy || context.isPending || !!unsaved}
                  onClick={() => void changeContext({ mode: item.mode, level: item.level })}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div
              className="max-h-[60vh] min-h-80 flex-1 space-y-5 overflow-y-auto overscroll-contain pr-1"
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
                <div className="flex min-h-64 flex-col items-center justify-center px-4 text-center">
                  <span className="mb-5 rounded-2xl bg-primary/10 p-4 text-primary">
                    <Sparkles className="size-7" aria-hidden />
                  </span>
                  <h3 className="text-2xl font-semibold tracking-tight">
                    O que vamos entender hoje?
                  </h3>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
                    Envie uma dúvida ou um material.
                  </p>
                  <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                    {[
                      "Explique o conceito principal do meu material",
                      "Faça uma pergunta de revisão por vez",
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => setInput(prompt)}
                        className="rounded-xl border p-4 text-left text-sm transition-colors hover:bg-accent"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.role === "user"
                      ? "ml-auto max-w-[92%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-4 py-3 text-sm leading-relaxed text-primary-foreground sm:max-w-[85%]"
                      : "max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-bl-md border bg-muted/20 px-4 py-4 text-sm leading-relaxed sm:max-w-[92%]"
                  }
                >
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide opacity-70">
                    {m.role === "user" ? "Você" : "Assistente"}
                  </p>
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
                  {m.role === "assistant" && Array.isArray(m.sources) && m.sources.length > 0 && (
                    <div className="mt-3 border-t pt-2 text-xs text-muted-foreground">
                      Material fornecido como contexto:{" "}
                      {m.sources.map((s, index) => `[${index + 1}] ${s.name}`).join(", ")}. Confira
                      a resposta no original.
                      {m.sources.map(
                        (source, index) =>
                          source.id && (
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
            </div>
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
                <p className="text-sm">Resposta recebida. O salvamento ainda não foi confirmado.</p>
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
            <form
              onSubmit={(e) => void send(e)}
              className="mt-5 flex items-end gap-2 rounded-2xl border bg-background/70 p-2 shadow-sm focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/10"
            >
              <input
                ref={attachmentInput}
                type="file"
                className="sr-only"
                aria-label="Anexar material"
                accept=".txt,.md,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void attach(file);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="mb-1 shrink-0"
                aria-label="Anexar arquivo de estudo"
                disabled={attaching || busy || !!unsaved || repo.mode === "demo"}
                onClick={() => attachmentInput.current?.click()}
              >
                {attaching ? <Spin /> : <Paperclip className="size-4" />}
              </Button>
              <Textarea
                id="assistant-question"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escreva sua pergunta…"
                aria-label="Pergunta"
                maxLength={4000}
                className="min-h-16 max-h-40 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:border-transparent"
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
                  className="mb-1 shrink-0"
                  onClick={() => abort.current?.abort()}
                >
                  <Square className="size-3" aria-hidden /> Parar
                </Button>
              ) : (
                <Button
                  type="submit"
                  aria-label="Enviar"
                  className="mb-1 size-10 shrink-0 rounded-xl p-0"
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
                  <Send className="size-4" />
                </Button>
              )}
            </form>
            <div className="mt-3 flex justify-end text-[11px] text-muted-foreground">
              <span>{input.length.toLocaleString("pt-BR")} / 4.000</span>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}
