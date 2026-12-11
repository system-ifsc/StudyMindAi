import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SectionTransition } from "@/components/app/SectionTransition";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setupMotion(reduced = false) {
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const cancel = vi.fn();
  const animate = vi.fn(() => ({ cancel }));
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value: animate,
  });
  return { animate, cancel };
}

it("restarts on navigation, but preserves content updates within the same tab", () => {
  const { animate, cancel } = setupMotion();
  const view = render(<SectionTransition key="painel">Painel</SectionTransition>);
  expect(animate).toHaveBeenCalledTimes(1);
  view.rerender(<SectionTransition key="painel">Painel atualizado</SectionTransition>);
  expect(animate).toHaveBeenCalledTimes(1);
  view.rerender(<SectionTransition key="planejador">Planejador</SectionTransition>);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(animate).toHaveBeenCalledTimes(2);
});

it("keeps content visible without animation when reduced motion is requested", () => {
  const { animate } = setupMotion(true);
  const view = render(<SectionTransition>Planejador</SectionTransition>);
  expect(animate).not.toHaveBeenCalled();
  expect(view.getByText("Planejador")).toBeVisible();
});
