import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Flashcards } from "@/components/sections/Flashcards";
import { modes } from "@/components/sections/flashcard-modes";

afterEach(cleanup);

it.each(Object.values(modes).map((name) => `Estudar: ${name}`))(
  "%s mostra apenas Em breve, sem depender de banco ou IA",
  (name) => {
    render(<Flashcards />);
    fireEvent.click(screen.getByRole("button", { name }));
    expect(
      within(screen.getByRole("dialog")).getByRole("heading", { name: "Em breve" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  },
);
