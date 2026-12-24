// Three peoples who live between you and the Remnant (Plan 4, 3.1). Rule-based and seeded: no
// service, no cost, and a long absence replays the same way. This file holds who they are and how
// they move; what you can do with them is in diplomacy.ts.

import { othersAt } from "./rivals";
import { rand } from "../rand";
import type { Cost, Stock } from "../config";
import { LANES, SYSTEM_COUNT } from "./config";
import type { FSave } from "./engine";
import type { FactionWar, Flight, Life } from "./neighbours";
import type { Ask } from "./promises";
import { FIRST_TRUST, raceDef } from "./races";
import { worlds } from "./front";
import { featureAt } from "./kinds";
import { planetAt, systemName } from "./sector";

export type FactionId = "combine" | "clans" | "drift";
export interface FactionDef { id: FactionId; name: string; who: string; goal: string; likes: string; dislikes: string; gift: Stock; giftBase: number; friendly: string; ally: string }
export const FACTIONS: FactionDef[] = [
  { id: "combine", name: "Tessari Combine", who: "Traders. Everything has a price, and they know it.", goal: "Settle quiet worlds and keep the lanes open.", likes: "claiming planets, holding off raids", dislikes: "ransacking and plundering", gift: "minerals", giftBase: 400, friendly: "Market trades 2 for 1 instead of 3 for 1", ally: "Pays back half of what raiders steal" },
  { id: "clans", name: "Korr Clans", who: "Warriors. They have fought the Remnant for generations.", goal: "Take worlds back from the Remnant, one by one.", likes: "beating the Remnant, destroying raids", dislikes: "lost landings", gift: "metals", giftBase: 600, friendly: "Warbands cost a third less", ally: "Destroys more of every raid than the others can" },
  { id: "drift", name: "The Drift", who: "Wanderers. No planet of their own, and they see everything.", goal: "Keep moving, keep watching, belong to nobody.", likes: "sabotage, copying archives, leaving planets untouched", dislikes: "plundering", gift: "data", giftBase: 120, friendly: "What they saw is free", ally: "Raids are seen 4 h earlier, and shared scans are complete" },
];
export const factionDef = (id: FactionId) => FACTIONS.find((f) => f.id === id)!;

export interface FactionState { /** −100 to 100 */ trust: number; planets: string[]; /** when they accept the next gift, and when their service is available again */ giftAt: number; dealAt: number; gifts: number; /** promises */ kept?: number; broken?: number; /** when they can fly along again */ jointAt?: number; /** strength and needs (neighbours.ts) */ life?: Life }
export interface FactionsState {
  metAt: number;
  nextTick: number;
  tick: number;
  /** The system where the Drift camps now. */
  camp: number;
  of: Record<FactionId, FactionState>;
  // v7
  /** Your one ally, and since when. */
  ally: { id: FactionId; since: number } | null;
  /** Factions whose alliance you broke. They never trust you again. */
  betrayed: FactionId[];
  // v8
  /** What each faction asks of you, or what you promised it. */
  asks: Partial<Record<FactionId, Ask>>;
  // Plan 7 (neighbours.ts): a war between two of them, and friends on their way to you.
  war?: FactionWar | null;
  warTick?: number;
  flights?: Flight[];
}

export const FRIENDLY = 30;
export const COLD = -30;
export const TICK_H = 12;
/** An alliance needs this much trust, and your ally walks away below the second number. */
export const ALLY_AT = 50;
export const ALLY_LEAVES = 20;
/** The part of every raid your ally destroys on the way. */
export const ALLY_HELP: Record<FactionId, number> = { combine: 0.2, clans: 0.35, drift: 0.2 };
export const DRIFT_WARNING_H = 4;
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
  for (const [id, d] of Object.entries(FEELINGS[deed]) as [FactionId, number][]) shiftTrust(s, id, d);
}
/** Every change of trust goes through here: a faction you betrayed stays at the bottom. */
export function shiftTrust(s: FSave, id: FactionId, n: number) {
  const f = s.factions!.of[id];
  f.trust = isBetrayed(s, id) ? -100 : clampTrust(f.trust + n);
}
export const isBetrayed = (s: FSave, id: FactionId) => !!s.factions?.betrayed.includes(id);
export const isAlly = (s: FSave, id: FactionId) => s.factions?.ally?.id === id;

export const trustOf = (s: FSave, id: FactionId) => s.factions?.of[id].trust ?? 0;
export const isFriendly = (s: FSave, id: FactionId) => trustOf(s, id) >= FRIENDLY;
export const isCold = (s: FSave, id: FactionId) => trustOf(s, id) <= COLD;
export const factionAt = (s: FSave, coord: string): FactionId | null => FACTIONS.find((f) => s.factions?.of[f.id].planets.includes(coord))?.id ?? null;
/** Systems where friends let your convoys pass. */
export const friendlySystems = (s: FSave) => FACTIONS.filter((f) => isFriendly(s, f.id)).flatMap((f) => (s.factions?.of[f.id].planets ?? []).map((c) => planetAt(s.seed, c)!.system));
export const friendHolds = (s: FSave, coord: string) => { const f = factionAt(s, coord); return !!f && isFriendly(s, f); };

const free = (s: FSave, coord: string) =>
  !s.colonies[coord] && !othersAt(s, coord) && !Object.values(s.factions?.asks ?? {}).some((a) => "coord" in a && a.coord === coord) && s.path?.turning?.coord !== coord && !s.fleets.some((f) => f.coord === coord && f.phase !== "back" && f.phase !== "home");
/** Open planets they may settle or take. Never in your home system or The Bastion. */
export const openPlanets = (s: FSave, owner: "wild" | "remnant") => worlds(s).filter((p) => p.owner === owner && p.system > 1 && p.system < SYSTEM_COUNT && free(s, p.coord));
const pick = <T,>(list: T[], r: number) => list[Math.floor(r * list.length)] as T | undefined;

/** First contact: they get a home that nobody uses, so it never takes anything from you. */
export function meetFactions(s: FSave, at: number): FactionsState {
  const race = raceDef(s.race);
  const state = (id: FactionId, planets: string[]): FactionState => ({ trust: id === race.friend ? FIRST_TRUST : id === race.foe ? -FIRST_TRUST : 0, planets, giftAt: at, dealAt: at, gifts: 0 });
  const all = [...openPlanets(s, "wild"), ...openPlanets(s, "remnant")];
  const calm = all.filter((p) => p.system <= 4), far = openPlanets(s, "remnant").filter((p) => p.system >= 4 && p.system <= 7);
  const a = calm[0] ?? all[0];
  const b = pick(far.filter((p) => p !== a), rand(s.seed + 31)) ?? all.find((p) => p !== a);
  return {
    metAt: at, nextTick: at + TICK_H * 3_600_000, tick: 0, camp: 2 + Math.floor(rand(s.seed + 37) * 4),
    of: { combine: state("combine", a ? [a.coord] : []), clans: state("clans", b ? [b.coord] : []), drift: state("drift", []) },
    ally: null, betrayed: [], asks: {},
  };
}

/** Your neighbours want the planets with something special on them too. */
const rareFirst = (s: FSave, list: ReturnType<typeof openPlanets>) => { const rare = list.filter((p) => featureAt(s, p.coord)); return rare.length ? rare : list; };

/** Half a day in the sector. Returns what you would hear about it. */
export function factionTick(s: FSave): string[] {
  const w = s.factions!, n = ++w.tick, news: string[] = [];
  const r = (k: number) => rand(s.seed + n * 389 + k * 71);
  w.nextTick += TICK_H * 3_600_000;
  const nameOf = (c: string) => planetAt(s.seed, c)!.name;
  if (n % 4 === 0 && w.of.combine.planets.length < MAX_FACTION_PLANETS) {
    const p = pick(rareFirst(s, openPlanets(s, "wild")), r(1));
    if (p) { w.of.combine.planets.push(p.coord); news.push(`The Tessari Combine opened a trading post on ${p.name}.`); }
  }
  if (n % 3 === 0) {
    const mine = w.of.clans.planets, lost = mine.length > 1 && r(2) < 0.25 ? mine.pop()! : null;
    if (lost) news.push(`The Remnant drove the Korr Clans off ${nameOf(lost)}.`);
    else if (mine.length < MAX_FACTION_PLANETS) {
      const near = openPlanets(s, "remnant").filter((p) => mine.some((c) => { const a = planetAt(s.seed, c)!.system; return a === p.system || LANES.some(([x, y]) => (x === a && y === p.system) || (y === a && x === p.system)); }));
      const p = pick(rareFirst(s, near), r(3));
      if (p && r(4) < 0.5) { mine.push(p.coord); news.push(`The Korr Clans took ${p.name} from the Remnant.`); }
      else if (p) news.push(`The Korr Clans attacked ${p.name} and were thrown back.`);
    }
  }
  if (n % 6 === 0) {
    const next = LANES.flatMap(([a, b]) => (a === w.camp ? [b] : b === w.camp ? [a] : [])).filter((x) => x > 1 && x < SYSTEM_COUNT);
    w.camp = pick(next, r(5)) ?? w.camp;
    news.push(`The Drift moved its camp to ${s.systemNames[w.camp] ?? systemName(s.seed, w.camp)}.`);
  }
  if (w.ally && w.of[w.ally.id].trust < ALLY_LEAVES) {
    news.push(`${factionDef(w.ally.id).name.replace(/^(?!The )/, "The ")} ended your alliance. They no longer recognise the commander they trusted.`);
    w.ally = null;
  }
  return news;
}

export const giftCost = (s: FSave, id: FactionId): Cost => ({ [factionDef(id).gift]: Math.round(factionDef(id).giftBase * (1 + 0.35 * (s.factions?.of[id].gifts ?? 0))) });
