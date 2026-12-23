"use client";

// Your base as a place: every building stands there, grows with its level and shows it is being worked on (Plan 5, 6.1).

import type { ReactNode } from "react";
import { rand } from "@/game/rand";
import { ALL_FBUILDINGS } from "@/game/frontier/config";
import type { RaceId } from "@/game/frontier/races";
import { usePhone } from "../ui";
import { PEOPLE_COLOR, ShipShape } from "./ships";
import { useFrontier } from "./state";

const DARK = "#1a2233", STEEL = "#34425a", LIGHT = "#ffe3a0";

/** A block of housing or halls, in the building style of your people. Stands on y = 0. */
function Tower({ race, w, h, x = 0, seed = 1 }: { race: RaceId; w: number; h: number; x?: number; seed?: number }) {
  const c = PEOPLE_COLOR[race], l = x - w / 2, r = x + w / 2;
  const d = race === "hearthborn" ? `M${l} 0V${-h * 0.82}L${x} ${-h}L${r} ${-h * 0.82}V0Z`
    : race === "vael" ? `M${l} 0Q${x - w * 0.12} ${-h * 0.45} ${x} ${-h * 1.12}Q${x + w * 0.12} ${-h * 0.45} ${r} 0Z`
    : `M${l + w * 0.12} 0L${l} ${-h * 0.55}L${x - w * 0.1} ${-h}L${r} ${-h * 0.7}L${r - w * 0.12} 0Z`;
  const rows = Math.floor(h / 9);
  return (
    <g>
      <path d={d} fill={STEEL} stroke={c} strokeWidth="1.2" strokeOpacity=".8" strokeLinejoin="round" />
      {race === "ixen" && <path d={`M${x - w * 0.1} ${-h}L${x} 0`} stroke={c} strokeOpacity=".4" />}
      {Array.from({ length: rows }, (_, i) => rand(seed * 31 + i) > 0.3 && <rect key={i} x={x - (race === "vael" ? 1 : w * 0.2)} y={-6 - i * 9 * (race === "vael" ? 0.8 : 0.72)} width={race === "vael" ? 2 : Math.max(2, w * 0.4)} height="2" fill={LIGHT} opacity=".85" />)}
    </g>
  );
}

function Shape({ id, lvl, race }: { id: string; lvl: number; race: RaceId }) {
  const c = PEOPLE_COLOR[race], k = Math.min(10, lvl), n = (per: number) => Array.from({ length: Math.max(1, Math.ceil(k / per)) }, (_, i) => i);
  switch (id) {
    case "metal_extractor": return <g>{n(4).map((i) => <g key={i} transform={`translate(${(i - 1) * 15 + 6} 0)`}><path d={`M-7 0L0 ${-20 - k * 2.4}L7 0M-4.5 ${-9 - k * 0.6}H4.5`} fill="none" stroke="#c9b18a" strokeWidth="2.2" /><circle cx="0" cy={-20 - k * 2.4} r="3" fill={DARK} stroke="#c9b18a" strokeWidth="1.6" /></g>)}<path d="M-20 0Q-14 -8 -6 0Z" fill="#6b5236" /></g>;
    case "mineral_refinery": return <g>{n(3).map((i) => <g key={i}><rect x={-20 + i * 12} y={-14 - k * 1.8 - (i % 2) * 5} width="9" height={14 + k * 1.8 + (i % 2) * 5} rx="4" fill={STEEL} stroke="#7796c8" strokeWidth="1.2" /></g>)}<circle cx="-15" cy={-20 - k * 1.8} r="4" fill="#9fb4cc" className="smoke" /></g>;
    case "solar_array": return <g>{n(2).map((i) => <path key={i} d={`M${-22 + i * 9} 0L${-14 + i * 9} ${-13 - (i % 2) * 5}H${-6 + i * 9}L${-14 + i * 9} 0Z`} fill="#28508f" stroke="#8fc0ff" strokeWidth="1" />)}</g>;
    case "data_uplink": return <g><path d={`M0 0V${-22 - k * 3.4}M-6 0L0 -14L6 0`} fill="none" stroke="#9fb4cc" strokeWidth="2.2" />{n(3).map((i) => <path key={i} d={`M${-6 - i} ${-14 - i * 9}H${6 + i}`} stroke="#9fb4cc" strokeWidth="1.4" />)}<circle cx="0" cy={-24 - k * 3.4} r="2.6" fill="#d6a75c" className="twinkle" /></g>;
    case "storage_depot": return <g>{n(2).map((i) => <path key={i} d={`M${-22 + (i % 3) * 14} ${-Math.floor(i / 3) * 11}v-10h12v10z`} fill={STEEL} stroke="#8d97a6" strokeWidth="1.2" />)}</g>;
    case "shipyard": return <g><path d={`M${-22 - k} 0V${-22 - k * 2}H${22 + k}V0`} fill="none" stroke={c} strokeWidth="3" /><path d={`M${-22 - k} ${-22 - k * 2}L0 ${-30 - k * 2}L${22 + k} ${-22 - k * 2}`} fill={DARK} stroke={c} strokeWidth="2" /><g transform={`translate(0 -9) scale(${(0.8 + k * 0.05).toFixed(2)})`}><ShipShape unit="striker" people={race} /></g></g>;
    case "research_lab": return <g><path d={`M${-13 - k * 2} 0A${13 + k * 2} ${13 + k * 2.6} 0 0 1 ${13 + k * 2} 0Z`} fill="#3a2f66" stroke="#b9a2ff" strokeWidth="1.6" /><path d={`M0 ${-13 - k * 2.6}v-9M${-7 - k} 0V${-8 - k}M${7 + k} 0V${-8 - k}`} stroke="#b9a2ff" strokeWidth="1.6" /><circle cx="0" cy={-24 - k * 2.6} r="2.5" fill="#e3d8ff" className="twinkle" /></g>;
    case "scanner_array": return <g>{n(2).map((i) => <g key={i} transform={`translate(${(i - 1) * 17 + 8} ${-10 - k}) rotate(-28)`}><path d="M-10 0A10 10 0 0 0 10 0Z" fill="#cfd6df" /><path d="M0 0V-8" stroke="#cfd6df" strokeWidth="1.4" /></g>)}{n(2).map((i) => <path key={i} d={`M${(i - 1) * 17 + 8} 0V${-6 - k}`} stroke="#8d97a6" strokeWidth="2.4" />)}</g>;
    case "gun_platform": return <g>{n(3).map((i) => <g key={i} transform={`translate(${(i - 1) * 16 + 4} ${-7 - (i % 2) * 7}) scale(.72)`}><ShipShape unit="turret" people={race} /></g>)}</g>;
    default: return <g><path d={`M-7 0V${-12 - k * 2}H7V0Z`} fill={STEEL} stroke="#7fe0ff" strokeWidth="1.3" /><circle cx="0" cy={-17 - k * 2} r={4 + k * 0.6} fill="#7fe0ff" className="twinkle" /></g>;
  }
}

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
    if (!id) return <g key="town" transform={`translate(${x} ${y}) scale(${k})`}>{Array.from({ length: 3 + Math.floor(all / 9) }, (_, i) => i).reverse().map((i) => <Tower key={i} race={race} seed={i + 1} w={13 - Math.min(4, i * 0.5)} h={Math.max(18, 34 + all * 0.75 - i * 9 - (i % 2) * 6)} x={(i % 2 ? 1 : -1) * Math.ceil(i / 2) * 9.5} />)}</g>;
    return (
      <g key={id} transform={`translate(${x} ${y})`} className={`plot ${picked === id ? "on" : ""}`} role="button" tabIndex={0} aria-pressed={picked === id} aria-label={`${nameOf(id)}, level ${lvl}${ready.has(id) ? ", can be upgraded now" : ""}`} onClick={() => onPick(id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(id); } }}>
        <rect x={phone ? -33 : -44} y={phone ? -HIT : -110} width={phone ? 66 : 88} height={phone ? HIT + 30 : 168} rx="10" className="plot-hit" />
        <g transform={`scale(${k})`}>
        {lvl > 0 ? <Shape id={id} lvl={lvl} race={race} /> : <path d="M-18 0H18M-14 0V-4M0 0V-4M14 0V-4" stroke="#ffffff30" strokeWidth="1.4" strokeDasharray="3 3" />}
        {busy.has(id) && <g stroke="#ffd98a" strokeWidth="1.8" fill="none"><path d="M24 0V-46H-6M-2 -46V-34" /><circle cx="24" cy="-49" r="2.4" fill="#ffd98a" className="twinkle" /></g>}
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
        <linearGradient id="bs-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a2740" /><stop offset="1" stopColor="#0d0c1a" /></linearGradient>
      </defs>
      <rect width={w} height={h} fill="#0c0920" />
      <rect width={w} height={h} fill="url(#bs-sky)" />
      {Array.from({ length: phone ? 50 : 110 }, (_, i) => <circle key={i} cx={(rand(i * 5 + 1) * w).toFixed(0)} cy={(rand(i * 5 + 2) * h * 0.6).toFixed(0)} r={[0.6, 0.9, 1.3][i % 3]} fill="#fff" opacity=".6" className={i % 8 === 0 ? "twinkle" : undefined} />)}
      <circle cx={w * 0.86} cy={h * 0.24} r={h * 0.13} fill="url(#bs-moon)" />
      <path d={`M0 ${ground - (phone ? 110 : 30)}${Array.from({ length: 13 }, (_, i) => `L${(i * w) / 12} ${(ground - (phone ? 116 : 34) - rand(i + 70) * 34).toFixed(0)}`).join("")}V${h}H0Z`} fill="#17143a" />
      <path d={`M0 ${ground - (phone ? 108 : 6)}Q${w / 2} ${ground - (phone ? 120 : 18)} ${w} ${ground - (phone ? 108 : 6)}V${h}H0Z`} fill="url(#bs-soil)" />
      {ids.map(place)}
      {shield > 0 && <path d={`M${w * 0.02} ${h}A${w * 0.48} ${h * 0.92} 0 0 1 ${w * 0.98} ${h}`} fill="#7fe0ff" fillOpacity=".04" stroke="#7fe0ff" strokeOpacity={0.15 + shield * 0.1} strokeWidth="2" pointerEvents="none" />}
      {(["escort", "striker", "lander"] as const).map((u, i) => g.save.ships[u] > 0 && <g key={u} className="hover" pointerEvents="none" style={{ animationDelay: `${-i * 1.7}s` }}><g transform={`translate(${w * (0.14 + i * (phone ? 0.2 : 0.09))} ${h * (0.2 + (i % 2) * 0.09)}) scale(${phone ? 0.8 : 1})`}><ShipShape unit={u} people={race} /></g></g>)}
    </svg>
  );
}
