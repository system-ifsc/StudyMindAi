import { useEffect, useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

export function ChatCamera({
  open,
  onOpenChange,
  onCapture,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCapture: (file: File) => Promise<void>;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [capturing, setCapturing] = useState(false);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setReady(false);
    setError("");
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "A câmera precisa de uma conexão HTTPS ou localhost para funcionar neste navegador.",
          );
        }
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = media;
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play();
        }
      } catch (cause) {
        if (cancelled) return;
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        const name =
          cause && typeof cause === "object" && "name" in cause ? String(cause.name) : "";
        setError(
          name === "NotAllowedError"
            ? "Permita o acesso à câmera nas configurações do navegador e tente novamente."
            : name === "NotFoundError"
              ? "Nenhuma câmera foi encontrada neste aparelho."
              : name === "NotReadableError"
                ? "A câmera está ocupada. Feche outros aplicativos que a utilizam e tente novamente."
                : cause instanceof Error
                  ? cause.message
                  : "Não foi possível abrir a câmera.",
        );
      }
    }
    void start();
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, [open]);

  async function capture() {
    const preview = video.current;
    if (!preview?.videoWidth || !preview.videoHeight || capturing) return;
    setCapturing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = preview.videoWidth;
      canvas.height = preview.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível capturar a foto.");
      context.drawImage(preview, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result ? resolve(result) : reject(new Error("Não foi possível capturar a foto.")),
          "image/jpeg",
          0.9,
        );
      });
      stream.current?.getTracks().forEach((track) => track.stop());
      onOpenChange(false);
      await onCapture(new File([blob], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível tirar a foto.");
    } finally {
      setCapturing(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="fc-chat-camera">
        <SheetHeader>
          <SheetTitle>Tirar foto</SheetTitle>
          <SheetDescription>
            Enquadre o conteúdo e tire uma foto para anexar à conversa.
          </SheetDescription>
        </SheetHeader>
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          onLoadedData={() => setReady(true)}
          aria-label="Prévia da câmera"
        />
        {error && <p role="alert">{error}</p>}
        {!ready && !error && <p role="status">Abrindo câmera…</p>}
        <button
          type="button"
          disabled={!ready || !!error || capturing}
          onClick={() => void capture()}
        >
          {capturing ? "Capturando…" : "Tirar foto"}
        </button>
      </SheetContent>
    </Sheet>
  );
}
