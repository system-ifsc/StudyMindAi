import {
  CircleCheck,
  CalendarDays,
  Layers,
  Brain,
  ClipboardCheck,
  Link2,
  PencilLine,
  Volume2,
  Puzzle,
  Rocket,
} from "lucide-react";

export const modes = {
  cards: "Flashcards",
  learn: "Aprender",
  exam: "Teste",
  write: "Escrever",
  spell: "Soletrar",
  blocks: "Blocos",
  blast: "Blast",
  match: "Associar",
  truth: "Verdadeiro ou Falso",
  review: "Revisão inteligente",
} as const;
export type Mode = keyof typeof modes;
export const modeDetails = {
  truth: { icon: CircleCheck, description: "Responda se a afirmação é verdadeira ou falsa." },
  review: {
    icon: CalendarDays,
    description: "Revise os cartões de hoje com repetição espaçada (SRS).",
  },
  cards: { icon: Layers, description: "Vire os cartões e confira o que você lembra." },
  learn: { icon: Brain, description: "Pratique mais os conceitos em que teve dificuldade." },
  exam: { icon: ClipboardCheck, description: "Teste seus conhecimentos com perguntas variadas." },
  match: { icon: Link2, description: "Encontre os pares de perguntas e respostas." },
  write: { icon: PencilLine, description: "Digite a resposta antes de conferir." },
  spell: { icon: Volume2, description: "Ouça e escreva a palavra ou a resposta." },
  blocks: {
    icon: Puzzle,
    description: "Encaixe peças, complete linhas e responda a um flashcard a cada jogada.",
  },
  blast: { icon: Rocket, description: "Associe conceitos em um cenário espacial." },
} as const;
