import { useEffect, useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { PLATFORM_UPDATE_AT, platformUpdateCountdown } from "@/lib/core/platform-update";

export function PlatformUpdate() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const countdown = now === null ? null : platformUpdateCountdown(now);
  // The date alone cannot confirm that the release was deployed.
  if (countdown?.reached) return null;

  return (
    <aside className="platform-update" aria-label="Próxima atualização da StudyMind AI">
      <div className="platform-update-decoration" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="platform-update-copy">
        <span className="platform-update-eyebrow">
          <Sparkles size={14} aria-hidden /> Vem uma nova fase
        </span>
        <h2>
          Uma nova fase.
          <br />
          <span>Mais possibilidades.</span>
        </h2>
        <p>Estamos preparando o próximo capítulo da sua experiência de estudo.</p>
        <div className="platform-update-tags" aria-label="Novidades previstas">
          <span>Novas funcionalidades</span>
          <span>Novo design</span>
          <span>Mudanças nos planos</span>
        </div>
        <time dateTime={PLATFORM_UPDATE_AT}>
          1º de fevereiro de 2027 · 00h, horário de Brasília
        </time>
      </div>
      <div className="platform-update-countdown">
        <div className="platform-update-countdown-label">
          <span>A próxima fase começa em</span>
          <ArrowUpRight size={16} aria-hidden />
        </div>
        <div
          className="platform-update-clock"
          role="timer"
          aria-live="off"
          aria-label="Tempo restante para a atualização"
        >
          {(
            [
              ["Dias", countdown?.days],
              ["Horas", countdown?.hours],
              ["Min", countdown?.minutes],
              ["Seg", countdown?.seconds],
            ] as const
          ).map(([label, value]) => (
            <div className="platform-update-unit" key={label}>
              <strong>{value === undefined ? "—" : String(value).padStart(2, "0")}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <div className="platform-update-release">
          <span aria-hidden="true" /> Atualização prevista para 01.02.2027
        </div>
      </div>
    </aside>
  );
}
