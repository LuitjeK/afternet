"use client";

// Procedural planet drawings (1.3): every body gets its own look from its kind and id. No image files.

import { useId } from "react";
import type { RoleId } from "@/game/frontier/config";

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

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function PlanetArt({ kind, id, size = 120, hidden = false, role, level = 1, lost = false, tone = "#55c7b0" }: { kind: string; id: string; size?: number; hidden?: boolean; /** what a colony does, drawn on and around it */ role?: RoleId; level?: number; /** occupied by the Remnant */ lost?: boolean; /** the colour of whoever holds it */ tone?: string }) {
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
      {role && <RoleMarks role={role} level={level} tone={lost ? "#e2503f" : tone} />}
      {lost && <circle cx="60" cy="60" r="36" fill="#e2503f" fillOpacity=".3" />}
    </svg>
  );
}

/** What a colony does, visible from space (Plan 5, 6.2). Every level adds something. */
function RoleMarks({ role, level, tone }: { role: RoleId; level: number; tone: string }) {
  /** Something standing on the edge of the planet, at an angle (0 is up). */
  const spots = (n: number, step: number) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);
  const lights = Array.from({ length: 3 + level * 3 }, (_, i) => [60 + Math.cos(i * 2.4) * (8 + (i * 7) % 24), 62 + Math.sin(i * 2.4) * (6 + (i * 5) % 22)] as const);
  return (
    <g>
      <circle cx="60" cy="60" r="38.5" fill="none" stroke={tone} strokeWidth="2.5" strokeOpacity=".85" />
      {lights.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.4" fill="#ffe3a0" />)}
      {role === "mine" && spots(1 + level, 24).map((a) => <path key={a} d="M54 24L60 8L66 24M56.5 17H63.5" fill="none" stroke={tone} strokeWidth="3" strokeLinejoin="round" transform={`rotate(${a} 60 60)`} />)}
      {role === "yard" && <g transform="rotate(-18 60 60)"><ellipse cx="60" cy="60" rx="56" ry="15" fill="none" stroke={tone} strokeWidth="3" strokeDasharray="14 5" />{spots(level, 20).map((a) => <rect key={a} x={56 + a} y="70" width="8" height="8" fill={tone} />)}</g>}
      {role === "fortress" && <g><path d="M60 5L108 32V88L60 115L12 88V32Z" fill={tone} fillOpacity=".08" stroke={tone} strokeWidth="2.5" />{spots(1 + level, 30).map((a) => <path key={a} d="M55 23H65L62 12H58Z" fill={tone} transform={`rotate(${a} 60 60)`} />)}</g>}
      {role === "listening" && <g fill="none" stroke={tone} strokeLinecap="round"><path d="M60 23V16M50 9A12 12 0 0 0 70 9Z" strokeWidth="3" fill={tone} fillOpacity=".4" />{Array.from({ length: level }, (_, i) => <path key={i} d={`M${38 - i * 5} ${14 - i * 3}Q${28 - i * 5} ${28 - i} ${24 - i * 4} ${42 + i}M${82 + i * 5} ${14 - i * 3}Q${92 + i * 5} ${28 - i} ${96 + i * 4} ${42 + i}`} strokeWidth="2" strokeOpacity={0.9 - i * 0.15} />)}</g>}
      {role === "archive" && spots(1 + level, 26).map((a) => <path key={a} d="M60 4L66 13L60 22L54 13Z" fill={tone} transform={`rotate(${a} 60 60)`} />)}
    </g>
  );
}
