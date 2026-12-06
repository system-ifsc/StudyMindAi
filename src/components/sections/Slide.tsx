import { ArrowLeft, Presentation, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import type { SectionProps } from "./registry";
import "./slide.css";

export function Slide({ go }: SectionProps) {
  return (
    <div className="space-y-6">
      <PageHeader title="Slide" />
      <section className="slide-coming" aria-labelledby="slide-coming-title">
        <div className="slide-coming-glow" aria-hidden="true" />
        <div className="slide-coming-art" aria-hidden="true">
          <div className="slide-coming-sheet slide-coming-back" />
          <div className="slide-coming-sheet slide-coming-middle" />
          <div className="slide-coming-sheet slide-coming-front">
            <Presentation className="size-9 text-primary" strokeWidth={1.5} />
            <span className="slide-coming-line" />
            <span className="slide-coming-line slide-coming-line-short" />
            <div className="slide-coming-chart">
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>
          <Sparkles className="slide-coming-spark size-7 text-primary" strokeWidth={1.5} />
        </div>
        <div className="slide-coming-copy">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" aria-hidden="true" /> Uma novidade está chegando
          </span>
          <h2
            id="slide-coming-title"
            className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl"
          >
            Em breve
          </h2>
          <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground sm:text-base">
            Estamos preparando o Slide, um novo espaço para suas apresentações de estudo.
          </p>
          <Button variant="outline" className="mt-7" onClick={() => go("painel")}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Voltar ao painel
          </Button>
        </div>
      </section>
    </div>
  );
}
