import { claimAudio, observeAudio } from "@/lib/audio-focus";
import { useEffect, useRef, useState } from "react";
import { useRepo } from "@/hooks/use-data";
import type { Tables } from "@/lib/core/types";
import { Button } from "@/components/ui/button";

/** O nome original fica no metadado e no download, sem dominar o layout. */
export function MaterialFile({ file, title }: { file: Tables["material_files"]; title: string }) {
  const audioOwner = useRef({});
  const audioElement = useRef<HTMLAudioElement>(null);
  useEffect(() => observeAudio(audioOwner.current, () => audioElement.current?.pause()), []);
  const repo = useRepo();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const cached = useRef("");
  useEffect(
    () => () => {
      if (cached.current) URL.revokeObjectURL(cached.current);
    },
    [],
  );
  const image = /^image\/(png|jpeg|webp)$/.test(file.mime_type);
  const audio = /^audio\//.test(file.mime_type);
  const pdf = file.mime_type === "application/pdf";
  async function load(download: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!cached.current) {
        const blob = await repo.downloadMaterialFile(file.id);
        if (!blob.size) throw new Error("O arquivo está vazio ou indisponível.");
        cached.current = URL.createObjectURL(new Blob([blob], { type: file.mime_type }));
      }
      if (download) {
        const link = document.createElement("a");
        link.href = cached.current;
        link.download = file.original_name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else setUrl(cached.current);
    } catch {
      setError("Não foi possível abrir o arquivo. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="min-w-0 space-y-3 rounded-xl border p-3">
      <p className="[overflow-wrap:anywhere] text-sm font-medium">
        {audio ? "Podcast" : image ? "Imagem" : pdf ? "Documento PDF" : "Arquivo original"} —{" "}
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        {(image || audio || pdf) && (
          <Button variant="outline" disabled={busy} onClick={() => void load(false)}>
            {busy ? "Carregando…" : audio ? "Reproduzir áudio" : "Pré-visualizar"}
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => void load(true)}>
          {busy ? "Carregando…" : "Baixar arquivo"}
        </Button>
      </div>
      {url && image && <img src={url} alt={title} className="max-h-96 max-w-full object-contain" />}
      {url && audio && (
        <audio
          ref={audioElement}
          onPlay={() => {
            claimAudio(audioOwner.current);
            if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
          }}
          controls
          src={url}
          className="w-full min-w-0"
        />
      )}
      {url && pdf && (
        <iframe
          title={`Documento — ${title}`}
          src={url}
          className="h-96 w-full border-0"
          sandbox=""
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
