import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Upload,
  Plus,
  Presentation,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, ErrorState, Loading } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useInsert, useTable, useUpdate } from "@/hooks/use-data";
import {
  changeSlide,
  deckSchema,
  newSlideDeck,
  readSlideDeck,
  SLIDE_FOLDER,
  type SlideDeck,
} from "@/lib/core/slides";
import { useStudyAI } from "@/hooks/use-study-ai";
import { parseStudyOutput } from "@/lib/core/study-tools";
import "./slide.css";

export function Slide() {
  const ai = useStudyAI();
  const [topic, setTopic] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [slideCount, setSlideCount] = useState("6");
  const [generationError, setGenerationError] = useState("");
  const importInput = useRef<HTMLInputElement>(null);
  const materials = useTable("materials");
  const insert = useInsert("materials", "Apresentação salva");
  const update = useUpdate("materials", "Apresentação salva");
  const [hasDeck, setHasDeck] = useState(false);
  const [deck, setDeck] = useState<SlideDeck>(newSlideDeck);
  const [id, setId] = useState<string>();
  const [index, setIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const saving = insert.isPending || update.isPending || ai.busy;
  const slide = deck.slides[index]!;
  function edit(next: SlideDeck) {
    setDeck(next);
    setDirty(true);
  }
  function replace(next: SlideDeck, nextId?: string) {
    if (dirty && !window.confirm("Descartar as alterações que ainda não foram salvas?")) return;
    setHasDeck(true);
    setDeck(next);
    setId(nextId);
    setIndex(0);
    setDirty(false);
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!presenting) return;
    const key = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowLeft", " ", "Home", "End"].includes(e.key)) e.preventDefault();
      if (e.key === "ArrowRight" || e.key === " ")
        setIndex((i) => Math.min(i + 1, deck.slides.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (e.key === "Home") setIndex(0);
      if (e.key === "End") setIndex(deck.slides.length - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [presenting, deck.slides.length]);
  function patch(field: "title" | "body" | "notes", value: string) {
    edit({
      ...deck,
      slides: deck.slides.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    });
  }
  async function generate() {
    if (dirty && !window.confirm("Substituir o rascunho atual por uma apresentação gerada com IA?"))
      return;
    setGenerationError("");
    try {
      const payload = (await ai.request({
        action: "generate",
        tool: "slides",
        count: Number(slideCount),
        ...(topic.trim() ? { topic: topic.trim() } : {}),
        ...(materialId
          ? { material_id: materialId }
          : sourceText.trim()
            ? { material: { name: "Conteúdo para apresentação", content: sourceText.trim() } }
            : {}),
      })) as { output: unknown };
      const output = parseStudyOutput(JSON.stringify(payload.output), "slides");
      if (output.type !== "slides") throw new Error("A IA não retornou uma apresentação válida.");
      setHasDeck(true);
      setDeck({ ...output.deck, theme: deck.theme });
      setId(undefined);
      setIndex(0);
      setDirty(true);
      toast.success("Apresentação gerada. Revise os slides e salve quando estiver pronta.");
    } catch (error) {
      setGenerationError(
        error instanceof Error ? error.message : "Não foi possível gerar os slides.",
      );
    }
  }
  async function save() {
    const parsed = deckSchema.safeParse(deck);
    if (!parsed.success) {
      toast.error("Informe um nome para a apresentação.");
      return;
    }
    const row = {
      name: parsed.data.title,
      content: JSON.stringify(parsed.data),
      kind: "txt" as const,
      folder: SLIDE_FOLDER,
      updated_at: new Date().toISOString(),
    };
    try {
      if (id) await update.mutateAsync({ id, patch: row });
      else {
        const nextId = crypto.randomUUID();
        await insert.mutateAsync({ ...row, id: nextId });
        setId(nextId);
      }
      setDirty(false);
    } catch {
      /* Mutation displays the error and keeps the draft. */
    }
  }
  async function importDeck(file?: File) {
    if (!file) return;
    try {
      if (file.size > 2000000) throw new Error("O arquivo deve ter até 2 MB.");
      const imported = readSlideDeck(await file.text());
      if (!imported)
        throw new Error("Arquivo de apresentação inválido. Importe um JSON exportado pelo Slide.");
      replace(imported);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível importar.");
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(deck, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${deck.title || "slides"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  const canvas = (
    <article className={`slide-canvas slide-theme-${deck.theme}`}>
      <div className="slide-eyebrow">STUDYMIND / {deck.title}</div>
      <div className="slide-canvas-copy">
        <h2>{slide.title || "Título do slide"}</h2>
        <div className="slide-body">{slide.body}</div>
      </div>
      <footer>
        <span>Conhecimento em perspectiva</span>
        <span>
          {String(index + 1).padStart(2, "0")} / {String(deck.slides.length).padStart(2, "0")}
        </span>
      </footer>
    </article>
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Slides"
        description="Transforme um tema ou material em uma apresentação com inteligência artificial."
        actions={
          hasDeck && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  if (
                    dirty &&
                    !window.confirm("Descartar as alterações que ainda não foram salvas?")
                  )
                    return;
                  setHasDeck(false);
                  setDeck(newSlideDeck());
                  setId(undefined);
                  setIndex(0);
                  setDirty(false);
                }}
                disabled={saving}
              >
                <Plus className="size-4" />
                Nova
              </Button>
              <Button onClick={() => setPresenting(true)}>
                <Presentation className="size-4" />
                Apresentar
              </Button>
            </>
          )
        }
      />
      <section className="slide-ai-panel" aria-labelledby="slide-ai-title">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-3 text-primary">
            <Sparkles className="size-5" />
          </span>
          <div>
            <h2 id="slide-ai-title" className="text-xl font-semibold">
              Sua próxima apresentação começa com uma ideia
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              A IA organiza o conteúdo, escreve os slides e prepara suas notas. Você revisa e
              personaliza.
            </p>
          </div>
        </div>
        <fieldset disabled={saving} className="slide-ai-fields">
          <label htmlFor="slide-topic">
            Qual é o tema?
            <Input
              id="slide-topic"
              maxLength={1000}
              value={topic}
              placeholder="Ex.: Fotossíntese para uma apresentação de biologia"
              onChange={(e) => setTopic(e.target.value)}
            />
          </label>
          <label htmlFor="slide-count">
            Quantidade de slides
            <select
              id="slide-count"
              value={slideCount}
              onChange={(e) => setSlideCount(e.target.value)}
            >
              {[4, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} slides
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="slide-source" className="slide-field-wide">
            Material de referência (opcional)
            <select
              id="slide-source"
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
            >
              <option value="">Usar tema ou texto abaixo</option>
              {(materials.data ?? [])
                .filter((m) => m.folder !== SLIDE_FOLDER)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </label>
          {!materialId && (
            <label htmlFor="slide-source-text" className="slide-field-wide">
              Cole seu conteúdo (opcional)
              <Textarea
                id="slide-source-text"
                rows={3}
                maxLength={15000}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Cole anotações ou um texto para a IA usar como base da apresentação."
              />
            </label>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-xs text-muted-foreground">
            {ai.demo
              ? "A geração com IA está disponível em uma conta real. O editor pode ser experimentado no modo demo."
              : ai.status === "checking"
                ? "Verificando disponibilidade da IA…"
                : ai.status !== "ready"
                  ? "IA não configurada neste ambiente. Configure o provedor no servidor para gerar apresentações."
                  : "Revise o conteúdo gerado antes de apresentar. A geração utiliza seus créditos de IA."}
          </p>
          <div className="flex gap-2">
            {ai.busy && (
              <Button variant="outline" onClick={ai.cancel}>
                Cancelar geração
              </Button>
            )}
            <Button
              disabled={
                saving ||
                ai.status !== "ready" ||
                (!materialId && !sourceText.trim() && topic.trim().length < 2)
              }
              onClick={generate}
            >
              <Sparkles className="size-4" />
              {ai.busy ? "Criando apresentação…" : "Gerar slides com IA"}
            </Button>
          </div>
        </div>
        {generationError && (
          <p role="alert" className="text-sm text-destructive">
            {generationError}
          </p>
        )}
      </section>
      {!hasDeck &&
        (materials.data ?? []).some(
          (m) => m.folder === SLIDE_FOLDER && readSlideDeck(m.content),
        ) && (
          <section className="slide-ai-panel">
            <h2 className="font-semibold">Apresentações salvas</h2>
            <div className="slide-library">
              {(materials.data ?? [])
                .filter((m) => m.folder === SLIDE_FOLDER && readSlideDeck(m.content))
                .map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      const saved = readSlideDeck(m.content);
                      if (saved) replace(saved, m.id);
                    }}
                  >
                    <Presentation className="size-4" />
                    {m.name}
                  </button>
                ))}
            </div>
          </section>
        )}
      {hasDeck && (
        <div className="slide-workspace">
          <aside className="slide-sidebar">
            <div className="slide-section-label">
              SEUS SLIDES <span>{deck.slides.length}/50</span>
            </div>
            <div className="slide-thumbnails">
              {deck.slides.map((s, i) => (
                <button
                  key={i}
                  className={`slide-thumbnail ${i === index ? "is-active" : ""}`}
                  onClick={() => setIndex(i)}
                  aria-label={`Slide ${i + 1}: ${s.title}`}
                  aria-current={i === index ? "true" : undefined}
                >
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <strong>{s.title || "Sem título"}</strong>
                  <small>{s.body || "Adicione conteúdo"}</small>
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              className="w-full"
              disabled={deck.slides.length >= 50 || saving}
              onClick={() => {
                edit({
                  ...deck,
                  slides: [...deck.slides, { title: "Novo slide", body: "", notes: "" }],
                });
                setIndex(deck.slides.length);
              }}
            >
              <Plus className="size-4" />
              Adicionar slide
            </Button>
            <div className="slide-section-label mt-7">APRESENTAÇÕES SALVAS</div>
            {materials.isLoading ? (
              <Loading />
            ) : materials.isError ? (
              <ErrorState error={materials.error} retry={() => materials.refetch()} />
            ) : (
              <div className="slide-library">
                {(materials.data ?? [])
                  .filter((m) => m.folder === SLIDE_FOLDER && readSlideDeck(m.content))
                  .map((m) => (
                    <button
                      key={m.id}
                      disabled={saving}
                      onClick={() => {
                        const saved = readSlideDeck(m.content);
                        if (saved) replace(saved, m.id);
                      }}
                    >
                      <Presentation className="size-4 shrink-0" />
                      <span>{m.name}</span>
                    </button>
                  ))}
                <p className="text-xs text-muted-foreground">
                  Salve para continuar depois. No modo demo, os dados são temporários.
                </p>
              </div>
            )}
          </aside>
          <main className="slide-editor">
            <div className="slide-toolbar">
              <span className="text-xs text-muted-foreground">
                {dirty ? "Alterações não salvas" : id ? "Apresentação salva" : "Novo rascunho"}
              </span>
              <div className="flex gap-2">
                <input
                  ref={importInput}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  aria-label="Arquivo de apresentação"
                  onChange={(e) => {
                    void importDeck(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => importInput.current?.click()}
                >
                  <Upload className="size-4" />
                  Importar
                </Button>
                <Button size="sm" variant="ghost" onClick={download}>
                  <Download className="size-4" />
                  Exportar
                </Button>
                <Button size="sm" onClick={save} disabled={saving}>
                  {saving ? (
                    "Salvando…"
                  ) : (
                    <>
                      <Save className="size-4" />
                      Salvar
                    </>
                  )}
                </Button>
              </div>
            </div>
            {canvas}
            <div className="slide-controls">
              <div className="flex gap-1">
                {(
                  [
                    ["up", ArrowUp, "Mover para cima"],
                    ["down", ArrowDown, "Mover para baixo"],
                    ["duplicate", Copy, "Duplicar slide"],
                    ["remove", Trash2, "Excluir slide"],
                  ] as const
                ).map(([action, Icon, label]) => (
                  <Button
                    key={action}
                    size="icon"
                    variant="ghost"
                    aria-label={label}
                    disabled={
                      saving ||
                      (action === "up" && index === 0) ||
                      (action === "down" && index === deck.slides.length - 1) ||
                      (action === "remove" && deck.slides.length === 1) ||
                      (action === "duplicate" && deck.slides.length === 50)
                    }
                    onClick={() => {
                      const next = changeSlide(deck, index, action);
                      edit(next);
                      setIndex(
                        action === "up"
                          ? index - 1
                          : action === "down" || action === "duplicate"
                            ? index + 1
                            : Math.min(index, next.slides.length - 1),
                      );
                    }}
                  >
                    <Icon className="size-4" />
                  </Button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                Slide {index + 1} de {deck.slides.length}
              </span>
            </div>
            <fieldset disabled={saving} className="slide-fields">
              <label>
                Nome da apresentação
                <Input
                  maxLength={160}
                  value={deck.title}
                  onChange={(e) => edit({ ...deck, title: e.target.value })}
                />
              </label>
              <label>
                Tema
                <select
                  value={deck.theme}
                  onChange={(e) => edit({ ...deck, theme: e.target.value as SlideDeck["theme"] })}
                >
                  <option value="midnight">Meia-noite</option>
                  <option value="paper">Papel</option>
                  <option value="forest">Floresta</option>
                </select>
              </label>
              <label className="slide-field-wide">
                Título do slide
                <Input
                  maxLength={160}
                  value={slide.title}
                  onChange={(e) => patch("title", e.target.value)}
                />
              </label>
              <label className="slide-field-wide">
                Conteúdo
                <Textarea
                  rows={4}
                  maxLength={6000}
                  placeholder="Escreva os pontos principais, um por linha…"
                  value={slide.body}
                  onChange={(e) => patch("body", e.target.value)}
                />
              </label>
              <label className="slide-field-wide">
                Notas do apresentador
                <Textarea
                  rows={2}
                  maxLength={6000}
                  placeholder="Só você vê estas notas no editor."
                  value={slide.notes}
                  onChange={(e) => patch("notes", e.target.value)}
                />
              </label>
            </fieldset>
          </main>
        </div>
      )}
      <Dialog open={presenting} onOpenChange={setPresenting}>
        <DialogContent className="slide-presenter">
          <DialogTitle className="sr-only">Apresentação: {deck.title}</DialogTitle>
          {canvas}
          <div className="slide-presenter-controls">
            <Button
              variant="ghost"
              onClick={() => setIndex((i) => i - 1)}
              disabled={index === 0}
              aria-label="Slide anterior"
            >
              <ChevronLeft />
            </Button>
            <span aria-live="polite">
              {index + 1} / {deck.slides.length}
            </span>
            <Button
              variant="ghost"
              onClick={() => setIndex((i) => i + 1)}
              disabled={index === deck.slides.length - 1}
              aria-label="Próximo slide"
            >
              <ChevronRight />
            </Button>
            <Button variant="ghost" onClick={() => setPresenting(false)}>
              <X className="size-4" />
              Sair
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
