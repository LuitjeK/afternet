// The battle plan (Plan 6, 4.1). A defence scan shows how they stand. Every formation has one plan that breaks it
// and one it was made for. "Steady" does neither, so nobody has to think about it.

import { rand } from "../rand";
import type { Mods } from "./combat";
import type { FSave, Raid } from "./engine";

const H = 3_600_000;
export type TacticId = "steady" | "flank" | "siege" | "strike";
export type Formation = "wall" | "swarm" | "open";
export const FORMATIONS: Record<Formation, { name: string; text: string }> = {
  wall: { name: "Wall", text: "Everything they have faces one way." },
  swarm: { name: "Swarm", text: "Their ships hang in front, waiting to close around you." },
  open: { name: "Open ring", text: "Spread wide, with gaps between the guns." },
};
export const TACTICS: { id: TacticId; name: string; text: string; beats?: Formation; fears?: Formation }[] = [
  { id: "steady", name: "Steady", text: "No plan. Nothing gained, nothing risked." },
  { id: "flank", name: "Flank", text: "Around the side, where they aren't looking.", beats: "wall", fears: "swarm" },
  { id: "siege", name: "Siege", text: "Keep your distance and let them come.", beats: "swarm", fears: "open" },
  { id: "strike", name: "Quick strike", text: "Straight through, before they close the gaps.", beats: "open", fears: "wall" },
];
export const tacticDef = (id: TacticId) => TACTICS.find((t) => t.id === id)!;
export const RIGHT = { attack: 0.25, hull: 0.15 };
export const WRONG = { attack: -0.2, hull: -0.1 };

const KINDS: Formation[] = ["wall", "swarm", "open"];
/** They change it every two days. */
export const FORMATION_H = 48;
const turn = (s: FSave, at: number) => Math.floor((at - s.createdAt) / (FORMATION_H * H));
export function formationAt(s: FSave, coord: string, at: number): Formation {
  const [, sys, slot] = coord.split(":").map(Number);
  return KINDS[Math.floor(rand(s.seed + sys * 4801 + slot * 577 + turn(s, at) * 139) * 3)];
}
export const raidFormation = (r: Raid): Formation => KINDS[Math.floor(rand(r.seed * 3 + 11) * 3)];
export const RING_FORMATION: Formation[] = ["wall", "open", "swarm"];

/** How they stand as far as you know: only from a defence scan, and only until they change it. */
export function knownFormation(s: FSave, coord: string, now: number): Formation | null {
  const d = s.intel[coord]?.defence;
  return d && turn(s, d.at) === turn(s, now) ? formationAt(s, coord, now) : null;
}

export type Fit = "right" | "wrong" | "even";
export const fitOf = (id: TacticId | undefined, f: Formation): Fit => { const t = tacticDef(id ?? "steady"); return t.beats === f ? "right" : t.fears === f ? "wrong" : "even"; };
/** One sentence for the report, so you know what your plan did. */
export function planLine(id: TacticId | undefined, f: Formation): string {
  const fit = fitOf(id, f), as = f === "open" ? "an open ring" : `a ${f}`;
  return fit === "even" ? "" : fit === "right" ? ` They stood as ${as}, and your ${tacticDef(id!).name.toLowerCase()} broke it.` : ` They stood as ${as}: your ${tacticDef(id!).name.toLowerCase()} ran right into it.`;
}
/** `sharp` makes a right plan count for more (a captain's trait). */
export function withTactic(m: Mods, id: TacticId | undefined, f: Formation, sharp = 1): Mods {
  const fit = fitOf(id, f);
  if (fit === "even") return m;
  const b = fit === "right" ? { attack: RIGHT.attack * sharp, hull: RIGHT.hull * sharp } : WRONG;
  return { ...m, attack: m.attack * (1 + b.attack), hull: m.hull * (1 + b.hull) };
}
