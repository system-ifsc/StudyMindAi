import { WorkspaceStats } from "@/components/app/StudyWorkspace";
import { libraryMaterials } from "@/lib/core/study-workspace";
import { materialReviewTasks } from "@/lib/core/engagement";
import { today } from "@/lib/core/dates";
import { useMemo, useRef, useState } from "react";
import { FileText, Upload, Pencil, Save, Star, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { useInsert, useRemove, useTable, useUpdate, useRepo, useSave } from "@/hooks/use-data";
import {
  ConfirmDelete,
  Empty,
  ErrorState,
  Loading,
  NativeSelect,
  PageHeader,
  Panel,
  Spin,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { StudyText } from "./StudyText";
import { StudyTools } from "./StudyTools";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MAX_CHARS, validateContent, validateFile } from "@/lib/core/files";
import type { Material } from "@/lib/core/types";
import { printMaterial } from "@/lib/print-material";

export function Materials() {
  const repo = useRepo();
  const schedule = useSave<Material>(
    async (r, m) => {
      const existing = await r.list("tasks");
      for (const task of materialReviewTasks(m, today(), existing)) await r.insert("tasks", task);
    },
    {
      invalidate: ["tasks"],
      success: "Revisões de 1, 7 e 30 dias adicionadas ao calendário e planejamento",
    },
  );
  const subjects = useTable("subjects");
  const [subjectFilter, setSubjectFilter] = useState("");
  const originals = useTable("material_files");
  const mats = useTable("materials");
  const ins = useInsert("materials", "Material salvo"),
    upd = useUpdate("materials", "Alterações salvas"),
    del = useRemove("materials");
  const [sel, setSel] = useState<Material | null>(null),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState("");
  const [newNote, setNewNote] = useState(false);
  const [query, setQuery] = useState("");
  const [folderFilter, setFolderFilter] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [dragging, setDragging] = useState(false);
  const folders = [
    ...new Set((mats.data ?? []).map((m) => m.folder).filter((f): f is string => !!f)),
  ].sort();
  const [reading, setReading] = useState(false);
  const [ocrEnabled, setOcrEnabled] = useState(false);
  const [readProgress, setReadProgress] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const filtered = useMemo(
    () =>
      libraryMaterials(mats.data ?? [], {
        query,
        subject: subjectFilter,
        folder: folderFilter,
        favorites: favoritesOnly,
      }),
    [mats.data, query, subjectFilter, folderFilter, favoritesOnly],
  );

  async function onFile(file: File) {
    const v = validateFile(file.name, file.size);
    if (!v.ok) {
      toast.error(v.error);
      return;
    }
    setReading(true);
    try {
      let text: string;
      if (v.kind === "pdf") {
        const { extractPdfText } = await import("@/lib/pdf-extract");
        text = await extractPdfText(file, { ocr: ocrEnabled, onProgress: setReadProgress });
        if (!text.trim())
          throw new Error(
            "Este PDF não tem texto extraível. Ative o OCR para reconhecer páginas digitalizadas. Nada foi salvo.",
          );
      } else if (v.kind === "docx" || v.kind === "pptx") {
        const { extractOfficeText } = await import("@/lib/document-extract");
        text = await extractOfficeText(file, v.kind);
      } else if (v.kind === "image") {
        const { extractImageText } = await import("@/lib/image-extract");
        text = await extractImageText(file, setReadProgress);
      } else text = await file.text();
      const err = validateContent(text);
      if (err) throw new Error(err);
      const id = crypto.randomUUID();
      await ins.mutateAsync({
        id,
        name: file.name.slice(0, 150),
        kind: v.kind === "txt" || v.kind === "pdf" ? v.kind : "md",
        content: text,
        subject_id: subjectFilter || null,
        folder: folderFilter,
      });
      try {
        await repo.uploadMaterialFile(id, file);
        await originals.refetch();
      } catch (e) {
        throw new Error(
          `O texto foi salvo. Não foi possível guardar o arquivo original: ${(e as Error).message}`,
        );
      }
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível ler o arquivo.");
    } finally {
      setReading(false);
      setReadProgress("");
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Materiais"
        actions={
          <>
            <Button variant="outline" onClick={() => setNewNote(true)}>
              Nova anotação
            </Button>
            <input
              ref={input}
              type="file"
              accept=".txt,.md,.markdown,.pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="sr-only"
              id="mat-file"
              aria-label="Arquivo de estudo"
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
            <Button onClick={() => input.current?.click()} disabled={reading || ins.isPending}>
              {reading || ins.isPending ? <Spin /> : <Upload className="size-4" aria-hidden />}
              Enviar arquivo
            </Button>
          </>
        }
      />
      <WorkspaceStats
        items={[
          { label: "Materiais", value: mats.data?.length ?? 0 },
          { label: "Favoritos", value: mats.data?.filter((m) => m.favorite).length ?? 0 },
          { label: "Pastas", value: folders.length },
        ]}
      />
      <div
        className={`rounded-2xl border-2 border-dashed p-4 transition-colors ${dragging ? "border-primary bg-primary/10" : "border-border bg-muted/20"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length > 1) {
            toast.error("Envie um arquivo por vez.");
            return;
          }
          const file = e.dataTransfer.files[0];
          if (file && !reading && !ins.isPending) void onFile(file);
        }}
      >
        <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
          <Upload className="size-8 shrink-0 text-primary" aria-hidden />
          <div className="flex-1">
            <p className="font-medium">Arraste um arquivo para sua biblioteca</p>
            <p className="mt-1 text-xs text-muted-foreground">
              TXT e Markdown até 1 MB · PDF, DOCX, PPTX e imagens até 10 MB. Texto extraído até{" "}
              {MAX_CHARS.toLocaleString("pt-BR")} caracteres.
            </p>
          </div>
        </div>
      </div>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer">Opções de reconhecimento de texto</summary>
        <div className="mt-3">
          <label className="flex items-start gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={ocrEnabled}
              disabled={reading}
              onChange={(e) => setOcrEnabled(e.target.checked)}
            />
            Reconhecer PDFs digitalizados com OCR local (português e inglês, até 20 páginas sem
            texto). O primeiro uso baixa o mecanismo e os idiomas. Confira o texto reconhecido antes
            de estudar.
          </label>{" "}
        </div>
      </details>

      {readProgress && (
        <p role="status" className="text-sm">
          {readProgress}
        </p>
      )}
      <Dialog open={newNote} onOpenChange={setNewNote}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova anotação</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const name = String(f.get("name")).trim();
              const content = String(f.get("content")).trim();
              const err = validateContent(content);
              if (err || !name) {
                toast.error(err || "Informe um título.");
                return;
              }
              ins.mutate(
                { name, content, kind: "md", subject_id: String(f.get("subject")) || null },
                { onSuccess: () => setNewNote(false) },
              );
            }}
          >
            <Label htmlFor="note-name">Título</Label>
            <Input id="note-name" name="name" maxLength={150} required />
            <Label htmlFor="note-subject">Disciplina</Label>
            <NativeSelect id="note-subject" name="subject">
              <option value="">Sem disciplina</option>
              {subjects.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
            <Label htmlFor="note-content">Anotação</Label>
            <Textarea
              id="note-content"
              name="content"
              maxLength={MAX_CHARS}
              required
              className="min-h-64"
            />
            <Button type="submit" disabled={ins.isPending}>
              {ins.isPending && <Spin />}Salvar anotação
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      {mats.isLoading ? (
        <Loading />
      ) : mats.error ? (
        <ErrorState error={mats.error} retry={mats.refetch} />
      ) : mats.data!.length === 0 ? (
        <Empty
          title="Nenhum material"
          text="Envie anotações e resumos para ler aqui e usar com o assistente."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-3">
            <Input
              placeholder="Buscar em materiais…"
              aria-label="Buscar materiais"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <NativeSelect
              aria-label="Filtrar materiais por disciplina"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
            >
              <option value="">Todas as disciplinas</option>
              {subjects.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label="Filtrar por pasta"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
            >
              <option value="">Todas as pastas</option>
              {folders.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </NativeSelect>
            <Button
              className="w-full justify-start"
              variant={favoritesOnly ? "secondary" : "ghost"}
              aria-pressed={favoritesOnly}
              onClick={() => setFavoritesOnly(!favoritesOnly)}
            >
              <Star className="size-4" />
              Favoritos
            </Button>
            <p className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {favoritesOnly ? "Seus favoritos" : "Arquivos recentes"} · {filtered.length}
            </p>
            <ul className="space-y-2" aria-label="Lista de materiais">
              {filtered.map((m) => (
                <li key={m.id} className="flex items-center gap-1">
                  <button
                    aria-label={`${m.name} ${m.kind}`}
                    onClick={() => {
                      setSel(m);
                      setEditing(false);
                    }}
                    className={`glass-control flex min-w-0 flex-1 items-center gap-2 truncate rounded-xl border px-3 py-2 text-left text-sm ${sel?.id === m.id ? "border-primary bg-accent" : "bg-card"}`}
                  >
                    <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.name}</span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground">
                        {m.folder || "Sem pasta"} ·{" "}
                        {subjects.data?.find((s) => s.id === m.subject_id)?.name ||
                          "Sem disciplina"}
                      </span>
                    </span>
                    <span className="ml-auto text-xs uppercase text-muted-foreground">
                      {m.kind}
                    </span>
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`${m.favorite ? "Remover favorito" : "Favoritar"}: ${m.name}`}
                    aria-pressed={!!m.favorite}
                    disabled={upd.isPending}
                    onClick={() =>
                      upd.mutate(
                        { id: m.id, patch: { favorite: !m.favorite } },
                        {
                          onSuccess: () => {
                            if (sel?.id === m.id) setSel({ ...sel, favorite: !m.favorite });
                          },
                        },
                      )
                    }
                  >
                    <Star
                      className={`size-4 ${m.favorite ? "fill-primary text-primary" : "text-muted-foreground"}`}
                    />
                  </Button>
                  <ConfirmDelete
                    what={m.name}
                    onConfirm={() => {
                      del.mutate(m.id, {
                        onSuccess: () => {
                          if (sel?.id === m.id) setSel(null);
                        },
                      });
                    }}
                  />
                </li>
              ))}
            </ul>
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum material corresponde à busca.</p>
            )}
          </div>
          <Panel
            title={sel?.name ?? "Selecione um material"}
            action={
              sel &&
              (editing ? (
                <Button
                  size="sm"
                  onClick={() => {
                    const err = validateContent(draft);
                    if (err) {
                      toast.error(err);
                      return;
                    }
                    upd.mutate(
                      { id: sel.id, patch: { content: draft } },
                      {
                        onSuccess: () => {
                          setSel({ ...sel, content: draft });
                          setEditing(false);
                        },
                      },
                    );
                  }}
                  disabled={upd.isPending}
                >
                  <Save className="size-4" aria-hidden />
                  Salvar
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDraft(sel.content);
                    setEditing(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden />
                  Editar
                </Button>
              ))
            }
          >
            {!sel ? (
              <p className="text-sm text-muted-foreground">
                Escolha um material na lista para ler.
              </p>
            ) : editing ? (
              <>
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="min-h-96 font-mono text-sm"
                  aria-label="Conteúdo do material"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {draft.length.toLocaleString("pt-BR")} / {MAX_CHARS.toLocaleString("pt-BR")}
                </p>
              </>
            ) : (
              <div className="max-h-[32rem] overflow-auto whitespace-pre-wrap text-sm leading-relaxed">
                <StudyText key={sel.id} content={sel.content} />
              </div>
            )}
          </Panel>
        </div>
      )}
      {sel && !editing && (
        <>
          <div className="rounded-2xl border bg-card p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <FolderOpen className="size-4 text-primary" />
              Organizar material
            </div>
            <Label htmlFor="material-folder">Pasta</Label>
            <form
              className="mt-2 flex gap-2"
              key={`${sel.id}-${sel.folder}`}
              onSubmit={(e) => {
                e.preventDefault();
                const folder = String(new FormData(e.currentTarget).get("folder") ?? "").trim();
                upd.mutate(
                  { id: sel.id, patch: { folder } },
                  { onSuccess: () => setSel({ ...sel, folder }) },
                );
              }}
            >
              <Input
                id="material-folder"
                name="folder"
                maxLength={80}
                defaultValue={sel.folder}
                placeholder="Ex.: Aulas / Unidade 1"
                list="material-folders"
              />
              <datalist id="material-folders">
                {folders.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
              <Button variant="outline" disabled={upd.isPending}>
                Salvar pasta
              </Button>
            </form>
          </div>
          <Label htmlFor="material-subject">Disciplina do material</Label>
          <NativeSelect
            id="material-subject"
            value={sel.subject_id ?? ""}
            disabled={upd.isPending}
            onChange={(e) => {
              const subject_id = e.target.value || null;
              upd.mutate(
                { id: sel.id, patch: { subject_id } },
                { onSuccess: () => setSel({ ...sel, subject_id }) },
              );
            }}
          >
            <option value="">Sem disciplina</option>
            {subjects.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
          {originals.data
            ?.filter((f) => f.material_id === sel.id)
            .map((f) => (
              <Button
                key={f.id}
                variant="outline"
                onClick={async () => {
                  try {
                    const blob = await repo.downloadMaterialFile(f.id);
                    const url = URL.createObjectURL(blob);
                    Object.assign(document.createElement("a"), {
                      href: url,
                      download: f.original_name,
                    }).click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              >
                Baixar original: {f.original_name}
              </Button>
            ))}
          <Button
            variant="outline"
            onClick={() => {
              try {
                printMaterial(sel.name, sel.content);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          >
            Imprimir / salvar como PDF
          </Button>
          <Button
            variant="outline"
            disabled={schedule.isPending}
            onClick={() => schedule.mutate(sel)}
          >
            Agendar revisões em 1, 7 e 30 dias
          </Button>
          <StudyTools key={`${sel.id}-${sel.updated_at ?? sel.content}`} material={sel} />
        </>
      )}
    </div>
  );
}
