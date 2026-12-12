import { useId, useRef, useState } from "react";
import { prepareProfilePhoto } from "@/lib/profile-photo";
import { Camera, ImagePlus, Loader2, UserRound, X } from "lucide-react";
import "./profile-photo.css";
import { Button } from "@/components/ui/button";

export function ProfilePhotoPicker({
  value,
  onChange,
  disabled = false,
  onBusyChange,
}: {
  value?: string | null | undefined;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const id = useId();
  const sequence = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="profile-photo-editor" aria-busy={busy}>
      <div className="profile-photo-layout">
        <button
          type="button"
          className="profile-photo-preview"
          aria-label={value ? "Trocar foto de perfil" : "Adicionar foto de perfil"}
          disabled={disabled || busy}
          onClick={() => input.current?.click()}
        >
          {value ? (
            <img src={value} alt="Prévia da foto de perfil" />
          ) : (
            <UserRound className="profile-photo-placeholder" aria-hidden="true" />
          )}
          <span className="profile-photo-camera" aria-hidden="true">
            {busy ? <Loader2 className="animate-spin" /> : <Camera />}
          </span>
        </button>
        <div className="profile-photo-details">
          <div className="profile-photo-heading">
            <label htmlFor={id}>Sua foto de perfil</label>
            <span>Opcional</span>
          </div>
          <p className="profile-photo-description">Deixe seu espaço com a sua cara.</p>
          <div className="profile-photo-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || busy}
              onClick={() => input.current?.click()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ImagePlus className="size-4" aria-hidden="true" />
              )}
              {busy ? "Preparando…" : value ? "Trocar foto" : "Escolher foto"}
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled || busy}
                onClick={() => onChange(null)}
              >
                <X className="size-3.5" aria-hidden="true" />
                Remover foto
              </Button>
            )}
          </div>
          <p id={`${id}-help`} className="profile-photo-help">
            JPG, PNG ou WebP · Até 5 MB
          </p>
        </div>
      </div>
      <input
        ref={input}
        id={id}
        aria-label="Foto de perfil (opcional)"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || busy}
        aria-describedby={`${id}-help`}
        className="sr-only"
        tabIndex={-1}
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const current = ++sequence.current;
          setBusy(true);
          onBusyChange?.(true);
          setError("");
          try {
            const photo = await prepareProfilePhoto(file);
            if (current === sequence.current) onChange(photo);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Não foi possível abrir a foto.");
          } finally {
            setBusy(false);
            onBusyChange?.(false);
          }
        }}
      />
      {busy && (
        <p role="status" className="text-sm">
          Preparando foto…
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
