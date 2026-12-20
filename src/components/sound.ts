// A soft chime for discoveries (1.2), made in the browser with WebAudio. No sound files.

const KEY = "afternet.sound";
let ctx: AudioContext | null = null;

export const soundOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const setSoundOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* ignore */ } };

export function chime(kind: "discovery" | "loss" = "discovery") {
  if (!soundOn()) return;
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const notes = kind === "discovery" ? [440, 659.25, 880, 1318.5] : [329.6, 261.6, 196];
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = t0 + i * 0.18;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 2);
    });
  } catch { /* sound is optional */ }
}
