import { claimAudio, observeAudio } from "@/lib/audio-focus";
import { usePodcastAudio } from "@/hooks/use-podcast-audio";
import { useStudyAI } from "@/hooks/use-study-ai";
import { useEffect, useRef, useState } from "react";
import { MarkdownContent } from "@/components/app/MarkdownContent";
import { Button } from "@/components/ui/button";

/** Markdown continua sendo o formato persistido; ramos também funcionam sem JavaScript. */
export function StudyText({ content, materialId }: { content: string; materialId?: string }) {
  const audioOwner = useRef({});
  const ai = useStudyAI();
  const narration = usePodcastAudio(materialId ? { id: materialId, content } : null, 1, "material");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(
    () =>
      observeAudio(audioOwner.current, () => {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        setReading(false);
      }),
    [],
  );
  useEffect(() => {
    function voices() {
      setCanSpeak(
        "speechSynthesis" in window &&
          "SpeechSynthesisUtterance" in window &&
          window.speechSynthesis.getVoices().length > 0,
      );
    }
    voices();
    if ("speechSynthesis" in window)
      window.speechSynthesis.addEventListener?.("voiceschanged", voices);
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.removeEventListener?.("voiceschanged", voices);
      }
    };
  }, []);
  useEffect(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setReading(false);
  }, [content]);
  const sections = content.split(/^##\s+(.+)$/m);
  return (
    <div className="space-y-3 whitespace-normal">
      {sections.length > 1 ? (
        <>
          <MarkdownContent content={sections[0] ?? ""} />
          {Array.from({ length: (sections.length - 1) / 2 }, (_, i) => (
            <details key={`${content.slice(0, 40)}-${i}`} open className="rounded-xl border p-3">
              <summary className="cursor-pointer font-medium">{sections[i * 2 + 1]}</summary>
              <MarkdownContent content={sections[i * 2 + 2] ?? ""} />
            </details>
          ))}
        </>
      ) : (
        <MarkdownContent content={content} />
      )}
      {canSpeak ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            narration.stop();
            window.speechSynthesis.cancel();
            if (reading) {
              setReading(false);
              return;
            }
            setError("");
            claimAudio(audioOwner.current);
            const speech = new SpeechSynthesisUtterance(content);
            speech.lang = "pt-BR";
            speech.onend = () => setReading(false);
            speech.onerror = () => {
              setReading(false);
              setError(
                "Não foi possível reproduzir. Verifique as vozes instaladas no dispositivo.",
              );
            };
            setReading(true);
            window.speechSynthesis.speak(speech);
          }}
        >
          {reading ? "Parar leitura" : "Ouvir texto"}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">
          Leitura em voz alta indisponível neste navegador.
        </p>
      )}
      {materialId && ai.podcastAudio && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            A narração por IA utiliza créditos conforme seu plano. Áudios já gerados são
            reutilizados.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={narration.preparing}
              onClick={() => {
                if ("speechSynthesis" in window) window.speechSynthesis.cancel();
                setReading(false);
                void narration.toggle().catch(() => setError("Não foi possível iniciar o áudio."));
              }}
            >
              {narration.preparing
                ? "Preparando áudio…"
                : narration.playing
                  ? narration.paused
                    ? "Continuar áudio IA"
                    : "Pausar áudio IA"
                  : "Ouvir com IA"}
            </Button>
            {narration.playing && (
              <Button variant="outline" size="sm" onClick={narration.stop}>
                Parar áudio IA
              </Button>
            )}
          </div>
        </div>
      )}
      {narration.error && (
        <p role="alert" className="text-sm text-destructive">
          {narration.error}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
