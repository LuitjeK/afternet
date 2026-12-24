// The generals have a will of their own (Plan 7, 3.1 to 3.3). Each picks targets by what they want, which you can use
// as bait. Each flies around with a fleet: where they are the garrison is stronger, where they left it is weaker.
// They react to your realm, never to the way you like to attack. And above them the Curator has a mood each season.

import { rand } from "../rand";
import { storageCap } from "../config";
import { activeColonies, economyExtra, roleIncome, suppliedSystems, systemOf, turretsAt, type Colony } from "./colonies";
import { SYSTEM_COUNT } from "./config";
import { addLog, coolTo, garrisonNow, power, type FSave } from "./engine";
import { factionAt } from "./factions";
import { sightAt } from "./fog";
import { freeWorlds, worlds } from "./front";
import { GENERALS, generalDef, generalMet, grudge, meetGeneral, type GeneralId } from "./generals";
import { closedUntil } from "./kinds";
import { route } from "./map";
import { actAt } from "./season";
import { planetAt } from "./sector";

const H = 3_600_000;
const nameOf = (s: FSave, coord: string) => planetAt(s.seed, coord)!.name;

// ---------- what they want (3.1) ----------

const guardOf = (s: FSave, c: Colony) => power({ ...c.guard, turret: turretsAt(s, c.coord) });
const richOf = (s: FSave, c: Colony) => { const i = roleIncome(s, c.coord, c.role, c.level); return i.metals + i.minerals + 4 * i.data + 12 * c.level; };
/** How many of your other colonies hang on this one. */
export function hangsOn(s: FSave, coord: string) {
  const colonies = Object.fromEntries(Object.entries(s.colonies).filter(([k]) => k !== coord)), now = suppliedSystems(s), then = suppliedSystems({ ...s, colonies });
  return activeColonies(s).filter((c) => c.coord !== coord && now.has(systemOf(c.coord)) && !then.has(systemOf(c.coord))).length;
}
/** From this part of your storage on, Toller can smell it. */
export const FULL_STOCK = 0.6;
export const fullness = (s: FSave) => { const cap = storageCap(s.levels.storage_depot ?? 0) * economyExtra(s).cap; return (s.stock.metals + s.stock.minerals) / (2 * cap); };

/** What this general goes for now, among the colonies that can be raided. `home` is your base: only ever robbed. */
export function wants(s: FSave, id: GeneralId, open: Colony[]): { coord?: string; why: string } {
  const best = (score: (c: Colony) => number) => [...open].sort((a, b) => score(a) - score(b) || a.coord.localeCompare(b.coord))[0]?.coord;
  if (id === "thief") return !open.length || fullness(s) >= FULL_STOCK ? { why: fullness(s) >= FULL_STOCK ? "your storage is nearly full" : "there is nothing else to rob" } : { coord: best((c) => -richOf(s, c)), why: "it earns more than your other worlds" };
  if (id === "mason") { const key = [...open].sort((a, b) => hangsOn(s, b.coord) - hangsOn(s, a.coord) || guardOf(s, a) - guardOf(s, b))[0]; return { coord: key?.coord, why: key && hangsOn(s, key.coord) ? "other colonies hang on it" : "it is the next stone in his wall" }; }
  return { coord: best((c) => guardOf(s, c)), why: "it is your weakest guarded world" };
}

// ---------- they fly around (3.2) ----------

export interface Lord {
  coord: string; from: string; leftAt: number; arrivesAt: number; leavesAt: number;
  /** Standing guard on `coord`. */ here: boolean;
  /** Beaten: nobody hears from them until then. */ goneUntil?: number;
  /** Leading this raid right now. */ raid?: string;
  moves: number;
}
export type Lords = Partial<Record<GeneralId, Lord>>;
export const LORDS_H = 54;
export const LORD_AWAY_H = 96;
export const RAID_AWAY_H = 40;
/** What stays behind is this much weaker for a while. */
export const TOOK_ALONG = 0.3;
const LORD_DRONES: Record<number, number> = { 1: 5, 2: 9, 3: 15, 4: 20 };
export const lordForce = (s: FSave, id: GeneralId, at: number) => Math.round(LORD_DRONES[actAt(s, at).id] * (id === "hammer" ? 1.25 : id === "thief" ? 0.8 : 1) * grudge(s, id));

/** Who stands on this world now. */
export const lordOn = (s: FSave, coord: string): GeneralId | undefined => GENERALS.find((g) => { const l = s.world?.lords?.[g.id]; return l?.here && l.coord === coord && !l.raid; })?.id;
/** Who is on the way there. */
export const lordTo = (s: FSave, coord: string): GeneralId | undefined => GENERALS.find((g) => { const l = s.world?.lords?.[g.id]; return l && !l.here && !l.goneUntil && l.coord === coord; })?.id;
export const lordGone = (s: FSave, id: GeneralId) => !!s.world?.lords?.[id]?.goneUntil;

/** What you know of where somebody is: seen, heard of, or nothing. */
export function whereabouts(s: FSave, id: GeneralId): { kind: "seen" | "heard" | "raid" | "gone" | "lost"; text: string } {
  const l = s.world?.lords?.[id];
  if (!l) return { kind: "lost", text: "Nobody has seen them yet." };
  if (l.raid && s.incoming?.id === l.raid) return { kind: "raid", text: "Leads the raid that is coming your way." };
  if (l.goneUntil) return { kind: "gone", text: "Beaten, and out of sight for a few days. No raid under this name until then." };
  const sight = sightAt(s, l.coord);
  if (sight === "open") return { kind: "seen", text: l.here ? `On ${nameOf(s, l.coord)} (${l.coord}).` : `On the way to ${nameOf(s, l.coord)} (${l.coord}).` };
  return sight === "near" ? { kind: "heard", text: `Rumour: heard near system ${systemOf(l.coord)}.` } : { kind: "lost", text: "Somewhere beyond the fog." };
}

/** What you scanned moves along when they come and go, as far as you can see it. */
function tally(s: FSave, coord: string, n: number) {
  const i = s.intel[coord];
  if (!i || sightAt(s, coord) !== "open") return;
  if (i.defence) i.defence = { ...i.defence, drones: Math.max(0, i.defence.drones + n) };
  if (i.surface) i.surface = { ...i.surface, drones: [Math.max(0, i.surface.drones[0] + n), Math.max(0, i.surface.drones[1] + n)] };
}

/** Where they go next, by what they are after. */
function goal(s: FSave, id: GeneralId, r: (k: number) => number): string | undefined {
  const lords = s.world!.lords!, mine = lords[id], w = s.world!, open = activeColonies(s);
  const taken = new Set([mine?.coord, ...Object.values(lords).filter((l) => l !== mine).map((l) => l!.coord), ...s.fleets.filter((f) => f.phase === "landed" || f.phase === "holding").map((f) => f.coord)]);
  const pool = worlds(s).filter((p) => p.owner === "remnant" && p.system > 1 && p.system < SYSTEM_COUNT && !s.colonies[p.coord] && !factionAt(s, p.coord) && !taken.has(p.coord));
  const to = systemOf(wants(s, id, open).coord ?? "7:1:1"), sites = new Set([...w.forges, ...w.plans.map((p) => p.staging), ...Object.keys(w.front.dug)]), next = freeWorlds(s)[0]?.system;
  const score = (p: { coord: string; system: number }, i: number) => (id === "mason" ? (sites.has(p.coord) ? 0 : 2) + (next ? route(p.system, next).length * 0.4 : 0) : route(p.system, to).length) + r(20 + i) * 2.2;
  return pool.map((p, i) => ({ p, n: score(p, i) })).sort((a, b) => a.n - b.n)[0]?.p.coord;
}

/** Somebody sets out, arrives, or comes back after a defeat. */
export function lordMove(s: FSave, id: GeneralId, at: number) {
  const lords = (s.world!.lords ??= {}), l = lords[id], n = GENERALS.findIndex((g) => g.id === id), r = (k: number) => rand(s.seed + n * 9001 + (l?.moves ?? 0) * 433 + k * 29);
  coolTo(s, at);
  if (l) l.raid = undefined;
  const stay = () => Math.round((22 + r(1) * 20) * mood(s).stay) * H;
  if (l && !l.here && !l.goneUntil) {
    l.here = true;
    l.leavesAt = at + stay();
    tally(s, l.coord, lordForce(s, id, at));
    return;
  }
  const to = goal(s, id, r);
  if (!to) { if (l) { l.leavesAt = at + 24 * H; if (l.goneUntil) l.goneUntil = l.leavesAt; } return; }
  if (!l || l.goneUntil) {
    // They turn up with a new fleet, already on their way.
    lords[id] = { coord: to, from: to, leftAt: at, arrivesAt: at + 6 * H, leavesAt: 0, here: false, moves: (l?.moves ?? 0) + 1 };
    if (sightAt(s, to) === "open") addLog(s, "season", `${generalDef(id).name} ${l ? "is back with a new fleet" : "has been seen"} on the way to ${nameOf(s, to)}.`, at);
    return;
  }
  const from = l.coord, hours = 5 + 3 * route(systemOf(from), systemOf(to)).length, was = garrisonNow(s, from, at).drones, plus = lordForce(s, id, at);
  Object.assign(l, { coord: to, from, leftAt: at, arrivesAt: at + hours * H, here: false, moves: l.moves + 1 });
  // Part of the garrison flies along.
  const took = Math.round(Math.max(0, was - plus) * TOOK_ALONG), p = (s.planets[from] ??= { alert: 0, alertAt: at, lostDrones: 0, lostTurrets: 0, lostAt: at, taken: 0, takenAt: at, adapted: 0 }), before = garrisonNow(s, from, at).drones;
  p.lostDrones += took;
  // Losses that had already healed would hide it: then they count from now.
  if (took && garrisonNow(s, from, at).drones >= before) { p.lostDrones = took; p.lostAt = at; }
  tally(s, from, -plus - took);
  const a = sightAt(s, from) === "open", b = sightAt(s, to) === "open";
  if (a || b) addLog(s, "season", `${generalDef(id).name} ${a ? `left ${nameOf(s, from)} (${from})` : "comes out of the fog"} and flies to ${b ? `${nameOf(s, to)} (${to}), there in ${hours} h` : "a world in the fog"}.${a && took ? ` The garrison they left is ${took} drone${took === 1 ? "" : "s"} smaller for a while.` : ""}`, at);
}
/** The first of them turns up on the third day; the others follow. */
export function lordEvents(s: FSave): { id: GeneralId; at: number }[] {
  return GENERALS.flatMap((g, i) => {
    const l = s.world!.lords?.[g.id];
    if (!l) return [{ id: g.id, at: Math.max(s.stockAt, s.createdAt + (LORDS_H + i * 14) * H) }];
    if (l.raid && s.incoming?.id === l.raid) return [];
    return [{ id: g.id, at: Math.max(s.stockAt, l.goneUntil ?? (l.here ? l.leavesAt : l.arrivesAt)) }];
  });
}

/** You beat them where they stood: that is worth more than any raid. */
export const LORD_HEAT = 2;
export function lordBeaten(s: FSave, id: GeneralId, coord: string, at: number) {
  const l = s.world!.lords![id]!, data = 30 + 20 * actAt(s, at).id;
  meetGeneral(s, id, at);
  generalMet(s, id, true, at);
  Object.assign(l, { here: false, goneUntil: at + LORD_AWAY_H * H });
  coolTo(s, at);
  s.heat = Math.max(0, s.heat - LORD_HEAT);
  s.stock.data += data;
  s.stats.hunted = (s.stats.hunted ?? 0) + 1;
  addLog(s, "season", `You beat ${generalDef(id).name} on ${nameOf(s, coord)}. Their maps are worth ${data} Data, Heat −${LORD_HEAT}, and for ${LORD_AWAY_H / 24} days nobody raids you in their name.`, at);
}
/** A raid left with its general, or is over. */
export function lordRaids(s: FSave, id: GeneralId, raid: string, at: number) {
  const l = s.world!.lords?.[id];
  if (!l) return;
  if (l.here) tally(s, l.coord, -lordForce(s, id, at));
  Object.assign(l, { here: false, raid });
}
export function raidOver(s: FSave, id: GeneralId | undefined, beaten: boolean, at: number) {
  const l = id && s.world!.lords?.[id];
  if (!l || !l.raid) return;
  l.raid = undefined;
  l.goneUntil = at + (beaten ? RAID_AWAY_H : 10) * H;
}
/** Who leads the next raid: whoever can fly, and is closest to what they want. Nobody, if you beat them all. */
export function raider(s: FSave, open: Colony[], r: number): GeneralId | undefined {
  const can = (["hammer", "thief"] as GeneralId[]).filter((id) => !lordGone(s, id));
  if (can.length < 2 || !s.world?.lords) return s.world?.lords ? can[0] : r < 0.5 ? "hammer" : "thief";
  const far = (id: GeneralId) => { const l = s.world!.lords![id]; return l ? route(systemOf(l.coord), systemOf(wants(s, id, open).coord ?? "7:1:1")).length : 5; };
  return far("hammer") - far("thief") + (r - 0.5) * 5 < 0 ? "hammer" : "thief";
}
/** Colonies that a raid could go for. */
export const reachable = (s: FSave, list: Colony[], arrives: number) => list.filter((c) => !closedUntil(s, c.coord, arrives));

// ---------- the Curator (3.3) ----------

export type MoodId = "patient" | "paranoid" | "furious" | "curious";
interface MoodDef { id: MoodId; garrison: number; raid: number; rest: number; plan: number; notice: number; stay: number; hints: [string, string, string]; after: string }
const MOODS: MoodDef[] = [
  { id: "patient", garrison: 1, raid: 1.12, rest: 1.3, plan: 1.2, notice: 1, stay: 1.25, after: "The Curator was patient this season: few raids, heavy ones, and plans that took their time.",
    hints: ["Take your time, commander. We do. The last one took nine years, and we did not mind.", "You keep waiting for us to hurry. We looked that word up. It has not been used here.", "Every day you are still here, one more shelf is ready. I am not worried. I am never worried."] },
  { id: "paranoid", garrison: 1.08, raid: 0.85, rest: 1, plan: 1, notice: 1.35, stay: 1, after: "The Curator was paranoid this season: strong garrisons, sharp ears, and small raids, because too much stayed at home.",
    hints: ["Somebody has been looking at our doors. We have counted the locks again. There are more of them now.", "I had the west archive moved to the east, and then back. You will not tell me why you are watching.", "They say nobody listens at the walls. That is what somebody who listens at the walls would say."] },
  { id: "furious", garrison: 0.92, raid: 1, rest: 0.7, plan: 0.88, notice: 1, stay: 0.9, after: "The Curator was furious this season: one raid after the other, while the garrisons at home grew thin.",
    hints: ["You broke a seal that was older than your language. Do not expect a letter next time.", "I have sent them again. I will keep sending them. I do not care who guards the halls.", "Ninety years of order, and then YOU. The generals ask for rest. I have told them there is none."] },
  { id: "curious", garrison: 1, raid: 0.95, rest: 1.1, plan: 1, notice: 0.6, stay: 0.6, after: "The Curator was curious this season: your scans were let through on purpose, and the generals never sat still.",
    hints: ["We saw your instruments. Do go on. I would like to know what you find interesting about us.", "I asked the generals to walk past your windows more often. They think it is strategy.", "What is it like, not knowing how a day ends? You may answer. I would write it down."] },
];
export const mood = (s: Pick<FSave, "seed">): MoodDef => MOODS[Math.floor(rand(s.seed * 3 + 40_507) * MOODS.length)];
/** Never a name for it, only what is said between the lines. */
export const moodHint = (s: FSave, n: number) => mood(s).hints[n - 1];
export const moodWave = (s: FSave) => { const w = s.world?.wave ?? 0; return w >= 7 ? 3 : w >= 4 ? 2 : w >= 2 ? 1 : 0; };
