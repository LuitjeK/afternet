// How you attack. The approach (Storm, Siege or Precision) is what you want to win and what you pay for it. How they
// stand (the formation, from a defence scan) shifts those prices, but never points at one right answer.

import { rand } from "../rand";
import type { Mods } from "./combat";
import type { FSave, Raid } from "./engine";

const H = 3_600_000;
export type ApproachId = "storm" | "siege" | "precision";
export type Formation = "wall" | "swarm" | "open";

export interface Approach {
  id: ApproachId; name: string; text: string;
  /** Your guns and armour in the fight. */
  attack: number; hull: number;
  /** After a landing: what is left to take, the price of the outpost, the hours you hold the planet, and the chance that they strike back. */
  loot: number; outpost: number; hold: number; strike: number;
  /** Hours around the planet before the fight, how much likelier a call for help gets meanwhile, and the Heat of the fight. */
  wait: number; help: number; heat: number;
}
const PLAIN = { attack: 1, hull: 1, loot: 1, outpost: 1, hold: 1, strike: 1, wait: 0, help: 1, heat: 1 };
export const APPROACHES: Approach[] = [
  { ...PLAIN, id: "storm", name: "Storm", text: "Everything at once. Wins with fewer ships and is over quickly, but breaks half of what you came for.", attack: 1.5, hull: 0.85, loot: 0.5, outpost: 1.5, hold: 0.5, strike: 0.5 },
  { ...PLAIN, id: "siege", name: "Siege", text: "Surround them and wear them down. Saves the most ships, but takes half a day, and they get time to call for help.", attack: 0.9, hull: 1.4, wait: 12, help: 2.2, heat: 2 },
  { ...PLAIN, id: "precision", name: "Precision", text: "Hit only what shoots. Everything else is yours in one piece, but you need a larger fleet.", attack: 0.9, hull: 0.95, loot: 1.5 },
];
export const approachDef = (id: ApproachId) => APPROACHES.find((a) => a.id === id)!;
/** The level a planet starts at when you took it with Precision. */
export const PRECISE_LEVEL = 2;
/** An approach as this captain flies it. A tactician halves what it costs, never what it gives. */
export function approachOf(id: ApproachId | undefined, soft = false): Omit<Approach, "id" | "name" | "text"> {
  if (!id) return PLAIN;
  const a = approachDef(id);
  if (!soft) return a;
  const up = (x: number) => (x < 1 ? (1 + x) / 2 : x), down = (x: number) => (x > 1 ? (1 + x) / 2 : x);
  return { ...a, attack: up(a.attack), hull: up(a.hull), loot: up(a.loot), outpost: down(a.outpost), wait: a.wait / 2, help: down(a.help), heat: down(a.heat) };
}

export interface FormationDef {
  name: string; good: string; bad: string;
  attack: number; hull: number;
  /** After a landing: the loot that is left, a counterattack that never or always comes, its size, and extra Heat. */
  loot: number; strikes?: number; strikeSize: number; heat: number;
  /** The same formation when it is a raid, or a ring of The Bastion. */
  raid: { hull: number; salvage: number; good: string; bad: string };
  ring: { repair: number; good: string; bad: string };
}
export const FORMATIONS: Record<Formation, FormationDef> = {
  wall: {
    name: "Wall", good: "All of them stand in front, so nobody is left to strike back later.", bad: "Their fire is 25% heavier.",
    attack: 1.25, hull: 1, loot: 1, strikes: 0, strikeSize: 1, heat: 0,
    raid: { hull: 1, salvage: 1.5, good: "Their supplies fly in the middle: 50% more to salvage.", bad: "Their fire is 25% heavier." },
    ring: { repair: 0.5, good: "Everybody is up front, so they repair half as fast.", bad: "Their fire is 25% heavier." },
  },
  swarm: {
    name: "Swarm", good: "Their fire is 20% lighter: they come at you a few at a time.", bad: "The swarm scatters and comes back larger while you hold the planet.",
    attack: 0.8, hull: 1, loot: 1, strikes: 1, strikeSize: 1.4, heat: 0,
    raid: { hull: 1.15, salvage: 1, good: "Their fire is 20% lighter: they come at you a few at a time.", bad: "They are hard to hit: they take 15% more damage before they break." },
    ring: { repair: 1.5, good: "Their fire is 20% lighter: they come at you a few at a time.", bad: "They fill every hole at once, and repair half as fast again." },
  },
  open: {
    name: "Open ring", good: "Weak: they hit less hard and break sooner.", bad: "Cargo ships flee through the gaps with 40% of the loot, and tell the others (Heat +1).",
    attack: 0.85, hull: 0.85, loot: 0.6, strikeSize: 1, heat: 1,
    raid: { hull: 0.85, salvage: 0.6, good: "Weak: they hit less hard and break sooner.", bad: "Their supplies flee through the gaps: 40% less to salvage." },
    ring: { repair: 1.5, good: "Weak: they hit less hard and break sooner.", bad: "Help comes in through the gaps: they repair half as fast again." },
  },
};
/** Their side of a fight, when you came with a plan. Without one nothing changes. */
export function stands(m: Mods, id: ApproachId | undefined, f: Formation, where: "world" | "raid" | "ring" = "world"): Mods {
  if (!id) return m;
  const d = FORMATIONS[f];
  return { ...m, attack: m.attack * d.attack, hull: m.hull * (where === "raid" ? d.raid.hull : d.hull) };
}

/** Turn around once this part of the fleet is gone. */
export const RETREAT_AT = 0.4;
/** Against a raid: a Siege that doesn't stop it still holds it up, and Precision leaves more to salvage. */
export const RAID_SALVAGE: Record<ApproachId, number> = { storm: 0.5, siege: 1, precision: 3 };
/** At The Bastion: hours until the next ring opens, and the part of that ring Precision has already taken out. */
export const RING_PAUSE: Record<ApproachId, number> = { storm: 20, siege: 36, precision: 36 };
export const RING_HEADSTART = 0.15;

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

/** One sentence for the report, so you know what your approach did. */
export const planLine = (id: ApproachId | undefined, f: Formation) => (id ? ` You came with ${id === "precision" ? "precision" : `a ${id}`}, and they stood as ${f === "open" ? "an open ring" : `a ${f}`}.` : "");

// Fleets that left before the approaches existed keep the plan they flew with. Nothing new gets one.
export type OldPlan = "steady" | "flank" | "siege" | "strike";
const OLD: Partial<Record<OldPlan, { beats: Formation; fears: Formation }>> = { flank: { beats: "wall", fears: "swarm" }, siege: { beats: "swarm", fears: "open" }, strike: { beats: "open", fears: "wall" } };
export function withOldPlan(m: Mods, id: OldPlan | undefined, f: Formation): Mods {
  const o = id && OLD[id];
  return !o || (o.beats !== f && o.fears !== f) ? m : { ...m, attack: m.attack * (o.beats === f ? 1.25 : 0.8), hull: m.hull * (o.beats === f ? 1.15 : 0.9) };
}
