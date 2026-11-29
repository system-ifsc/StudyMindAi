import { uploadLesson } from "@/lib/media-upload";
import { useEffect, useRef, useState } from "react";
import { Check, FileText, Film, Upload, ArrowRight } from "lucide-react";
import { useSave, useTable, useRepo } from "@/hooks/use-data";
import { PageHeader, Panel, NativeSelect, Spin } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  parseTranscript,
  transcriptText,
  MAX_LESSON_BYTES,
  MAX_TRANSCRIPT_CHARS,
} from "@/lib/core/video";
import type { Material } from "@/lib/core/types";
import { StudyTools } from "./StudyTools";
import { StudyText } from "./StudyText";
import { printMaterial } from "@/lib/print-material";

export function Videos() {
  const repo = useRepo();
  const subjects = useTable("subjects");
  const materials = useTable("materials");
  const insert = useSave<Material>(
    async (repository, row) => {
      if (await repository.get("materials", row.id))
        await repository.update("materials", row.id, row);
      else await repository.insert("materials", row);
    },
    { invalidate: ["materials"], success: "Aula pronta para estudar" },
  );
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<Material | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [transcription, setTranscription] = useState<"checking" | "ready" | "off" | "error">(
    "checking",
  );
  const [check, setCheck] = useState(0);
  const [provider, setProvider] = useState("");
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (repo.mode === "demo") {
      setTranscription("off");
      return;
    }
    const controller = new AbortController();
    setTranscription("checking");
    void fetch("/api/assistant", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Status indisponível");
        const status = (await response.json()) as {
          mediaUploads?: boolean;
          transcriptionProvider?: string;
        };
        if (!controller.signal.aborted) {
          setTranscription(status.mediaUploads ? "ready" : "off");
          setProvider(status.transcriptionProvider || "local");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setTranscription("error");
      });
    return () => controller.abort();
  }, [repo.mode, check]);
  const active = materials.data?.find((m) => m.id === selectedId) ?? result;
  const saved = materials.data?.filter((m) => m.folder === "Vídeos e aulas") ?? [];

  async function read(file: File) {
    setError("");
    setStage("");
    setResult(null);
    setSelectedId("");
    if (file.size > MAX_LESSON_BYTES) {
      setError("Limite de 256 MB por aula (até 3 horas de áudio).");
      return;
    }
    if (/\.(txt|vtt|srt|md)$/i.test(file.name)) {
      try {
        if (file.size > MAX_TRANSCRIPT_CHARS * 4)
          throw new Error("A legenda ultrapassa o limite de 200 mil caracteres.");
        const raw = await file.text();
        parseTranscript(raw);
        setText(raw);
        const title = name.trim() || file.name.replace(/\.[^.]+$/, "");
        setName(title);
        await save(raw, title);
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    if (repo.mode === "demo") {
      setError(
        "O envio de vídeo e áudio exige uma conta real. Entre na sua conta para processar a aula automaticamente.",
      );
      return;
    }
    setBusy(true);
    setStage("Preparando sua aula para processamento automático…");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const { transcript, materialId } = await uploadLesson(file, controller.signal, setStage);
      const title = name.trim() || file.name.replace(/\.[^.]+$/, "");
      setText(transcript);
      setName(title);
      await save(transcript, title, materialId);
    } catch (e) {
      setError(
        (e as Error).name === "AbortError"
          ? "Processamento cancelado. Nenhum resultado foi inventado."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  async function save(raw = text, title = name, materialId?: string) {
    setError("");
    setStage("Conferindo a transcrição…");
    try {
      const content = transcriptText(parseTranscript(raw));
      const fullContent = content;
      const existing = materials.data?.find(
        (m) =>
          m.folder === "Vídeos e aulas" &&
          m.content === fullContent &&
          m.subject_id === (subject || null),
      );
      if (existing && !materialId) {
        setResult(existing);
        setSelectedId(existing.id);
        setStage("Transcrição já salva. Reutilizando o material existente.");
        return;
      }
      const row: Material = {
        id: materialId || crypto.randomUUID(),
        name: title.trim() || "Transcrição de aula",
        kind: "md",
        content: fullContent,
        folder: "Vídeos e aulas",
        source_type: "transcript",
        source_url: null,
        subject_id: subject || null,
      };
      await insert.mutateAsync(row);
      setResult(row);
      setSelectedId(row.id);
      setStage("Pronto para estudar. Escolha o formato do resumo abaixo.");
    } catch (e) {
      setError((e as Error).message);
      setStage("");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Resumidor de vídeos" />
      {transcription !== "ready" && (
        <Panel title="Transcrição da aula">
          <p role="status" className="text-sm text-muted-foreground">
            {transcription === "checking"
              ? "Verificando a transcrição automática…"
              : repo.mode === "demo"
                ? "Envie seu vídeo ou áudio em uma conta real para processar a aula automaticamente."
                : transcription === "error"
                  ? "Não foi possível verificar o processamento automático. Tente verificar novamente."
                  : "O processamento automático ainda não está configurado neste servidor. É necessário habilitá-lo na hospedagem para receber vídeos e áudios."}
          </p>
          {repo.mode !== "demo" && transcription !== "checking" && (
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => setCheck((value) => value + 1)}
            >
              Verificar novamente
            </Button>
          )}
        </Panel>
      )}
      <ol
        className="grid grid-cols-3 gap-2 rounded-2xl border bg-card p-4 text-sm"
        aria-label="Etapas"
      >
        {["Enviar arquivo", "Processar automaticamente", "Resumir e estudar"].map((label, i) => (
          <li
            key={label}
            className={`flex items-center gap-2 ${i === 2 && active ? "text-primary" : "text-muted-foreground"}`}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              {i === 2 && active ? <Check className="size-4" /> : i + 1}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title="Adicione sua aula">
          <div className="space-y-4">
            <div>
              <Label htmlFor="video-title">Título da aula</Label>
              <Input
                id="video-title"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={150}
                placeholder="Ex.: Introdução a banco de dados"
              />
            </div>
            <div>
              <Label htmlFor="video-subject">Disciplina</Label>
              <NativeSelect
                id="video-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                <option value="">Sem disciplina</option>
                {subjects.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div
              className="rounded-xl border-2 border-dashed bg-muted/20 p-6 text-center"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!busy && e.dataTransfer.files[0]) void read(e.dataTransfer.files[0]);
              }}
            >
              <Upload className="mx-auto mb-3 size-6 text-primary" aria-hidden />
              <Button variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
                Adicionar vídeo ou áudio
              </Button>
              <input
                ref={fileInput}
                className="sr-only"
                type="file"
                aria-label="Arquivo da aula"
                accept=".mp3,.mp4,.m4a,.wav,.webm,.ogg,.flac,.aac,.mov,.mkv,.avi,.mpeg,.mpg,.srt,.vtt,.txt,.md"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void read(file);
                  e.target.value = "";
                }}
              />
              <p className="mt-3 text-xs text-muted-foreground">
                Vídeo ou áudio: até 256 MB e 3 horas. A fala é extraída automaticamente; você não
                precisa transcrever.
              </p>
              {provider === "gemini" && (
                <p className="mt-2 text-xs text-muted-foreground">
                  O arquivo será enviado ao Gemini, o provedor de IA configurado, para extrair a
                  fala da aula.
                </p>
              )}
            </div>
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm">
                Opções avançadas: conferir texto ou importar legendas
              </summary>
              <div className="mt-3">
                <Label htmlFor="video-transcript">Transcrição ou legendas</Label>
                <Textarea
                  id="video-transcript"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={8}
                  maxLength={MAX_TRANSCRIPT_CHARS}
                  placeholder="Cole o texto ou as legendas SRT/VTT da aula…"
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  {text.length.toLocaleString("pt-BR")} / 200.000 caracteres. Revise as legendas.
                </p>
              </div>
              <Button
                className="mt-3"
                disabled={!text.trim() || insert.isPending || busy}
                onClick={() => void save()}
              >
                {insert.isPending ? <Spin /> : <ArrowRight className="size-4" />}Salvar texto
                revisado
              </Button>
            </details>
            {busy ? (
              <Button variant="outline" onClick={() => abort.current?.abort()}>
                <Spin /> Interromper transcrição
              </Button>
            ) : null}
            {stage && (
              <p role="status" className="text-sm text-muted-foreground">
                {stage}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Sua biblioteca de aulas">
            <Film className="mb-3 size-5 text-primary" aria-hidden />

            {saved.length ? (
              <ul className="space-y-2">
                {saved.map((m) => (
                  <li key={m.id}>
                    <Button
                      className="h-auto w-full justify-start whitespace-normal text-left"
                      variant={active?.id === m.id ? "secondary" : "ghost"}
                      onClick={() => {
                        setSelectedId(m.id);
                        setError("");
                      }}
                    >
                      <FileText className="size-4 shrink-0" />
                      {m.name}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">As aulas salvas aparecerão aqui.</p>
            )}
          </Panel>
          <p className="px-2 text-xs leading-relaxed text-muted-foreground">
            A aula processada é salva na sua biblioteca automaticamente. A transcrição é feita por
            IA e pode conter erros; o texto fica disponível para conferência.
          </p>
        </div>
      </div>
      {active && (
        <>
          <details className="rounded-2xl border bg-card p-5">
            <summary className="cursor-pointer font-medium">Transcrição · {active.name}</summary>
            <div className="mt-4 max-h-80 overflow-auto">
              <StudyText content={active.content} />
            </div>
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => {
                try {
                  printMaterial(active.name, active.content);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Imprimir / salvar transcrição como PDF
            </Button>
          </details>
          <StudyTools
            key={active.id}
            material={active}
            allowed={[
              "simplified",
              "summary",
              "keypoints",
              "guide",
              "flashcards",
              "quiz",
              "mindmap",
              "exam",
            ]}
          />
        </>
      )}
    </div>
  );
}
