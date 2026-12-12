import type { Preferences } from "@/lib/core/preferences";

export const soundLabels = {
  glass: "Vidro suave",
  classic: "Toque clássico",
  bubble: "Bolha",
  wood: "Madeira",
  bell: "Sino delicado",
} as const;

/** Local synthesis shared by previews and interaction feedback. */
export function playInteractionSound(context: AudioContext, style: Preferences["soundStyle"]) {
  const presets = {
    glass: [
      [660, 650, 0, 0.032, 0.19],
      [990, 975, 0.035, 0.014, 0.19],
    ],
    classic: [[880, 520, 0, 0.035, 0.13]],
    bubble: [[380, 1100, 0, 0.035, 0.11]],
    wood: [
      [240, 120, 0, 0.045, 0.065],
      [480, 210, 0, 0.012, 0.045],
    ],
    bell: [
      [1046, 1046, 0, 0.024, 0.32],
      [1569, 1569, 0, 0.008, 0.25],
    ],
  } as const;
  const play = () => {
    if (context.state !== "running") return;
    const start = context.currentTime;
    for (const [frequency, endFrequency, delay, volume, duration] of presets[style]) {
      const onset = start + delay;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, onset);
      gain.gain.linearRampToValueAtTime(volume, onset + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, onset + duration);
      gain.connect(context.destination);
      const tone = context.createOscillator();
      tone.type = "sine";
      tone.frequency.setValueAtTime(frequency, onset);
      tone.frequency.exponentialRampToValueAtTime(endFrequency, onset + duration);
      tone.connect(gain);
      tone.onended = () => {
        tone.disconnect();
        gain.disconnect();
      };
      tone.start(onset);
      tone.stop(onset + duration + 0.01);
    }
  };
  if (context.state === "suspended")
    void context
      .resume()
      .then(play)
      .catch(() => {});
  else play();
}
