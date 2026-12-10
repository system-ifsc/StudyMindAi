/** Uma única reprodução por vez, compartilhada por Web Audio, voz local e players. */
export function claimAudio(owner: object) {
  window.dispatchEvent(new CustomEvent("studymind:audio-focus", { detail: owner }));
}
export function observeAudio(owner: object, stop: () => void) {
  const listener = (event: Event) => {
    if ((event as CustomEvent).detail !== owner) stop();
  };
  window.addEventListener("studymind:audio-focus", listener);
  return () => window.removeEventListener("studymind:audio-focus", listener);
}
