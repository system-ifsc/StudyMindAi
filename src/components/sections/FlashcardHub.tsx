import { ArrowRight, ChevronRight, Headphones } from "lucide-react";
import { modes, modeDetails, type Mode } from "./flashcard-modes";

export function FlashcardHub({
  onMode,
  onPodcast,
}: {
  onMode: (mode: Mode) => void;
  onPodcast: () => void;
}) {
  return (
    <div className="fc-hub fc-reference-home">
      <section className="fc-dialog-intro" aria-labelledby="fc-create-title">
        <img
          className="fc-cat-mascot"
          src="/studymind-cat.svg"
          alt="Gatinho de óculos do StudyMind"
        />
        <div className="fc-speech-bubble">
          <p className="fc-eyebrow">REVISÃO INTELIGENTE</p>
          <h2 id="fc-create-title">O que você quer estudar hoje?</h2>
          <p>Escolha uma forma de praticar e avance no seu ritmo.</p>
        </div>
      </section>
      <section className="fc-reference-actions" aria-label="Ações de estudo">
        <button
          type="button"
          className="fc-podcast-row"
          onClick={onPodcast}
          aria-label="Criar podcast"
        >
          <Headphones aria-hidden />
          <span>
            <strong>Aprenda ouvindo</strong>
            <small>Crie um podcast com seu conteúdo</small>
          </span>
          <ChevronRight aria-hidden />
        </button>
        {Object.entries(modes).map(([value, title]) => {
          const mode = value as Mode;
          const { icon: Icon, description } = modeDetails[mode];
          return (
            <button
              type="button"
              key={mode}
              className={`fc-study-row fc-study-row-${mode}`}
              onClick={() => onMode(mode)}
              aria-label={`Estudar: ${title}`}
            >
              <span className="fc-row-icon">
                <Icon aria-hidden />
              </span>
              <span>
                <strong>{mode === "review" ? "Revisão inteligente" : title}</strong>
                <small>{description}</small>
              </span>
              <ArrowRight aria-hidden />
            </button>
          );
        })}
      </section>
    </div>
  );
}
