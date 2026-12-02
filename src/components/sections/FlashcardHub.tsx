import { modes, modeDetails, type Mode } from "./flashcard-modes";
import { ArrowRight, Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";
export function FlashcardHub({
  onComingSoon,
  onPodcast,
}: {
  onComingSoon: () => void;
  onPodcast: () => void;
}) {
  return (
    <div className="fc-hub">
      <section className="fc-create-section" aria-labelledby="fc-create-title">
        <div className="fc-create-panel">
          <Headphones className="fc-feature-icon" aria-hidden />
          <h2 id="fc-create-title">Aprenda ouvindo</h2>
          <p>Escolha um tema. A IA prepara seu podcast de estudo.</p>
          <div className="fc-create-art fc-podcast-art" aria-hidden="true">
            <div className="fc-podcast-wave">
              {[
                24, 54, 32, 76, 46, 92, 60, 36, 80, 52, 96, 42, 68, 30, 58, 86, 44, 70, 34, 56, 90,
                48, 72, 28,
              ].map((height, index) => (
                <span key={index} style={{ height: `${height}px` }} />
              ))}
            </div>
            <Headphones className="fc-podcast-symbol" />
          </div>
          <Button className="fc-create-button" onClick={onPodcast}>
            Criar podcast
          </Button>
        </div>
      </section>
      <section aria-label="Modos de estudo">
        <div className="fc-home-mode-grid">
          {Object.entries(modes).map(([value, title]) => {
            const mode = value as Mode;
            const { icon: Icon, description } = modeDetails[mode];
            return (
              <section
                className={`fc-create-panel fc-home-mode fc-home-mode-${mode}`}
                key={mode}
                aria-labelledby={`fc-home-${mode}`}
              >
                <Icon className="fc-feature-icon" aria-hidden />
                <h3 id={`fc-home-${mode}`}>{title}</h3>
                <p>{description}</p>
                <div className="fc-mode-art" aria-hidden="true">
                  <span />
                  <Icon />
                  <span />
                </div>
                <Button
                  className="fc-create-button"
                  onClick={onComingSoon}
                  aria-label={`Estudar: ${title}`}
                >
                  {mode === "review" ? "Revisar agora" : `Estudar com ${title}`}
                  <ArrowRight aria-hidden />
                </Button>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
