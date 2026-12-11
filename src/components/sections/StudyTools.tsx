import { extractFlashcardSource } from "@/lib/extract-flashcard-source";
import { generatedFlashcardCollection } from "@/lib/core/flashcards";
import { sourceWindows, type StudySource } from "@/lib/core/source-window";
import { academicDefaultMaterial } from "@/lib/core/academic-import";
import { estimatedReadingMinutes } from "@/lib/core/tutoring";
import { CopyText } from "@/components/app/MarkdownContent";
import { useEffect, useRef, useState } from "react";
import { useSave, useTable, useProfile } from "@/hooks/use-data";
import { useStudyAI } from "@/hooks/use-study-ai";
import { NativeSelect, Panel, Spin } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { today } from "@/lib/core/dates";
import {
  studyActions,
  parseStudyOutput,
  cardDraftSchema,
  type StudyAction,
  type StudyOutput,
} from "@/lib/core/study-tools";
import type { Material } from "@/lib/core/types";
import { GeneratedQuiz } from "./StudyQuiz";
import { StudyText } from "./StudyText";
import { printMaterial } from "@/lib/print-material";

export function StudyTools({
  material,
  initialAction = "summary",
  allowed,
  initialCount = 10,
  onCardsSaved,
  topicOnly = false,
}: {
  material?: Material;
  initialAction?: StudyAction;
  allowed?: StudyAction[];
  initialCount?: number;
  topicOnly?: boolean;
  onCardsSaved?: (ids: string[], key?: string) => void;
}) {
  const ai = useStudyAI();
  const profile = useProfile();
  const materials = useTable("materials");
  const subjects = useTable("subjects");
  const [action, setAction] = useState<StudyAction>(initialAction);
  const [materialId, setMaterialId] = useState("");
  const [text, setText] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [count, setCount] = useState(String(initialCount));
  const [difficulty, setDifficulty] = useState("standard");
  const [readingMinutes, setReadingMinutes] = useState("3");
  const [result, setResult] = useState<StudyOutput | null>(null);
  const [source, setSource] = useState<StudySource | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [fileStatus, setFileStatus] = useState("");
  const [cardCollection, setCardCollection] = useState("");
  const defaultCollection = useRef("");
  const sourceFileSave = useSave<{ id: string; name: string; content: string }>(
    async (repo, row) => {
      await repo.insert("materials", {
        ...row,
        kind: "txt",
        subject_id: subject,
        folder: "Fontes de flashcards",
      });
    },
    { invalidate: ["materials"] },
  );
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [generationError, setGenerationError] = useState("");
  const documentId = useRef(crypto.randomUUID());
  const savedCards = useRef(new Set<string>());
  const cardRows = useRef<{ id: string; front: string; back: string }[]>([]);
  const doc = useSave<{ name: string; kind: "md"; content: string }>(
    async (repo, row) => {
      if (!(await repo.get("materials", documentId.current)))
        await repo.insert("materials", {
          ...row,
          id: documentId.current,
          subject_id: (subject ?? selected?.subject_id) || null,
          folder: selected?.folder || "Conteúdos gerados",
        });
    },
    { invalidate: ["materials"], success: "Salvo em Materiais" },
  );
  const saveCards = useSave<void>(
    async (repo) => {
      for (const [position, row] of cardRows.current.entries()) {
        if (savedCards.current.has(row.id)) continue;
        try {
          // IDs estáveis permitem reconhecer uma gravação cujo retorno se perdeu na rede.
          const exists = await repo.get("flashcards", row.id);
          if (!exists)
            await repo.insert("flashcards", {
              ...row,
              ...cardDraftSchema.parse(row),
              subject_id: (subject ?? selected?.subject_id) || null,
              collection: cardCollection.trim(),
              position,
              due_date: today(),
              interval_days: 0,
              ease: 2.5,
              reps: 0,
            });
          savedCards.current.add(row.id);
        } catch (e) {
          throw new Error(
            `${savedCards.current.size}/${cardRows.current.length} cartões salvos. Tente salvar novamente para continuar. ${(e as Error).message}`,
          );
        }
      }
    },
    { invalidate: ["flashcards"], success: "Cartões disponíveis na revisão espaçada" },
  );
  const academicDefault =
    !topicOnly && !text.trim() && !materialId
      ? academicDefaultMaterial(materials.data ?? [], profile.data?.academic)
      : undefined;
  const selected = topicOnly
    ? undefined
    : (material ?? materials.data?.find((m) => m.id === materialId) ?? academicDefault);
  const [sourcePart, setSourcePart] = useState(0);
  useEffect(() => setSourcePart(0), [selected?.id]);
  const windows =
    selected && selected.content.length > 60000 ? sourceWindows(selected.content) : [];
  const selectedWindow = windows[sourcePart] ?? windows[0];
  const saving = doc.isPending || saveCards.isPending || readingFile;

  async function generate() {
    setGenerationError("");
    const currentSource = topicOnly
      ? { material: { name: "Tema de estudo", content: text.trim() } }
      : selected
        ? {
            material_id: selected.id,
            ...(selectedWindow
              ? { material_range: { start: selectedWindow.start, end: selectedWindow.end } }
              : {}),
          }
        : { material: { name: "Texto para estudo", content: text.trim() } };
    const sourceLabel = `${topicOnly ? text.trim() : (selected?.name ?? "Texto para estudo")}${selectedWindow ? ` — ${selectedWindow.label}` : ""}`;
    try {
      const payload = (await ai.request({
        action: "generate",
        tool: action,
        count: Number(count),
        reading_minutes: Number(readingMinutes),
        difficulty,
        ...(topicOnly ? { topic: text.trim() } : currentSource),
      })) as { output: unknown };
      const output = parseStudyOutput(JSON.stringify(payload.output), action);
      if (output.type === "flashcards") {
        const sourceTitle = topicOnly
          ? text.trim()
          : selected?.name || text.trim() || "Novo conjunto";
        setCardCollection(
          generatedFlashcardCollection(cardCollection, defaultCollection.current, sourceTitle),
        );
        defaultCollection.current = generatedFlashcardCollection("", "", sourceTitle);
      }
      setResult(output);
      setSource(currentSource);
      setSourceName(sourceLabel);
      documentId.current = crypto.randomUUID();
      setSaved(false);
      setSaveError("");
      savedCards.current.clear();
      cardRows.current =
        output.type === "flashcards"
          ? output.cards.map((c) => ({ ...c, id: crypto.randomUUID() }))
          : [];
      // Persistir assim que a geração termina permite retomar em outro dispositivo.
      try {
        if (output.type === "text") {
          await doc.mutateAsync({
            name: output.title,
            kind: "md",
            content: `Fonte: ${sourceLabel}\n\n${output.content}`,
          });
          setSaved(true);
        }
      } catch (error) {
        setSaveError(
          `Conteúdo gerado, mas o salvamento falhou. Use o botão para tentar novamente. ${(error as Error).message}`,
        );
      }
    } catch (error) {
      setGenerationError(
        (error as Error).message || "Não foi possível gerar os cartões. Tente novamente.",
      );
    }
  }
  async function save() {
    setSaveError("");
    try {
      if (result?.type === "text")
        await doc.mutateAsync({
          name: result.title,
          kind: "md",
          content: `Fonte: ${sourceName}\n\n${result.content}`,
        });
      else if (result?.type === "flashcards") await saveCards.mutateAsync();
      setSaved(true);
      if (result?.type === "flashcards")
        onCardsSaved?.(
          cardRows.current.map((row) => row.id),
          JSON.stringify([(subject ?? selected?.subject_id) || null, cardCollection.trim()]),
        );
    } catch (e) {
      setSaveError((e as Error).message);
    }
  }
  return (
    <Panel
      title={
        allowed?.length === 1 && initialAction === "flashcards"
          ? "Criar cartões com IA"
          : "Estudar com IA"
      }
    >
      <div className="space-y-4">
        {ai.status !== "ready" && (
          <p role="status" className="text-sm text-muted-foreground">
            {ai.status === "checking"
              ? "Verificando disponibilidade da IA…"
              : ai.demo
                ? "A geração com IA exige uma conta real; está desativada na demonstração."
                : "IA não configurada ou indisponível. Configure as variáveis do servidor e o acesso ao provedor de IA. Nenhum conteúdo será simulado."}
          </p>
        )}
        {!topicOnly && !material && action === "flashcards" && (
          <div className="fc-source-upload space-y-2">
            <Label htmlFor="flashcard-source-file">Envie seu material</Label>
            <input
              id="flashcard-source-file"
              type="file"
              className="block w-full min-w-0 max-w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:font-medium file:text-primary-foreground"
              accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
              disabled={ai.busy || saving}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setReadingFile(true);
                setFileStatus("Extraindo texto no dispositivo…");
                try {
                  const content = await extractFlashcardSource(file, setFileStatus);
                  const id = crypto.randomUUID();
                  await sourceFileSave.mutateAsync({ id, name: file.name.slice(0, 150), content });
                  setMaterialId(id);
                  setText("");
                  setFileStatus("Fonte salva em Materiais. Confira e gere os cartões.");
                } catch (error) {
                  setFileStatus((error as Error).message);
                } finally {
                  setReadingFile(false);
                }
              }}
            />
            <p role="status" className="text-xs text-muted-foreground">
              {fileStatus ||
                "PDF, Word, texto ou imagem. A IA cria as perguntas e respostas a partir do seu material."}
            </p>
          </div>
        )}
        {topicOnly && (
          <div className="space-y-2">
            <Label htmlFor="study-topic">O que você quer aprender?</Label>
            <Textarea
              id="study-topic"
              placeholder="Ex.: fotossíntese, equações do segundo grau, Revolução Francesa…"
              value={text}
              maxLength={1000}
              onChange={(e) => setText(e.target.value)}
              disabled={ai.busy || saving}
            />
            <p className="text-xs text-muted-foreground">
              {action === "podcast"
                ? "Diga o tema e a IA cria o roteiro. Depois, use Ouvir texto para escutar no navegador."
                : "Diga o tema e a IA cria as perguntas e respostas. Nenhum arquivo é necessário."}
            </p>
          </div>
        )}
        {!topicOnly && !material && (
          <div className="space-y-1.5">
            <Label htmlFor={`study-source-${initialAction}`}>Material de origem</Label>
            <NativeSelect
              id={`study-source-${initialAction}`}
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
              disabled={ai.busy || saving}
            >
              <option value="">
                {academicDefault
                  ? `PPC da fase atual: ${academicDefault.name}`
                  : "Usar texto abaixo"}
              </option>
              {materials.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </NativeSelect>
            {materials.error && (
              <p role="alert" className="text-sm text-destructive">
                Não foi possível carregar materiais.{" "}
                <button onClick={() => materials.refetch()} className="underline">
                  Tentar novamente
                </button>
              </p>
            )}
            {!materialId && (
              <Textarea
                aria-label="Texto de origem"
                placeholder="Cole suas anotações ou o conteúdo que deseja estudar…"
                value={text}
                maxLength={15000}
                onChange={(e) => setText(e.target.value)}
                disabled={ai.busy || saving}
              />
            )}
          </div>
        )}
        {selectedWindow && (
          <div className="rounded-xl border bg-muted/20 p-4">
            <Label htmlFor="study-source-window">Trecho da fonte</Label>
            <NativeSelect
              id="study-source-window"
              value={String(sourcePart)}
              onChange={(e) => setSourcePart(Number(e.target.value))}
              disabled={ai.busy || saving}
            >
              {windows.map((window, index) => (
                <option key={window.start} value={index}>
                  {window.label}
                </option>
              ))}
            </NativeSelect>
            <p className="mt-2 text-xs text-muted-foreground">
              A geração usa apenas o trecho selecionado.
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          {allowed?.length !== 1 && (
            <div className="space-y-1.5">
              <Label htmlFor={`study-action-${initialAction}`}>Gerar</Label>
              <NativeSelect
                id={`study-action-${initialAction}`}
                value={action}
                onChange={(e) => setAction(e.target.value as StudyAction)}
                disabled={ai.busy || saving}
              >
                {(Object.entries(studyActions) as [StudyAction, string][])
                  .filter(([key]) => key !== "slides" && (!allowed || allowed.includes(key)))
                  .map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
              </NativeSelect>
            </div>
          )}
          {["flashcards", "quiz", "exam", "enem"].includes(action) && (
            <div className="space-y-1.5">
              <Label htmlFor={`study-count-${initialAction}`}>Quantidade</Label>
              <NativeSelect
                id={`study-count-${initialAction}`}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                disabled={ai.busy || saving}
              >
                {[3, 5, 10, 20].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </NativeSelect>
            </div>
          )}
          {action === "flashcards" && (
            <div className="space-y-1.5">
              <Label htmlFor="ai-card-collection">Coleção dos cartões</Label>
              <input
                id="ai-card-collection"
                className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={cardCollection}
                maxLength={80}
                disabled={ai.busy || saving || saved || savedCards.current.size > 0}
                onChange={(e) => setCardCollection(e.target.value)}
              />
            </div>
          )}
          {action === "flashcards" && (
            <div className="space-y-1.5">
              <Label htmlFor={`generated-subject-${initialAction}`}>Disciplina dos cartões</Label>
              <NativeSelect
                id={`generated-subject-${initialAction}`}
                value={subject ?? selected?.subject_id ?? ""}
                onChange={(e) => setSubject(e.target.value)}
                disabled={ai.busy || saving || savedCards.current.size > 0}
              >
                <option value="">Sem disciplina</option>
                {subjects.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {["summary", "simplified", "keypoints", "guide"].includes(action) && (
            <div className="space-y-1.5">
              <Label htmlFor={`reading-time-${initialAction}`}>Tempo de leitura desejado</Label>
              <NativeSelect
                id={`reading-time-${initialAction}`}
                value={readingMinutes}
                onChange={(e) => setReadingMinutes(e.target.value)}
                disabled={ai.busy || saving}
              >
                {[1, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} min (estimativa)
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {(["quiz", "exam", "flashcards", "enem"] as string[]).includes(action) && (
            <div className="space-y-1.5">
              <Label htmlFor={`difficulty-${initialAction}`}>Dificuldade</Label>
              <NativeSelect
                id={`difficulty-${initialAction}`}
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                disabled={ai.busy || saving}
              >
                <option value="simple">Iniciante</option>
                <option value="standard">Intermediária</option>
                <option value="advanced">Avançada</option>
              </NativeSelect>
            </div>
          )}
          <Button
            onClick={generate}
            disabled={
              ai.status !== "ready" ||
              ai.busy ||
              saving ||
              (!selected && (topicOnly ? text.trim().length < 2 : !text.trim()))
            }
          >
            {ai.busy && <Spin />}Gerar com IA
          </Button>
          {ai.busy && (
            <Button variant="outline" onClick={ai.cancel}>
              Cancelar
            </Button>
          )}
        </div>
        {action === "essay" && (
          <p className="text-sm text-muted-foreground">
            Inclua o tema e a redação. A avaliação não é uma correção oficial do ENEM.
          </p>
        )}
        {action === "podcast" && (
          <p className="text-sm text-muted-foreground">
            Salva o roteiro na biblioteca. A leitura em voz alta não gera arquivo de áudio.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {topicOnly
            ? "Confira o conteúdo gerado antes de começar a estudar."
            : "Materiais: até 60 mil caracteres. Texto colado: até 15 mil, salvo automaticamente. Revise os cartões antes de salvar."}
        </p>
        {(generationError || ai.error) && (
          <p role="alert" className="text-sm text-destructive">
            {generationError || ai.error}
          </p>
        )}
        {result && (
          <div className="space-y-4 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {topicOnly ? "Tema" : "Fonte"}: {sourceName}. Conteúdo gerado por IA, sujeito a erros.
            </p>
            {result.type === "text" && (
              <>
                <h3 className="font-semibold">{result.title}</h3>
                <p className="text-xs text-muted-foreground">
                  Leitura estimada: {estimatedReadingMinutes(result.content)} min. O ritmo varia por
                  pessoa e pelo conteúdo.
                </p>
                <div className="max-h-96 overflow-auto">
                  <StudyText content={result.content} />
                </div>
                <CopyText text={result.content} />
                <Button
                  variant="outline"
                  onClick={() => {
                    try {
                      printMaterial(result.title, `Fonte: ${sourceName}\n\n${result.content}`);
                    } catch (e) {
                      setSaveError((e as Error).message);
                    }
                  }}
                >
                  Imprimir / salvar como PDF
                </Button>
              </>
            )}
            {result.type === "flashcards" && (
              <>
                <p className="text-sm text-muted-foreground">
                  Revise e edite os cartões antes de salvar.
                </p>
                <ul className="max-h-96 divide-y overflow-auto">
                  {result.cards.map((c, i) => (
                    <li key={cardRows.current[i]?.id ?? i} className="space-y-2 py-3 text-sm">
                      <Label htmlFor={`draft-front-${documentId.current}-${i}`}>
                        Pergunta do cartão {i + 1}
                      </Label>
                      <Textarea
                        id={`draft-front-${documentId.current}-${i}`}
                        value={c.front}
                        maxLength={1000}
                        disabled={saving || saved || savedCards.current.size > 0}
                        onChange={(e) => {
                          const front = e.target.value;
                          cardRows.current[i]!.front = front;
                          setResult({
                            ...result,
                            cards: result.cards.map((row, index) =>
                              index === i ? { ...row, front } : row,
                            ),
                          });
                        }}
                      />
                      <Label htmlFor={`draft-back-${documentId.current}-${i}`}>
                        Resposta do cartão {i + 1}
                      </Label>
                      <Textarea
                        id={`draft-back-${documentId.current}-${i}`}
                        value={c.back}
                        maxLength={3000}
                        disabled={saving || saved || savedCards.current.size > 0}
                        onChange={(e) => {
                          const back = e.target.value;
                          cardRows.current[i]!.back = back;
                          setResult({
                            ...result,
                            cards: result.cards.map((row, index) =>
                              index === i ? { ...row, back } : row,
                            ),
                          });
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.type === "quiz" && source && (
              <GeneratedQuiz key={documentId.current} quiz={result} source={source} />
            )}
            {result.type !== "quiz" && (
              <Button
                onClick={save}
                disabled={
                  saved ||
                  saving ||
                  ai.busy ||
                  (result.type === "flashcards" &&
                    result.cards.some((c) => !cardDraftSchema.safeParse(c).success))
                }
              >
                {saving && <Spin />}
                {saved
                  ? "Salvo"
                  : result.type === "flashcards"
                    ? onCardsSaved
                      ? "Salvar e começar a estudar"
                      : "Salvar cartões para revisão"
                    : "Salvar em Materiais"}
              </Button>
            )}
            {saveError && (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
