// The three peoples live their own life (Plan 7, 4.1 and 4.2). Each has strength, a mood and something they need. They go
// to war with each other, get tired and make peace. Friends fly out for you without being asked, and ask something back.

import { rand } from "../rand";
import { nameOfSystem, systemOf } from "./colonies";
import { SYSTEM_COUNT } from "./config";
import { addLog, coolTo, theName, type FSave } from "./engine";
import { FACTIONS, factionDef, isAlly, isBetrayed, isFriendly, shiftTrust, trustOf, type FactionId } from "./factions";
import { route } from "./map";
import { makeAsk } from "./promises";
import { planetAt } from "./sector";

const H = 3_600_000;
export type MoodOf = "at war" | "exhausted" | "worried" | "proud" | "calm";
/** What a people is up to, next to what they think of you. Absent in saves from before Plan 7. */
export interface Life { strength: number; /** short of what you can give them: a gift counts more now */ short?: boolean }
export interface FactionWar { pair: [FactionId, FactionId]; since: number; until: number }
/** Friends on their way to do something for you. */
export interface Flight { id: string; who: FactionId; kind: "raid" | "convoy"; from: number; to: number; leftAt: number; arrivesAt: number; raid?: string; metals?: number }

const START: Record<FactionId, number> = { combine: 60, clans: 75, drift: 50 };
export const TIRED = 30;
export const WAR_H: [number, number] = [60, 108];
export const lifeOf = (s: FSave, id: FactionId): Life => s.factions?.of[id].life ?? { strength: START[id] };
const live = (s: FSave, id: FactionId) => (s.factions!.of[id].life ??= { strength: START[id] });
const wear = (s: FSave, id: FactionId, n: number) => { const l = live(s, id); l.strength = Math.max(5, Math.min(100, l.strength + n)); };
export const warOfFactions = (s: FSave) => s.factions?.war ?? null;
export const atWar = (s: FSave, id: FactionId) => !!warOfFactions(s)?.pair.includes(id);
export const enemyOf = (s: FSave, id: FactionId) => warOfFactions(s)?.pair.find((x) => x !== id && atWar(s, id));
/** They can't come to help you: a war of their own, or nobody left to send. */
export const busyWith = (s: FSave, id: FactionId): string | null => (atWar(s, id) ? `at war with ${theName(enemyOf(s, id)!)}` : lifeOf(s, id).strength < TIRED ? "too tired to fight" : null);
export function moodOfPeople(s: FSave, id: FactionId): MoodOf {
  const n = lifeOf(s, id).strength;
  return atWar(s, id) ? "at war" : n < TIRED ? "exhausted" : (s.world?.plans ?? []).some((p) => p.kind === "strike" && s.factions?.of[id].planets.includes(p.coord!)) ? "worried" : n > 80 ? "proud" : "calm";
}
export function needText(s: FSave, id: FactionId): string {
  const m = moodOfPeople(s, id), foe = enemyOf(s, id);
  if (m === "at war") return `Peace with ${theName(foe!)}, or a quick win. They have no ships to spare for you.`;
  if (m === "exhausted") return "Rest. They stay home until they have caught their breath.";
  if (m === "worried") return "Safety: the Remnant is preparing an attack on one of their worlds.";
  const w = factionDef(id).gift;
  return lifeOf(s, id).short ? `${w[0].toUpperCase()}${w.slice(1)}. A gift counts one and a half times now.` : "Nothing in particular. They get by.";
}
export const GIFT_NEEDED = 1.5;

/** Where they fly from. */
const baseOf = (s: FSave, id: FactionId) => (id === "drift" ? s.factions!.camp : systemOf(s.factions!.of[id].planets[0] ?? "7:3:1"));

/** Half a day in their lives: they recover, change their mind, and now and then go to war. */
export function lifeTick(s: FSave, at: number) {
  const w = s.factions!, n = w.tick, r = (k: number) => rand(s.seed + n * 653 + k * 83);
  FACTIONS.forEach((f, i) => {
    wear(s, f.id, atWar(s, f.id) ? -5 : 4);
    if ((n + i) % 5 === 0) live(s, f.id).short = r(10 + i) < 0.4;
  });
  if (w.war || s.world?.quarrel || n < 8 || n - (w.warTick ?? 0) < 8 || r(1) > 0.2 || s.season.act >= 4) return;
  const skip = Math.floor(r(2) * 3), pair = FACTIONS.map((f) => f.id).filter((_, i) => i !== skip) as [FactionId, FactionId];
  if (pair.some((id) => lifeOf(s, id).strength < 45)) return;
  w.warTick = n;
  w.war = { pair, since: at, until: at + Math.round(WAR_H[0] + r(3) * (WAR_H[1] - WAR_H[0])) * H };
  addLog(s, "faction", `${theName(pair[0]).replace(/^t/, "T")} and ${theName(pair[1])} are at war. Until it is over neither of them can help you. You can speak up on the open channel.`, at);
}
/** Too tired to go on. The stronger side takes a world, unless it is the last one. */
export function endWar(s: FSave, at: number, /** you brought them together */ peace = false) {
  const w = s.factions!, war = w.war!, [a, b] = war.pair;
  w.war = null;
  if (peace) { addLog(s, "faction", `${theName(a).replace(/^t/, "T")} and ${theName(b)} laid down their weapons, because you asked.`, at); return; }
  const score = (id: FactionId) => lifeOf(s, id).strength + rand(s.seed + w.tick * 71 + id.length) * 25, win = score(a) >= score(b) ? a : b, lose = win === a ? b : a, land = w.of[lose].planets;
  wear(s, lose, -20);
  const lost = land.length > 1 ? land.pop()! : null;
  if (lost && win !== "drift") w.of[win].planets.push(lost);
  addLog(s, "faction", `The war is over. ${theName(win).replace(/^t/, "T")} came out on top${lost ? ` and ${win === "drift" ? `${planetAt(s.seed, lost)!.name} stands empty` : `took ${planetAt(s.seed, lost)!.name}`}` : ""}. ${theName(lose).replace(/^t/, "T")} will need time.`, at);
}

// ---------- friends (4.2) ----------

export const FRIEND_COMES = 0.35;
/** A raid is coming: who flies out by themselves? */
export function friendsFly(s: FSave, at: number) {
  const r = s.incoming;
  if (!r || !s.factions) return;
  FACTIONS.forEach((f, i) => {
    if (!isFriendly(s, f.id) || isAlly(s, f.id) || busyWith(s, f.id) || s.factions!.asks[f.id]) return;
    if (rand(r.seed + 7001 + i * 97) > FRIEND_COMES + trustOf(s, f.id) / 250) return;
    const way = route(r.home ? systemOf(r.home) : SYSTEM_COUNT, r.target ? systemOf(r.target) : 1), to = way[Math.max(0, way.length - 2)], from = baseOf(s, f.id);
    const arrivesAt = r.launchedAt + (r.arrivesAt - r.launchedAt) * 0.8;
    (s.factions!.flights ??= []).push({ id: `h${s.nextId++}`, who: f.id, kind: "raid", from, to, leftAt: at, arrivesAt, raid: r.id });
    addLog(s, "faction", `${theName(f.id).replace(/^t/, "T")} saw the raid too. Their ships left without being asked, and meet it near ${nameOfSystem(s, to)}.`, at);
  });
}
/** You lost a colony: a friend sends what you need to come back. */
export function friendsSend(s: FSave, coord: string, at: number) {
  const f = FACTIONS.filter((x) => isFriendly(s, x.id) && !busyWith(s, x.id)).sort((a, b) => trustOf(s, b.id) - trustOf(s, a.id))[0];
  if (!f || s.factions!.flights?.some((x) => x.kind === "convoy")) return;
  const from = baseOf(s, f.id), metals = 300 + 12 * lifeOf(s, f.id).strength;
  (s.factions!.flights ??= []).push({ id: `h${s.nextId++}`, who: f.id, kind: "convoy", from, to: 1, leftAt: at, arrivesAt: at + (4 + 3 * route(from, 1).length) * H, metals });
  addLog(s, "faction", `${theName(f.id).replace(/^t/, "T")} heard about ${planetAt(s.seed, coord)!.name}. A convoy with ${metals} Metals is on its way to ${s.homeName}.`, at);
}
export const FAVOUR_TRUST = 10;
export function flightLands(s: FSave, f: Flight, at: number) {
  s.factions!.flights = s.factions!.flights!.filter((x) => x !== f);
  const Who = theName(f.who).replace(/^t/, "T");
  if (f.kind === "convoy") { s.stock.metals += f.metals ?? 0; addLog(s, "faction", `The convoy of ${theName(f.who)} landed: +${f.metals} Metals.`, at); }
  else {
    const r = s.incoming;
    if (!r || r.id !== f.raid) { addLog(s, "faction", `${Who} came for the raid, but there was nothing left to shoot at.`, at); return; }
    const k = 1 - (0.1 + (lifeOf(s, f.who).strength / 100) * (f.who === "clans" ? 0.28 : 0.18)), left = (n = 0) => Math.max(1, Math.round(n * k)), was = (r.force.drone ?? 0) + (r.force.raider ?? 0);
    r.force = { drone: left(r.force.drone), raider: left(r.force.raider) };
    wear(s, f.who, -14);
    addLog(s, "faction", `${Who} met the raid and shot down ${was - r.force.drone! - r.force.raider!} ships. ${r.force.drone} drones and ${r.force.raider} raiders fly on.`, at);
  }
  // Nothing is free among friends.
  const w = s.factions!;
  if (!w.asks[f.who] && !isBetrayed(s, f.who)) {
    const ask = makeAsk(s, f.who, at);
    if (ask) { w.asks[f.who] = { ...ask, favour: true, until: at + 48 * H }; addLog(s, "faction", `${Who} ask something in return for their help. Looking away costs ${FAVOUR_TRUST} trust.`, at); }
  }
}
export function flightEvents(s: FSave): { at: number; run: () => void }[] {
  const w = s.factions;
  if (!w) return [];
  return [...(w.flights ?? []).map((f) => ({ at: f.arrivesAt, run: () => { coolTo(s, f.arrivesAt); flightLands(s, f, f.arrivesAt); } })), ...(w.war ? [{ at: w.war.until, run: () => { const at = w.war!.until; coolTo(s, at); endWar(s, at); } }] : [])];
}
/** A small push on how they feel, for the channel. */
export const warm = (s: FSave, id: FactionId, n: number) => { if (s.factions) shiftTrust(s, id, n); };
