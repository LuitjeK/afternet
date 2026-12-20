// A soft chime for discoveries (1.2), made in the browser with WebAudio. No sound files.

const KEY = "afternet.sound";
let ctx: AudioContext | null = null;

export const soundOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const setSoundOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* ignore */ } };

const NOTES = {
  discovery: [440, 659.25, 880, 1318.5],
  loss: [329.6, 261.6, 196],
  build: [523.25, 783.99],
  chapter: [261.63, 392, 523.25, 659.25, 783.99, 1046.5],
  rank: [392, 493.88, 587.33, 783.99],
  ending: [196, 293.66, 392, 587.33, 783.99, 1174.66],
} as const;
export type ChimeKind = keyof typeof NOTES;

export function chime(kind: ChimeKind = "discovery") {
  if (!soundOn()) return;
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const notes = NOTES[kind];
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = t0 + i * (kind === "chapter" || kind === "ending" ? 0.26 : 0.18);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 2);
    });
  } catch { /* sound is optional */ }
}
