// Three peoples who live between you and the Remnant (Plan 4, 3.1). Rule-based and seeded: no
// service, no cost, and a long absence replays the same way. This file holds who they are and how
// they move; what you can do with them is in diplomacy.ts.

import { rand } from "../missions";
import type { Cost, Stock } from "../config";
import { LANES, SYSTEM_COUNT } from "./config";
import type { FSave } from "./engine";
import { planetAt, sector, systemName } from "./sector";

export type FactionId = "combine" | "clans" | "drift";
export interface FactionDef { id: FactionId; name: string; who: string; goal: string; likes: string; dislikes: string; gift: Stock; giftBase: number; friendly: string }
export const FACTIONS: FactionDef[] = [
  { id: "combine", name: "Tessari Combine", who: "Traders. Everything has a price, and they know it.", goal: "Settle quiet worlds and keep the lanes open.", likes: "claiming planets, holding off raids", dislikes: "ransacking and plundering", gift: "minerals", giftBase: 400, friendly: "Market trades 2 for 1 instead of 4 for 1" },
  { id: "clans", name: "Korr Clans", who: "Warriors. They have fought the Remnant for generations.", goal: "Take worlds back from the Remnant, one by one.", likes: "beating the Remnant, destroying raids", dislikes: "lost landings", gift: "metals", giftBase: 600, friendly: "Warbands cost a third less" },
  { id: "drift", name: "The Drift", who: "Wanderers. No planet of their own, and they see everything.", goal: "Keep moving, keep watching, belong to nobody.", likes: "sabotage, copying archives, leaving planets untouched", dislikes: "plundering", gift: "data", giftBase: 120, friendly: "What they saw is free" },
];
export const factionDef = (id: FactionId) => FACTIONS.find((f) => f.id === id)!;

export interface FactionState { /** −100 to 100 */ trust: number; planets: string[]; /** when they accept the next gift, and when their service is available again */ giftAt: number; dealAt: number; gifts: number }
export interface FactionsState {
  metAt: number;
  nextTick: number;
  tick: number;
  /** The system where the Drift camps now. */
  camp: number;
  of: Record<FactionId, FactionState>;
}

export const FRIENDLY = 30;
export const COLD = -30;
export const TICK_H = 12;
export const MAX_FACTION_PLANETS = 3;

/** What your actions mean to them. */
export type Deed = "win" | "loss" | "plunder" | "ransack" | "archives" | "sabotage" | "leave" | "claim" | "raidHeld" | "raidBroken";
const FEELINGS: Record<Deed, Partial<Record<FactionId, number>>> = {
  win: { clans: 3 },
  loss: { clans: -2 },
  plunder: { combine: -2, drift: -4 },
  ransack: { combine: -5, drift: -8 },
  archives: { drift: 3 },
  sabotage: { drift: 4, clans: 1 },
  leave: { drift: 2 },
  claim: { combine: 4 },
  raidHeld: { combine: 2 },
  raidBroken: { combine: 3, clans: 3 },
};
export const clampTrust = (n: number) => Math.max(-100, Math.min(100, n));
export function react(s: FSave, deed: Deed) {
  if (!s.factions) return;
  for (const [id, d] of Object.entries(FEELINGS[deed]) as [FactionId, number][]) s.factions.of[id].trust = clampTrust(s.factions.of[id].trust + d);
}

export const trustOf = (s: FSave, id: FactionId) => s.factions?.of[id].trust ?? 0;
export const isFriendly = (s: FSave, id: FactionId) => trustOf(s, id) >= FRIENDLY;
export const isCold = (s: FSave, id: FactionId) => trustOf(s, id) <= COLD;
export const factionAt = (s: FSave, coord: string): FactionId | null => FACTIONS.find((f) => s.factions?.of[f.id].planets.includes(coord))?.id ?? null;
/** Systems where friends let your convoys pass. */
export const friendlySystems = (s: FSave) => FACTIONS.filter((f) => isFriendly(s, f.id)).flatMap((f) => (s.factions?.of[f.id].planets ?? []).map((c) => planetAt(s.seed, c)!.system));
export const friendHolds = (s: FSave, coord: string) => { const f = factionAt(s, coord); return !!f && isFriendly(s, f); };

const free = (s: FSave, coord: string) =>
  !s.colonies[coord] && !factionAt(s, coord) && s.path?.turning?.coord !== coord && !s.fleets.some((f) => f.coord === coord && f.phase !== "back" && f.phase !== "home");
/** Open planets they may settle or take. Never in your home system or The Bastion. */
const targets = (s: FSave, owner: "wild" | "remnant") => sector(s.seed).filter((p) => p.owner === owner && p.system > 1 && p.system < SYSTEM_COUNT && free(s, p.coord));
const pick = <T,>(list: T[], r: number) => list[Math.floor(r * list.length)] as T | undefined;

/** First contact: they get a home that nobody uses, so it never takes anything from you. */
export function meetFactions(s: FSave, at: number): FactionsState {
  const state = (planets: string[]): FactionState => ({ trust: 0, planets, giftAt: at, dealAt: at, gifts: 0 });
  const all = [...targets(s, "wild"), ...targets(s, "remnant")];
  const calm = all.filter((p) => p.system <= 4), far = targets(s, "remnant").filter((p) => p.system >= 4 && p.system <= 7);
  const a = calm[0] ?? all[0];
  const b = pick(far.filter((p) => p !== a), rand(s.seed + 31)) ?? all.find((p) => p !== a);
  return {
    metAt: at, nextTick: at + TICK_H * 3_600_000, tick: 0, camp: 2 + Math.floor(rand(s.seed + 37) * 4),
    of: { combine: state(a ? [a.coord] : []), clans: state(b ? [b.coord] : []), drift: state([]) },
  };
}

/** Half a day in the sector. Returns what you would hear about it. */
export function factionTick(s: FSave): string[] {
  const w = s.factions!, n = ++w.tick, news: string[] = [];
  const r = (k: number) => rand(s.seed + n * 389 + k * 71);
  w.nextTick += TICK_H * 3_600_000;
  const nameOf = (c: string) => planetAt(s.seed, c)!.name;
  if (n % 4 === 0 && w.of.combine.planets.length < MAX_FACTION_PLANETS) {
    const p = pick(targets(s, "wild"), r(1));
    if (p) { w.of.combine.planets.push(p.coord); news.push(`The Tessari Combine opened a trading post on ${p.name}.`); }
  }
  if (n % 3 === 0) {
    const mine = w.of.clans.planets, lost = mine.length > 1 && r(2) < 0.25 ? mine.pop()! : null;
    if (lost) news.push(`The Remnant drove the Korr Clans off ${nameOf(lost)}.`);
    else if (mine.length < MAX_FACTION_PLANETS) {
      const near = targets(s, "remnant").filter((p) => mine.some((c) => { const a = planetAt(s.seed, c)!.system; return a === p.system || LANES.some(([x, y]) => (x === a && y === p.system) || (y === a && x === p.system)); }));
      const p = pick(near, r(3));
      if (p && r(4) < 0.5) { mine.push(p.coord); news.push(`The Korr Clans took ${p.name} from the Remnant.`); }
      else if (p) news.push(`The Korr Clans attacked ${p.name} and were thrown back.`);
    }
  }
  if (n % 6 === 0) {
    const next = LANES.flatMap(([a, b]) => (a === w.camp ? [b] : b === w.camp ? [a] : [])).filter((x) => x > 1 && x < SYSTEM_COUNT);
    w.camp = pick(next, r(5)) ?? w.camp;
    news.push(`The Drift moved its camp to ${s.systemNames[w.camp] ?? systemName(w.camp)}.`);
  }
  return news;
}

export const giftCost = (s: FSave, id: FactionId): Cost => ({ [factionDef(id).gift]: Math.round(factionDef(id).giftBase * (1 + 0.35 * (s.factions?.of[id].gifts ?? 0))) });
