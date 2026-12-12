import { playInteractionSound } from "@/lib/interaction-sound";
import { readPreferences } from "@/hooks/use-preferences";
import { useEffect, useRef, useState } from "react";

const CONTROLS =
  'button, a[href], [role="button"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], input[type="checkbox"], input[type="radio"], select';

/** Audio is synthesized locally and starts only after a user interaction. */
export function InteractionFeedback() {
  const [enabled, setEnabled] = useState(true);
  const audio = useRef<AudioContext | null>(null);
  const lastClick = useRef(0);

  useEffect(() => {
    try {
      setEnabled(readPreferences().sound);
    } catch {
      /* Storage is optional. */
    }
    return () => {
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    function feedback(event: MouseEvent) {
      if (!(event.target instanceof Element) || event.button !== 0) return;
      const control = event.target.closest<HTMLElement>(CONTROLS);
      if (
        !control ||
        control.closest(
          '[disabled], [aria-disabled="true"], [inert], [data-sound-toggle], [data-sound-preview]',
        )
      )
        return;
      const now = performance.now();
      if (now - lastClick.current < 70) return;
      lastClick.current = now;

      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const glow = getComputedStyle(control).getPropertyValue("--ring").trim();
        control.animate?.(
          [
            { outline: `2px solid ${glow}`, outlineOffset: "0px" },
            { outline: "2px solid transparent", outlineOffset: "7px" },
          ],
          { duration: 320, easing: "ease-out" },
        );
      }
      try {
        if (readPreferences().vibration) navigator.vibrate?.(12);
      } catch {
        // Some devices expose vibration but block it through browser policy.
      }
      if (!enabled) return;
      try {
        if (!window.AudioContext) return;
        const context = audio.current ?? (audio.current = new AudioContext());
        playInteractionSound(context, readPreferences().soundStyle);
      } catch {
        /* Unsupported or blocked audio must never interrupt navigation. */
      }
    }
    document.addEventListener("click", feedback, true);
    return () => document.removeEventListener("click", feedback, true);
  }, [enabled]);

  useEffect(() => {
    const sync = () => setEnabled(readPreferences().sound);
    window.addEventListener("studymind-preferences", sync);
    return () => window.removeEventListener("studymind-preferences", sync);
  }, []);

  return null;
}
