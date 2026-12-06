import { useRef, useState } from "react";
import { useSave } from "@/hooks/use-data";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/app/ui";
import { Textarea } from "@/components/ui/textarea";
import { exportCards, importCards, type PortableCard } from "@/lib/core/flashcards";
import { today } from "@/lib/core/dates";
import type { Flashcard } from "@/lib/core/types";
export function FlashcardTransfer({
  cards,
  subject,
  collection = "",
}: {
  cards: Flashcard[];
  subject: string | null;
  collection?: string;
}) {
  const [importCollection, setImportCollection] = useState(collection || "Importação de cartões");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<(PortableCard & { id: string })[]>([]);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [saved, setSaved] = useState(false);
  const [format, setFormat] = useState<"json" | "csv" | "txt">("txt");
  const imported = useRef(new Set<string>());
  const save = useSave<void>(
    async (repo) => {
      for (const row of preview) {
        if (imported.current.has(row.id)) continue;
        if (!(await repo.get("flashcards", row.id)))
          await repo.insert("flashcards", {
            ...row,
            subject_id: subject,
            due_date: today(),
            interval_days: 0,
            ease: 2.5,
            reps: 0,
          });
        imported.current.add(row.id);
      }
    },
    { invalidate: ["flashcards"], success: "Importação concluída" },
  );
  function parse(raw: string, format: "json" | "csv" | "txt") {
    try {
      setPreview(
        importCards(raw, format).map((c) => ({
          ...c,
          collection: c.collection?.trim() || importCollection.trim() || "Importação de cartões",
          id: crypto.randomUUID(),
        })),
      );
      imported.current.clear();
      setError("");
      setSaved(false);
    } catch (e) {
      setPreview([]);
      setError((e as Error).message);
    }
  }
  function download(format: "json" | "csv") {
    setDownloadError("");
    try {
      const url = URL.createObjectURL(
        new Blob([exportCards(cards, format)], {
          type: format === "json" ? "application/json" : "text/csv;charset=utf-8",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `flashcards.${format}`;
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch {
      setDownloadError(
        "Não foi possível exportar os cartões. Verifique se o navegador permite downloads e tente novamente.",
      );
    }
  }
  return (
    <div className="space-y-5">
      <Panel title="Importar cartões">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Escolha um arquivo ou cole seus cartões. Você confere uma prévia antes de salvar.
          </p>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">Quais formatos posso usar?</summary>
            <p className="mt-2 leading-relaxed">
              CSV: pergunta, resposta, coleção e pasta (as duas últimas são opcionais). TXT:
              pergunta e resposta separadas por tabulação. JSON: exportação do StudyMind. Limite de
              500 cartões ou 1 MB. Para PDF, DOCX e imagens, use Criar com IA nos conjuntos.
            </p>
          </details>
          <div className="space-y-3 rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-4">
            <label htmlFor="cards-file" className="block text-sm font-medium">
              Arquivo CSV, TXT ou JSON
            </label>
            <input
              id="cards-file"
              type="file"
              className="block w-full min-w-0 max-w-full text-sm"
              accept=".csv,.txt,.json"
              disabled={save.isPending}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 1000000) {
                  setPreview([]);
                  setSaved(false);
                  setError("Limite: 1 MB.");
                  return;
                }
                try {
                  parse(
                    await file.text(),
                    file.name.toLowerCase().endsWith(".json")
                      ? "json"
                      : file.name.toLowerCase().endsWith(".txt")
                        ? "txt"
                        : "csv",
                  );
                } catch (err) {
                  setPreview([]);
                  setSaved(false);
                  setError((err as Error).message);
                }
              }}
            />
          </div>
          <label className="block text-sm font-medium">
            Conjunto para cartões sem coleção
            <input
              className="mt-1 block w-full rounded-md border bg-background p-2"
              maxLength={80}
              value={importCollection}
              disabled={save.isPending}
              onChange={(e) => {
                setImportCollection(e.target.value);
                setPreview([]);
                setSaved(false);
              }}
            />
          </label>
          <label className="block text-sm font-medium" htmlFor="cards-paste">
            Ou cole seus cartões
          </label>
          <Textarea
            id="cards-paste"
            aria-label="Cartões para importar"
            placeholder={"Pergunta\tResposta"}
            value={text}
            maxLength={1000000}
            disabled={save.isPending}
            onChange={(e) => {
              setText(e.target.value);
              setPreview([]);
              setSaved(false);
              setError("");
            }}
          />
          <div className="flex flex-wrap gap-2">
            <label htmlFor="cards-paste-format">Formato do texto</label>
            <select
              id="cards-paste-format"
              value={format}
              disabled={save.isPending}
              onChange={(e) => {
                setFormat(e.target.value as "json" | "csv" | "txt");
                setPreview([]);
                setSaved(false);
                setError("");
              }}
            >
              <option value="txt">TXT / tabulação</option>
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </select>
            <Button
              variant="outline"
              disabled={!text.trim() || save.isPending}
              onClick={() => parse(text, format)}
            >
              Prévia do texto
            </Button>
          </div>
          {preview.length > 0 && (
            <>
              <p>{preview.length} cartões na prévia. Nenhum dado existente será substituído.</p>
              <ul className="max-h-64 space-y-2 overflow-auto">
                {preview.map((c) => (
                  <li key={c.id} className="rounded border p-3 text-sm">
                    <strong>{c.front}</strong>
                    <p>{c.back}</p>
                  </li>
                ))}
              </ul>
              <Button
                disabled={save.isPending || saved}
                onClick={async () => {
                  try {
                    setError("");
                    await save.mutateAsync();
                    setSaved(true);
                  } catch (e) {
                    setError(
                      `${imported.current.size}/${preview.length} salvos. Tente novamente para continuar. ${(e as Error).message}`,
                    );
                  }
                }}
              >
                {saved ? "Importado" : "Confirmar importação"}
              </Button>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </Panel>
      <Panel title="Exportar cartões">
        {downloadError && (
          <p role="alert" className="text-sm text-destructive">
            {downloadError}
          </p>
        )}
        <p className="mb-4 text-sm text-muted-foreground">
          Baixe os {cards.length} cartões da seleção. JSON preserva os campos de mídia; CSV pode ser
          aberto em planilhas.
        </p>
        <div className="flex flex-wrap gap-2">
          {" "}
          <Button variant="outline" disabled={!cards.length} onClick={() => download("json")}>
            Exportar JSON
          </Button>
          <Button variant="outline" disabled={!cards.length} onClick={() => download("csv")}>
            Exportar CSV
          </Button>
        </div>
      </Panel>
    </div>
  );
}
