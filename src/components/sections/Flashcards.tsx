import { useState } from "react";
import { ArrowLeft, Rocket, Sparkle } from "lucide-react";
import { FlashcardHub } from "./FlashcardHub";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export function Flashcards({ go }: { go?: (section: string) => void }) {
  const [comingSoon, setComingSoon] = useState(false);
  return (
    <div className="fc-workspace fc-screen-home mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
      <header className="fc-topbar">
        <div className="fc-brand">
          <button
            className="fc-back"
            aria-label="Voltar ao painel"
            onClick={() => (go ? go("painel") : window.history.back())}
          >
            <ArrowLeft aria-hidden />
          </button>
          <h1>Flashcards</h1>
        </div>
      </header>
      <FlashcardHub
        onComingSoon={() => setComingSoon(true)}
        onPodcast={() => setComingSoon(true)}
      />
      <Dialog open={comingSoon} onOpenChange={setComingSoon}>
        <DialogContent className="fc-coming-soon max-w-sm">
          <div className="fc-launch-scene" aria-hidden="true">
            <div className="fc-launch-orbit fc-launch-orbit-one" />
            <div className="fc-launch-orbit fc-launch-orbit-two" />
            <Sparkle className="fc-launch-star fc-launch-star-one" />
            <Sparkle className="fc-launch-star fc-launch-star-two" />
            <Sparkle className="fc-launch-star fc-launch-star-three" />
            <div className="fc-launch-rocket">
              <Rocket />
              <span className="fc-launch-trail" />
            </div>
            <span className="fc-launch-planet" />
          </div>
          <DialogHeader className="items-center text-center sm:text-center">
            <DialogTitle className="fc-launch-title">
              Em breve
              <span aria-hidden="true" className="fc-launch-dots">
                <i />
                <i />
                <i />
              </span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Este método de estudo estará disponível em breve.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
}
