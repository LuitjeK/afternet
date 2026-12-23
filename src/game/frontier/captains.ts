// Captains with a name (Plan 6, 4.2). Four at most. What a captain does often becomes a trait. They can be wounded
// or captured, never killed: somebody you can get back is worth more than somebody you mourn.

import { rand } from "../rand";
import type { Mods } from "./combat";
import { GameError, addLog, type FSave } from "./engine";
import { planetAt } from "./sector";

const H = 3_600_000;
export type TraitId = "brawler" | "shepherd" | "hunter" | "hauler" | "navigator" | "tactician";
export type Deed = "win" | "scrape" | "catch" | "haul" | "flight" | "plan";
export const TRAITS: Record<TraitId, { name: string; text: string; from: Deed; after: number; how: string }> = {
  brawler: { name: "Brawler", text: "Ships hit 10% harder.", from: "win", after: 4, how: "fights won" },
  shepherd: { name: "Shepherd", text: "Ships take 12% more damage before they break.", from: "scrape", after: 2, how: "times brought survivors home" },
  hunter: { name: "Hunter", text: "Ships hit 20% harder when they catch a raid.", from: "catch", after: 2, how: "raids met on their way" },
  hauler: { name: "Quartermaster", text: "The fleet carries 25% more.", from: "haul", after: 3, how: "cargoes brought home" },
  navigator: { name: "Navigator", text: "The fleet arrives 15% sooner.", from: "flight", after: 7, how: "flights led" },
  tactician: { name: "Tactician", text: "Whatever your approach costs, costs half.", from: "plan", after: 3, how: "wins that cost a quarter of the fleet or less" },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
export interface Captain {
  id: string; name: string; past: string;
  deeds: Partial<Record<Deed, number>>;
  traits: TraitId[];
  /** In the infirmary until then. */
  hurtUntil?: number;
  /** Held on this Remnant world, and until when at most. */
  held?: { coord: string; until: number };
}
export const MAX_CAPTAINS = 4;
export const MAX_TRAITS = 3;
export const WOUND_H = 30;
export const HELD_H = 6 * 24;

export const PEOPLE: [string, string][] = [
  ["Mara Ilves", "Flew ore barges until one of them was shot at."], ["Joss Okafor-Lind", "Navigator. Says the maps are wrong, and is usually right."], ["Teodora Brandt", "Ran the docks. Knows every bolt by its first name."],
  ["Ansel Quist", "Taught children to read. Still explains everything twice."], ["Rhea Saldana-Voss", "Born on a ship, and suspicious of floors."], ["Ibo Tamsen", "Was a cook. The fleet has eaten better since."],
  ["Linnea Marchetti", "Deserted from a war nobody here remembers."], ["Osric Fenn", "Sings on the open channel. Nobody has the heart to stop it."],
];
export const captainOf = (s: FSave, id: string | undefined): Captain | undefined => (id ? s.captains?.find((c) => c.id === id) : undefined);
export const leads = (s: FSave, id: string) => s.fleets.find((f) => f.captain === id && f.phase !== "home");

/** A captain signs on. Null when there are four already. */
export function recruit(s: FSave, at: number, how: string): Captain | null {
  const list = (s.captains ??= []);
  if (list.length >= MAX_CAPTAINS) return null;
  const free = PEOPLE.filter(([n]) => !list.some((c) => c.name === n)), [name, past] = free[Math.floor(rand(s.seed + list.length * 911 + 5) * free.length)];
  const c: Captain = { id: `cap${list.length + 1}`, name, past, deeds: {}, traits: [] };
  list.push(c);
  addLog(s, "event", `${name} ${how}. Give them a fleet to lead: captains learn from what they do.`, at);
  return c;
}
/** One from the start, others when your name gets around. */
export function musterCaptains(s: FSave, at: number) {
  const n = (s.captains ??= []).length, won = s.stats.wins, worlds = s.stats.claimed ?? 0;
  if (n < 1) recruit(s, at, "offers to lead your first fleet");
  else if (n < 2 && (won >= 3 || worlds >= 4)) recruit(s, at, "heard about you and signed on");
  else if (n < 3 && won >= 14) recruit(s, at, "asked for a ship, and wouldn't leave without one");
}

/** Why this captain can't lead now, or null. */
export function captainBlocked(s: FSave, c: Captain, now: number): string | null {
  if (c.held) return `held on ${planetAt(s.seed, c.held.coord)?.name ?? "a Remnant world"}`;
  if (c.hurtUntil && c.hurtUntil > now) return `wounded, ${Math.max(1, Math.ceil((c.hurtUntil - now) / H))} h`;
  return leads(s, c.id) ? "out with a fleet" : null;
}
export function checkCaptain(s: FSave, id: string | undefined, now: number) {
  if (!id) return;
  const c = captainOf(s, id);
  if (!c) throw new GameError("Unknown captain.");
  const why = captainBlocked(s, c, now);
  if (why) throw new GameError(`${c.name} can't go: ${why}.`);
}

const has = (c: Captain | undefined, t: TraitId) => !!c?.traits.includes(t);
export const captainMods = (m: Mods, c: Captain | undefined, ambush = false): Mods => ({ ...m, attack: m.attack * (has(c, "brawler") ? 1.1 : 1) * (ambush && has(c, "hunter") ? 1.2 : 1), hull: m.hull * (has(c, "shepherd") ? 1.12 : 1) });
export const softens = (c: Captain | undefined) => has(c, "tactician");
/** A win that cost no more than this is worth learning from. */
export const CLEAN_WIN = 0.25;
export const captainSpeed = (c: Captain | undefined) => (has(c, "navigator") ? 0.85 : 1);
export const captainHold = (c: Captain | undefined) => (has(c, "hauler") ? 1.25 : 1);

/** Something worth remembering. Enough of the same makes a trait. */
export function didDeed(s: FSave, id: string | undefined, deed: Deed, at: number) {
  const c = captainOf(s, id);
  if (!c) return;
  c.deeds[deed] = (c.deeds[deed] ?? 0) + 1;
  const t = TRAIT_IDS.find((k) => TRAITS[k].from === deed);
  if (!t || c.traits.includes(t) || c.traits.length >= MAX_TRAITS || c.deeds[deed]! < TRAITS[t].after) return;
  c.traits.push(t);
  addLog(s, "event", `${c.name} became a ${TRAITS[t].name.toLowerCase()}. ${TRAITS[t].text}`, at);
}

/** What a fight does to whoever led it. `where` is the world that takes prisoners. */
export function afterFight(s: FSave, id: string | undefined, o: { won: boolean; share: number; wiped: boolean; where?: string; seed: number }, at: number) {
  const c = captainOf(s, id);
  if (!c) return;
  if (o.won && o.share <= CLEAN_WIN) didDeed(s, id, "plan", at);
  if (o.wiped && o.where) {
    c.held = { coord: o.where, until: at + HELD_H * H };
    addLog(s, "event", `${c.name} was captured and is held on ${planetAt(s.seed, o.where)!.name} (${o.where}). Win there to bring them home. After ${HELD_H / 24} days the Remnant lets its prisoners go.`, at);
    return;
  }
  if (o.won) didDeed(s, id, "win", at); else if (!o.wiped) didDeed(s, id, "scrape", at);
  if (o.wiped || rand(o.seed ^ 0x3c6ef372) < (o.won ? Math.max(0, o.share - 0.3) : 0.45)) {
    c.hurtUntil = at + WOUND_H * H;
    addLog(s, "event", `${c.name} came back wounded and needs ${WOUND_H} hours.`, at);
  }
}
/** You won on this world: whoever they held there comes along. */
export function freeCaptains(s: FSave, coord: string, at: number) {
  for (const c of s.captains ?? []) if (c.held?.coord === coord) { c.held = undefined; addLog(s, "event", `You found ${c.name} in a locked archive, reading. They are coming home.`, at); }
}
