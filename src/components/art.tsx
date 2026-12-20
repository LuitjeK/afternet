"use client";

// Procedural planet drawings (1.3): every body gets its own look from its kind and id. No image files.

import { useId } from "react";

type Look = { light: string; dark: string; bands?: boolean; craters?: boolean; clouds?: boolean; ring?: boolean; belt?: boolean; half?: boolean; grid?: boolean; shine?: boolean; signal?: boolean };

const LOOKS: [RegExp, Look][] = [
  [/molten|scorched/i, { light: "#ff9a5a", dark: "#6e1b0c", craters: true }],
  [/frozen|ice|cold/i, { light: "#d8ecff", dark: "#3f5d7c", craters: true }],
  [/desert/i, { light: "#ead09a", dark: "#7a5a2e", bands: true }],
  [/glass/i, { light: "#a8f4ff", dark: "#1f6170", grid: true, shine: true }],
  [/gas giant/i, { light: "#f0cf9f", dark: "#7c4c30", bands: true, ring: true }],
  [/tidally/i, { light: "#e0a86c", dark: "#141826", half: true }],
  [/asteroid|belt/i, { light: "#b9a58e", dark: "#3a3029", belt: true }],
  [/debris|shards/i, { light: "#c8c2b8", dark: "#2e2b28", belt: true, ring: true }],
  [/twilight/i, { light: "#c39be0", dark: "#2f2147", half: true }],
  [/ocean/i, { light: "#5fb0ff", dark: "#0d3466", clouds: true }],
  [/iron/i, { light: "#b8b2ac", dark: "#5a3426", craters: true }],
  [/barren/i, { light: "#aaa196", dark: "#35302b", craters: true }],
  [/dunes/i, { light: "#77b2ff", dark: "#1a3a78", bands: true }],
  [/storm/i, { light: "#a796ff", dark: "#251d52", bands: true, clouds: true }],
  [/layered/i, { light: "#d2ad84", dark: "#553a2a", bands: true }],
  [/dense/i, { light: "#9097a3", dark: "#14171f", craters: true }],
  [/temperate|garden/i, { light: "#7fdc9a", dark: "#1a5236", clouds: true }],
  [/mirror/i, { light: "#ffffff", dark: "#6c7b96", shine: true }],
  [/artificial/i, { light: "#ffe3a0", dark: "#2a2418", grid: true, ring: true }],
  [/signal/i, { light: "#d6a75c", dark: "#1c160c", signal: true }],
  [/colony/i, { light: "#e3a06a", dark: "#4a2618", craters: true }],
  [/station/i, { light: "#9ec4ff", dark: "#1c2f4f", clouds: true, ring: true }],
  [/ark/i, { light: "#6fd6c1", dark: "#123d37", clouds: true }],
];

export const lookFor = (kind: string): Look => LOOKS.find(([re]) => re.test(kind))?.[1] ?? { light: "#55c7b0", dark: "#1b4a44", clouds: true };

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function PlanetArt({ kind, id, size = 120, hidden = false }: { kind: string; id: string; size?: number; hidden?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const look = lookFor(kind);
  const h = hash(id);
  const r = (n: number) => ((h >>> (n % 24)) & 0xff) / 255;
  const tilt = Math.round(r(3) * 40 - 20);
  const ring = look.ring || (!look.signal && !look.belt && h % 5 === 0);
  const light = hidden ? "#1a222c" : look.light;
  const dark = hidden ? "#05080c" : look.dark;
  const stroke = hidden ? "#2a3a4c" : look.light;

  if (look.signal) {
    return (
      <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
        {[14, 26, 38, 50].map((rr, i) => (
          <circle key={rr} cx="60" cy="60" r={rr} fill="none" stroke={hidden ? "#2a3a4c" : look.light} strokeOpacity={0.8 - i * 0.18} strokeWidth={i === 0 ? 2 : 1} strokeDasharray={i % 2 ? "3 5" : undefined} className={hidden ? undefined : "art-wave"} style={{ animationDelay: `${i * 0.4}s` }} />
        ))}
        <circle cx="60" cy="60" r="5" fill={hidden ? "#2a3a4c" : look.light} />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <radialGradient id={`g${uid}`} cx="34%" cy="30%" r="78%">
          <stop offset="0" stopColor={light} />
          <stop offset=".6" stopColor={dark} />
          <stop offset="1" stopColor="#04070b" />
        </radialGradient>
        <clipPath id={`c${uid}`}><circle cx="60" cy="60" r="36" /></clipPath>
      </defs>
      {ring && <ellipse cx="60" cy="60" rx="54" ry="10" fill="none" stroke={stroke} strokeOpacity=".25" strokeWidth="3" transform={`rotate(${tilt} 60 60)`} />}
      {look.belt ? (
        <g>
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2 + r(i) * 0.3;
            const rr = 30 + ((h >> (i % 16)) & 15);
            return <circle key={i} cx={60 + Math.cos(a) * rr} cy={60 + Math.sin(a) * rr * 0.45} r={1.5 + ((h >> i) & 3)} fill={i % 3 ? dark : light} opacity=".9" transform={`rotate(${tilt} 60 60)`} />;
          })}
          <circle cx="60" cy="60" r="9" fill={`url(#g${uid})`} />
        </g>
      ) : (
        <g>
          <circle cx="60" cy="60" r="36" fill={`url(#g${uid})`} />
          <g clipPath={`url(#c${uid})`}>
            {look.bands && Array.from({ length: 6 }, (_, i) => (
              <path key={i} d={`M10 ${34 + i * 9 + r(i) * 4} Q60 ${30 + i * 9 + r(i + 5) * 10} 110 ${36 + i * 9}`} stroke={i % 2 ? "#00000033" : "#ffffff22"} strokeWidth={3 + r(i + 2) * 4} fill="none" />
            ))}
            {look.craters && !hidden && Array.from({ length: 6 }, (_, i) => (
              <circle key={i} cx={36 + r(i * 3) * 48} cy={36 + r(i * 3 + 1) * 48} r={2 + r(i * 3 + 2) * 5} fill="#00000030" stroke="#ffffff18" />
            ))}
            {look.clouds && !hidden && Array.from({ length: 4 }, (_, i) => (
              <ellipse key={i} cx={34 + r(i * 2) * 52} cy={38 + r(i * 2 + 1) * 44} rx={8 + r(i + 7) * 10} ry={2.5 + r(i + 3) * 2} fill="#ffffff" opacity=".18" />
            ))}
            {look.grid && !hidden && Array.from({ length: 7 }, (_, i) => (
              <g key={i} stroke="#ffffff" strokeOpacity=".14"><line x1={24 + i * 12} y1="20" x2={24 + i * 12} y2="100" /><line x1="20" y1={24 + i * 12} x2="100" y2={24 + i * 12} /></g>
            ))}
            {look.half && <rect x="60" y="0" width="80" height="120" fill="#03050a" opacity=".85" transform={`rotate(${tilt} 60 60)`} />}
          </g>
          {look.shine && !hidden && <ellipse cx="48" cy="44" rx="10" ry="6" fill="#ffffff" opacity=".35" transform="rotate(-30 48 44)" />}
        </g>
      )}
      {ring && <path d="M6 60 A54 10 0 0 0 114 60" fill="none" stroke={stroke} strokeOpacity=".45" strokeWidth="3" transform={`rotate(${tilt} 60 60)`} />}
    </svg>
  );
}

// ---------- the living home planet (A1) ----------

type Lv = Partial<Record<string, number>>;

/** Small deterministic random numbers from a seed. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Your home world, drawn from what you built: city lights for every level, mines, solar fields,
 * satellites, a station, cargo ships, the Relay Beacon's light and a glow that grows with your rank.
 */
export function HomePlanet({ kind, name, levels, rank = 0, spec, size = 160, animate = true }: { kind: string; name: string; levels: Lv; rank?: number; spec?: string | null; size?: number; animate?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const look = lookFor(kind);
  const h = hash(name);
  const R = rng(h);
  const L = (k: string) => levels[k] ?? 0;
  const lights = Math.min(90, (L("metal_extractor") + L("mineral_refinery") + L("data_uplink") + L("storage_depot") + L("probe_bay") + L("trade_post") + L("deep_array") + L("decoder_lab")) * 2);
  const city: [number, number, number][] = [];
  for (let i = 0; i < lights; i++) {
    // On the night side (right), clustered a little.
    const a = (R() - 0.5) * Math.PI * 0.95, rr = 44 * Math.sqrt(0.15 + R() * 0.85);
    const x = 100 + Math.abs(Math.cos(a)) * rr * (0.35 + R() * 0.65), y = 100 + Math.sin(a) * rr;
    city.push([x, y, 0.5 + R() * 0.9]);
  }
  const mines = Array.from({ length: Math.min(10, L("metal_extractor")) }, () => [64 + R() * 40, 70 + R() * 60, R() * 180] as const);
  const sats = Math.min(4, Math.ceil(L("data_uplink") / 3));
  const beacon = L("relay_beacon");
  const glow = 0.12 + rank * 0.07;
  const sp = (cls: string) => (animate ? cls : undefined);
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden className="home-planet">
      <defs>
        <radialGradient id={`hg${uid}`} cx="32%" cy="30%" r="80%">
          <stop offset="0" stopColor={look.light} />
          <stop offset=".55" stopColor={look.dark} />
          <stop offset="1" stopColor="#04070b" />
        </radialGradient>
        <radialGradient id={`ha${uid}`}>
          <stop offset=".62" stopColor={look.light} stopOpacity="0" />
          <stop offset=".72" stopColor={look.light} stopOpacity={glow} />
          <stop offset="1" stopColor={look.light} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`hn${uid}`} x1="0" x2="1">
          <stop offset=".45" stopColor="#02040a" stopOpacity="0" />
          <stop offset=".62" stopColor="#02040a" stopOpacity=".82" />
        </linearGradient>
        <linearGradient id={`hb${uid}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe3a0" stopOpacity=".9" />
          <stop offset="1" stopColor="#ffe3a0" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`hc${uid}`}><circle cx="100" cy="100" r="46" /></clipPath>
      </defs>
      {beacon > 0 && <rect x="98" y={54 - beacon * 9} width="4" height={beacon * 9} fill={`url(#hb${uid})`} className={sp("beam")} />}
      <circle cx="100" cy="100" r={66 + rank * 3} fill={`url(#ha${uid})`} />
      {L("storage_depot") >= 4 && <circle cx="160" cy="58" r="7" fill="#8d97a6" opacity=".9"><title>moon depot</title></circle>}
      {(spec === "observatory" || L("deep_array") >= 3) && <ellipse cx="100" cy="100" rx="70" ry="14" fill="none" stroke="#9cc0ff" strokeOpacity=".35" strokeDasharray="1 4" transform="rotate(-18 100 100)" />}
      <circle cx="100" cy="100" r="46" fill={`url(#hg${uid})`} />
      <g clipPath={`url(#hc${uid})`}>
        {look.bands && [0, 1, 2, 3].map((i) => <path key={i} d={`M50 ${78 + i * 14} Q100 ${72 + i * 14} 150 ${80 + i * 14}`} stroke="#ffffff1a" strokeWidth="4" fill="none" />)}
        {look.clouds && [0, 1, 2].map((i) => <ellipse key={i} cx={70 + i * 25} cy={78 + i * 18} rx="14" ry="3" fill="#fff" opacity=".16" />)}
        {mines.map(([x, y, r], i) => <rect key={i} x={x} y={y} width="6" height="1.6" fill="#00000066" transform={`rotate(${r} ${x} ${y})`} />)}
        {L("solar_array") >= 3 && <rect x="54" y="98" width="46" height={Math.min(6, 1 + L("solar_array") / 2)} fill="#ffd77a" opacity=".35" />}
        {spec === "mining" && [0, 1, 2].map((i) => <path key={i} d={`M${62 + i * 12} ${84 + i * 9} l8 4 l-3 6`} stroke="#ff9a5a" strokeOpacity=".7" fill="none" />)}
        <rect x="54" y="54" width="92" height="92" fill={`url(#hn${uid})`} />
        {city.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#ffd98a" opacity={0.55 + ((i * 37) % 40) / 100} />)}
      </g>
      {L("decoder_lab") > 0 && <circle cx="118" cy="112" r="2.4" fill="#9cc0ff" className={sp("blink")} />}
      <g className={sp("orbit slow")}>
        {Array.from({ length: sats }, (_, i) => {
          const a = (i / Math.max(1, sats)) * Math.PI * 2;
          return <circle key={i} cx={100 + Math.cos(a) * 60} cy={100 + Math.sin(a) * 60} r="1.8" fill="#e8f0ff" />;
        })}
      </g>
      {L("probe_bay") >= 3 && (
        <g className={sp("orbit")}>
          <g transform="translate(100 30)">
            <rect x="-7" y="-1.2" width="14" height="2.4" fill="#cfe7ff" />
            <rect x="-1.2" y="-5" width="2.4" height="10" fill="#cfe7ff" />
            {spec === "shipyard" && <path d="M-12 6 A14 14 0 0 0 12 6" stroke="#55c7b0" fill="none" />}
          </g>
        </g>
      )}
      {L("trade_post") > 0 && (
        <g className={sp("orbit fast")}>
          {Array.from({ length: Math.min(3, L("trade_post")) }, (_, i) => <circle key={i} cx={100 + 76 * Math.cos(i * 2.1)} cy={100 + 24 * Math.sin(i * 2.1)} r="1.4" fill="#d6a75c" />)}
        </g>
      )}
    </svg>
  );
}

// ---------- scenes for discoveries and chapter moments (B4, D1) ----------

const SCENES: Record<string, { sky: [string, string]; ground: string; body?: string; kind: string }> = {
  landfall: { sky: ["#0b1830", "#c27a4a"], ground: "#1a120c", body: "#ffd79a", kind: "dawn" },
  listening: { sky: ["#050b18", "#1d3a5a"], ground: "#0b141c", kind: "dishes" },
  fragments: { sky: ["#0a0716", "#3a2a12"], ground: "#120d08", kind: "shards" },
  meridian: { sky: ["#03050a", "#2a2418"], ground: "#0a0907", body: "#ffe3a0", kind: "relay" },
  beyond: { sky: ["#040814", "#18324a"], ground: "#081018", kind: "lights" },
};

/** A drawn landscape: sky, ground and the thing you found, seeded so each discovery has its own. */
export function SceneArt({ kind, id, title = "", scene, tint, height = 170 }: { kind: string; id: string; title?: string; scene?: string; tint?: string; height?: number }) {
  const uid = useId().replace(/:/g, "");
  const preset = scene ? SCENES[scene] : undefined;
  const look = lookFor(kind);
  const R = rng(hash(id + title));
  const text = `${kind} ${title}`.toLowerCase();
  const sky = preset?.sky ?? ["#03060c", look.dark];
  const ground = preset?.ground ?? "#05070b";
  const feature = preset?.kind ?? (
    /artificial|relay/.test(text) ? "relay" : /signal|choir|pulse|lullaby|echo|count|silence|transmission|beacon|call|wake|comet/.test(text) ? "waves"
      : /tower|spire/.test(text) ? "tower" : /glass|hex/.test(text) ? "hex" : /ocean|tide|mooring/.test(text) ? "water" : /dune/.test(text) ? "dunes"
        : /storm|eye|organ|gas/.test(text) ? "storm" : /garden|temperate|lamplight/.test(text) ? "garden" : /mirror/.test(text) ? "mirror"
          : /belt|shard|debris|hollow/.test(text) ? "rocks" : "craters");
  // Hills along the horizon.
  const hills = Array.from({ length: 9 }, (_, i) => `${i * 40} ${120 + R() * 18}`).join(" L");
  const stars = Array.from({ length: 40 }, () => [R() * 320, R() * 100, R() * 0.9 + 0.2] as const);
  const c = tint ?? look.light;
  return (
    <svg viewBox="0 0 320 170" width="100%" height={height} preserveAspectRatio="xMidYMid slice" className="scene" aria-hidden>
      <defs>
        <linearGradient id={`ss${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={sky[0]} /><stop offset="1" stopColor={sky[1]} /></linearGradient>
        <linearGradient id={`sg${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ground} /><stop offset="1" stopColor="#000" /></linearGradient>
        <radialGradient id={`sb${uid}`} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor={preset?.body ?? c} /><stop offset="1" stopColor={look.dark} /></radialGradient>
      </defs>
      <rect width="320" height="170" fill={`url(#ss${uid})`} />
      {stars.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={0.3 + r * 0.4} className={i % 7 === 0 ? "twinkle" : undefined} />)}
      {feature === "dawn" && <circle cx="250" cy="122" r="30" fill="#ffd79a" opacity=".5" />}
      {(feature === "craters" || feature === "rocks" || feature === "water" || feature === "dunes" || feature === "hex" || feature === "tower" || feature === "garden") && <circle cx={70 + R() * 180} cy={40 + R() * 20} r={14 + R() * 16} fill={`url(#sb${uid})`} opacity=".9" />}
      {feature === "storm" && [28, 20, 12, 5].map((r, i) => <ellipse key={r} cx="200" cy="58" rx={r * 1.7} ry={r} fill="none" stroke={c} strokeOpacity={0.25 + i * 0.15} strokeWidth="2" className="spin-slow" style={{ transformOrigin: "200px 58px" }} />)}
      {feature === "mirror" && <circle cx="160" cy="55" r="26" fill="#fff" opacity=".85" />}
      {feature === "waves" && [16, 30, 44, 58].map((r, i) => <path key={r} d={`M${160 - r * 2} ${100 - i * 6} Q160 ${70 - r} ${160 + r * 2} ${100 - i * 6}`} stroke={tint ?? "#d6a75c"} strokeOpacity={0.8 - i * 0.15} fill="none" className="art-wave" style={{ animationDelay: `${i * 0.3}s` }} />)}
      {feature === "relay" && (
        <g>
          <ellipse cx="160" cy="70" rx="110" ry="22" fill="none" stroke={tint ?? "#ffe3a0"} strokeOpacity=".5" strokeWidth="3" />
          <circle cx="160" cy="70" r="34" fill={`url(#sb${uid})`} />
          <path d="M50 70 A110 22 0 0 0 270 70" fill="none" stroke={tint ?? "#ffe3a0"} strokeOpacity=".9" strokeWidth="3" />
          {[0, 1, 2, 3, 4, 5].map((i) => <line key={i} x1={130 + i * 12} y1="48" x2={130 + i * 12} y2="92" stroke="#000" strokeOpacity=".25" />)}
        </g>
      )}
      {feature === "shards" && Array.from({ length: 7 }, (_, i) => <path key={i} d={`M${40 + i * 40} ${30 + (i % 3) * 18} l10 -14 l8 18 z`} fill="#d6a75c" opacity={0.35 + (i % 3) * 0.2} className="twinkle" style={{ animationDelay: `${i * 0.4}s` }} />)}
      <path d={`M0 ${130} L${hills} L320 125 L320 170 L0 170 Z`} fill={`url(#sg${uid})`} />
      {feature === "tower" && <path d="M196 128 L200 30 L204 128 Z" fill="#c8ccd2" opacity=".9" />}
      {feature === "hex" && Array.from({ length: 10 }, (_, i) => <path key={i} d={`M${i * 34} 150 l17 -9 l17 9 l-17 9 z`} fill="none" stroke={c} strokeOpacity=".4" />)}
      {feature === "water" && <><rect x="0" y="138" width="320" height="32" fill={c} opacity=".25" />{[0, 1, 2].map((i) => <line key={i} x1={40 + i * 90} y1={148 + i * 6} x2={90 + i * 90} y2={148 + i * 6} stroke={c} strokeOpacity=".7" className="twinkle" />)}</>}
      {feature === "dunes" && [0, 1, 2].map((i) => <path key={i} d={`M0 ${140 + i * 10} Q80 ${130 + i * 10} 160 ${140 + i * 10} T320 ${140 + i * 10}`} stroke={c} strokeOpacity=".45" fill="none" />)}
      {feature === "garden" && Array.from({ length: 7 }, (_, i) => <line key={i} x1="0" y1={140 + i * 4} x2="320" y2={136 + i * 4} stroke="#7fdc9a" strokeOpacity=".35" strokeDasharray="2 3" />)}
      {feature === "craters" && Array.from({ length: 5 }, () => [R() * 300, 140 + R() * 24, 8 + R() * 14] as const).map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx={r} ry={r / 3.5} fill="#000" opacity=".45" stroke="#ffffff22" />)}
      {feature === "rocks" && Array.from({ length: 12 }, () => [R() * 320, 20 + R() * 90, 1.5 + R() * 5] as const).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={c} opacity=".55" />)}
      {feature === "dishes" && [60, 120, 200, 260].map((x, i) => <g key={x} transform={`translate(${x} ${134 - (i % 2) * 4})`}><path d="M-12 0 A12 12 0 0 0 12 0 Z" fill="#cfd6df" opacity=".8" transform="rotate(-25)" /><line x1="0" y1="0" x2="0" y2="10" stroke="#cfd6df" /></g>)}
      {feature === "lights" && Array.from({ length: 30 }, () => [R() * 320, 136 + R() * 26] as const).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.1" fill="#ffd98a" className={i % 4 === 0 ? "twinkle" : undefined} />)}
    </svg>
  );
}
