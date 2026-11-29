import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function CameraCapture({
  onClose,
  onCapture,
}: {
  onClose: () => void;
  onCapture: (file: File) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");

  useEffect(() => {
    let cancelled = false;
    let active: MediaStream | undefined;
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError("A câmera precisa de uma conexão HTTPS e de um navegador com suporte à câmera.");
          return;
        }
        active = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) active.getTracks().forEach((track) => track.stop());
        else setStream(active);
      } catch (cause) {
        if (cancelled) return;
        setError(
          cause instanceof DOMException && cause.name === "NotAllowedError"
            ? "Permita o acesso à câmera nas configurações do navegador e abra a câmera novamente."
            : "Não foi possível abrir a câmera. Verifique se ela está disponível e tente novamente.",
        );
      }
    }
    void start();
    return () => {
      cancelled = true;
      active?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!photo) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function takePhoto() {
    const source = video.current;
    if (!source || !ready || taking || !source.videoWidth) return;
    setTaking(true);
    const canvas = document.createElement("canvas");
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setTaking(false);
      setError("Não foi possível capturar a foto.");
      return;
    }
    context.drawImage(source, 0, 0);
    canvas.toBlob(
      (blob) => {
        setTaking(false);
        if (blob) setPhoto(blob);
        else setError("Não foi possível capturar a foto. Tente novamente.");
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogTitle>Câmera</DialogTitle>
        <DialogDescription>
          Fotografe o material e confirme para anexá-lo à conversa.
        </DialogDescription>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : (
          <>
            <div className="overflow-hidden rounded-2xl bg-black">
              {preview ? (
                <img
                  src={preview}
                  alt="Foto capturada para anexar"
                  className="max-h-[55dvh] w-full object-contain"
                />
              ) : (
                <video
                  ref={(node) => {
                    video.current = node;
                    if (node) node.srcObject = stream;
                  }}
                  autoPlay
                  playsInline
                  muted
                  onLoadedData={() => setReady(true)}
                  className="max-h-[55dvh] w-full object-contain"
                />
              )}
            </div>
            {!ready && !photo && (
              <p role="status" className="text-sm text-muted-foreground">
                Abrindo câmera…
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {photo ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setReady(false);
                      setPhoto(null);
                    }}
                  >
                    Tirar outra
                  </Button>
                  <Button
                    onClick={() => {
                      onCapture(
                        new File([photo], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }),
                      );
                      onClose();
                    }}
                  >
                    Usar foto
                  </Button>
                </>
              ) : (
                <Button disabled={!ready || taking} onClick={takePhoto}>
                  <Camera className="mr-2 size-4" />
                  Tirar foto
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
