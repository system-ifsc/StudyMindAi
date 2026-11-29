import { useEffect, useId, useRef, useState } from "react";
import { Camera, Check, Loader2, RotateCcw } from "lucide-react";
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
  const nativeCameraId = useId();
  const [attempt, setAttempt] = useState(0);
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
          setError(
            "Este app não disponibilizou a câmera ao vivo. Tente tirar a foto pela câmera do celular abaixo.",
          );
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
            ? "O app ou navegador bloqueou a câmera ao vivo. Você pode tentar novamente ou usar a câmera do celular abaixo."
            : "Não foi possível abrir a câmera. Verifique se ela está disponível e tente novamente.",
        );
      }
    }
    void start();
    return () => {
      cancelled = true;
      active?.getTracks().forEach((track) => track.stop());
    };
  }, [attempt]);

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
      <DialogContent className="!fixed !inset-0 !left-0 !top-0 !flex !h-[100dvh] !max-h-[100dvh] !w-full !max-w-none !translate-x-0 !translate-y-0 !flex-col !gap-0 !overflow-hidden !rounded-none !border-0 !bg-[#0d0d0d] !bg-none !p-0 !text-white !backdrop-blur-none sm:!inset-auto sm:!left-1/2 sm:!top-1/2 sm:!h-[min(860px,92dvh)] sm:!w-[min(640px,92vw)] sm:!-translate-x-1/2 sm:!-translate-y-1/2 sm:!rounded-3xl [&>button]:!right-4 [&>button]:!top-[max(1rem,env(safe-area-inset-top))] [&>button]:!flex [&>button]:!size-11 [&>button]:!items-center [&>button]:!justify-center [&>button]:!rounded-full [&>button]:!bg-white/10 [&>button]:!text-white [&>button]:!opacity-100 [&>button]:hover:!bg-white/20">
        <header className="flex min-h-20 shrink-0 items-center px-6 pr-20 pt-[env(safe-area-inset-top)]">
          <DialogTitle className="text-base font-medium">Câmera</DialogTitle>
        </header>
        <DialogDescription className="sr-only">
          Fotografe o material e confirme para anexá-lo à conversa.
        </DialogDescription>
        <input
          id={nativeCameraId}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Tirar foto com a câmera do celular"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              stream?.getTracks().forEach((track) => track.stop());
              setPhoto(file);
              setError("");
            }
            event.target.value = "";
          }}
        />
        {error && !photo ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-10 text-center">
            <Camera aria-hidden="true" className="size-10 text-white/50" />
            <p role="alert" className="max-w-sm text-sm leading-relaxed text-white/80">
              {error}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild className="rounded-full bg-white text-black hover:bg-white/90">
                <label htmlFor={nativeCameraId} className="cursor-pointer">
                  Abrir câmera do celular
                </label>
              </Button>
              <Button
                variant="outline"
                className="rounded-full border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                onClick={() => {
                  setError("");
                  setReady(false);
                  setStream(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Tentar câmera ao vivo novamente
              </Button>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-white/50">
              Se o app não oferecer a câmera, abra este mesmo endereço no Chrome ou Safari do
              celular para tirar a foto.
            </p>
          </div>
        ) : (
          <>
            <div className="relative mx-3 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black sm:mx-5">
              {preview ? (
                <img
                  src={preview}
                  alt="Foto capturada para anexar"
                  className="absolute inset-0 h-full w-full object-contain"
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
                  className="absolute inset-0 h-full w-full object-contain"
                />
              )}
              {!ready && !photo && (
                <div
                  role="status"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-white/70"
                >
                  <Loader2 aria-hidden="true" className="size-6 animate-spin" />
                  Abrindo câmera…
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-center gap-5 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">
              <p className="text-center text-sm text-white/60">
                {photo
                  ? "Confira sua foto antes de anexar"
                  : "Enquadre o material que deseja estudar"}
              </p>
              <div className="flex min-h-20 w-full items-center justify-center gap-4">
                {photo ? (
                  <>
                    <Button
                      variant="outline"
                      className="h-12 rounded-full border-white/20 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white"
                      onClick={() => {
                        setReady(false);
                        setPhoto(null);
                        setStream(null);
                        setAttempt((value) => value + 1);
                      }}
                    >
                      <RotateCcw aria-hidden="true" className="mr-2 size-4" />
                      Tirar outra
                    </Button>
                    <Button
                      className="h-12 rounded-full bg-white px-6 text-black hover:bg-white/90"
                      onClick={() => {
                        onCapture(
                          photo instanceof File
                            ? photo
                            : new File([photo], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }),
                        );
                        onClose();
                      }}
                    >
                      <Check aria-hidden="true" className="mr-2 size-4" />
                      Usar foto
                    </Button>
                  </>
                ) : (
                  <button
                    type="button"
                    aria-label="Tirar foto"
                    disabled={!ready || taking}
                    onClick={takePhoto}
                    className="group flex size-20 items-center justify-center rounded-full border-[3px] border-white bg-transparent p-1.5 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-black active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span className="flex size-full items-center justify-center rounded-full bg-white transition-colors group-hover:bg-white/90">
                      {taking && (
                        <Loader2 aria-hidden="true" className="size-6 animate-spin text-black" />
                      )}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
