"use client";

// Your base as a place: every building stands there, grows with its level and shows it is being worked on (Plan 5, 6.1).

import type { ReactNode } from "react";
import { rand } from "@/game/rand";
import { ALL_FBUILDINGS } from "@/game/frontier/config";
import { usePhone } from "../ui";
import { Building, Town } from "./buildings";
import { PEOPLE_COLOR, ShipShape } from "./ships";
import { useFrontier } from "./state";

const ORDER = ["gun_platform", "solar_array", "metal_extractor", "mineral_refinery", "shipyard", "", "research_lab", "scanner_array", "storage_depot", "data_uplink", "shield_generator"];
const nameOf = (id: string) => ALL_FBUILDINGS.find((b) => b.id === id)?.name ?? id;

const HIT = 62;
/** Tap a building to work on it. `ready` lists what you can order this minute. */
export function BaseScene({ picked, onPick, ready }: { picked: string; onPick: (id: string) => void; ready: Set<string> }) {
  const g = useFrontier();
  const phone = usePhone();
  const { race } = g.save, c = PEOPLE_COLOR[race];
  // On a phone the same buildings stand in two rows.
  const w = phone ? 420 : 1000, h = phone ? 320 : 310, ground = h - (phone ? 52 : 74);
  const busy = new Set(g.queue("building").filter((q) => q.startedAt <= g.now).map((q) => q.target));
  const all = ORDER.reduce((a, id) => a + (g.levels[id] ?? 0), 0);
  const back = ["solar_array", "mineral_refinery", "scanner_array", "data_uplink", "storage_depot"];
  const spot = (id: string): [number, number, number] => {
    if (!phone) return [w * ((ORDER.indexOf(id) + 0.5) / ORDER.length), ground, 1.25];
    const row = back.includes(id) ? back : ORDER.filter((x) => !back.includes(x)), i = row.indexOf(id);
    return row === back ? [42 + i * 82 + (i > 1 ? 14 : 0), ground - 104, 0.9] : [38 + i * 69, ground + 14, 0.95];
  };
  const place = (id: string): ReactNode => {
    const [x, y, k] = spot(id), lvl = g.levels[id] ?? 0;
    if (!id) return <g key="town" transform={`translate(${x} ${y}) scale(${k})`}><Town race={race} all={all} /></g>;
    return (
      <g key={id} transform={`translate(${x} ${y})`} className={`plot ${picked === id ? "on" : ""}`} role="button" tabIndex={0} aria-pressed={picked === id} aria-label={`${nameOf(id)}, level ${lvl}${ready.has(id) ? ", can be upgraded now" : ""}`} onClick={() => onPick(id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(id); } }}>
        <rect x={phone ? -33 : -44} y={phone ? -HIT : -110} width={phone ? 66 : 88} height={phone ? HIT + 30 : 168} rx="10" className="plot-hit" />
        <g transform={`scale(${k})`}>
        {lvl > 0 ? <Building id={id} lvl={lvl} race={race} /> : <><g opacity=".2"><Building id={id} lvl={1} race={race} /></g><path d="M-31 2V-3M31 2V-3M-31 2H31" stroke="#ffffff70" strokeWidth="1.2" strokeDasharray="3 3" fill="none" /></>}
        {busy.has(id) && <g stroke="#ffd98a" strokeWidth="1.8" fill="none"><path d="M33 0V-58H-4M0 -58V-46M27 -58L33 -51M29.6 0H36.4" /><path d="M33 0V-58" stroke="#0a0e1a" strokeWidth=".7" strokeDasharray="3 3" /><path d="M-4 -46H4V-41H-4Z" fill="#a8783f" strokeWidth="1" /><circle cx="33" cy="-61" r="2.4" fill="#ffd98a" className="twinkle" /></g>}
        </g>
        {!phone && nameOf(id).split(" ").map((word, i) => <text key={word} y={18 + i * 13} className="plot-name">{word}</text>)}
        <g transform={`translate(0 ${phone ? 15 : 46})`} className={`plot-level ${ready.has(id) ? "ready" : ""}`}><rect x={ready.has(id) ? -19 : -13} y="-9" width={ready.has(id) ? 38 : 26} height="18" rx="9" /><text x={ready.has(id) ? -6 : 0} y="4.5">{lvl}</text>{ready.has(id) && <path d="M9 4V-4M5 -0.5L9 -4.5L13 -0.5" />}</g>
      </g>
    );
  };
  const shield = g.levels.shield_generator ?? 0;
  const ids = phone ? [...back, ...ORDER.filter((x) => !back.includes(x))] : ORDER;
  return (
    <svg className="base-scene" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={`${g.save.homeName}. Pick a building.`}>
      <defs>
        <linearGradient id="bs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0c0920" /><stop offset=".6" stopColor="#1d1a45" /><stop offset="1" stopColor={c} stopOpacity=".55" /></linearGradient>
        <radialGradient id="bs-moon" cx=".32" cy=".3" r=".8"><stop offset="0" stopColor="#fff" /><stop offset=".25" stopColor={c} /><stop offset="1" stopColor="#0a0a18" /></radialGradient>
        <linearGradient id="bs-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c2760" /><stop offset=".5" stopColor="#17143a" /></linearGradient>
        <linearGradient id="bs-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a2740" /><stop offset="1" stopColor="#0d0c1a" /></linearGradient>
      </defs>
      <rect width={w} height={h} fill="#0c0920" />
      <rect width={w} height={h} fill="url(#bs-sky)" />
      {Array.from({ length: phone ? 50 : 110 }, (_, i) => <circle key={i} cx={(rand(i * 5 + 1) * w).toFixed(0)} cy={(rand(i * 5 + 2) * h * 0.6).toFixed(0)} r={[0.6, 0.9, 1.3][i % 3]} fill="#fff" opacity=".6" className={i % 8 === 0 ? "twinkle" : undefined} />)}
      <circle cx={w * 0.86} cy={h * 0.24} r={h * 0.13} fill="url(#bs-moon)" />
      <path d={`M0 ${ground - (phone ? 110 : 30)}${Array.from({ length: 13 }, (_, i) => `L${(i * w) / 12} ${(ground - (phone ? 116 : 34) - rand(i + 70) * 34).toFixed(0)}`).join("")}V${h}H0Z`} fill="url(#bs-far)" />
      <path d={`M0 ${ground - (phone ? 106 : 10)}${Array.from({ length: 21 }, (_, i) => `L${(i * w) / 20} ${(ground - (phone ? 108 : 14) - rand(i + 170) * 16).toFixed(0)}`).join("")}V${h}H0Z`} fill="#141131" />
      <path d={`M0 ${ground - (phone ? 108 : 6)}Q${w / 2} ${ground - (phone ? 120 : 18)} ${w} ${ground - (phone ? 108 : 6)}V${h}H0Z`} fill="url(#bs-soil)" />
      {Array.from({ length: phone ? 9 : 16 }, (_, i) => { const x = rand(i * 9 + 3) * w, y = ground + (phone ? -92 : 14) + rand(i * 9 + 4) * (phone ? 130 : 52), q = 7 + rand(i * 9 + 5) * 15; return <g key={i} opacity=".55"><ellipse cx={x} cy={y} rx={q} ry={q * 0.22} fill="#0b0a18" /><path d={`M${x - q} ${y}A${q} ${q * 0.22} 0 0 0 ${x + q} ${y}`} fill="none" stroke="#6b6796" strokeWidth=".8" /></g>; })}
      {(phone ? [ground - 98, ground + 20] : [ground + 5]).map((y) => <g key={y}><path d={`M0 ${y}H${w}`} stroke="#0b0a18" strokeWidth="5" strokeOpacity=".7" /><path d={`M0 ${y}H${w}`} stroke="#ffe3a0" strokeWidth="1" strokeOpacity=".5" strokeDasharray="2 14" /></g>)}
      {ids.map(place)}
      {shield > 0 && <path d={`M${w * 0.02} ${h}A${w * 0.48} ${h * 0.92} 0 0 1 ${w * 0.98} ${h}`} fill="#7fe0ff" fillOpacity=".04" stroke="#7fe0ff" strokeOpacity={0.15 + shield * 0.1} strokeWidth="2" pointerEvents="none" />}
      {(["escort", "striker", "lander"] as const).map((u, i) => g.save.ships[u] > 0 && <g key={u} className="hover" pointerEvents="none" style={{ animationDelay: `${-i * 1.7}s` }}><g transform={`translate(${w * (0.14 + i * (phone ? 0.22 : 0.11))} ${h * (0.2 + (i % 2) * 0.09)}) scale(${phone ? 0.95 : 1.3})`}><ShipShape unit={u} people={race} /></g></g>)}
    </svg>
  );
}
