// Three rival commanders (Plan 7, 4.3), played by the game. They came for the same reason as you: a base of their own, worlds,
// a fleet that grows. Each has a style. They conquer, trade, plunder and betray, each other as well as you. They play by the
// clock like everybody else, so a long absence gives the same season as looking in every hour.

import type { Cost } from "../config";
import { canPay, pay } from "../economy";
import { rand } from "../rand";
import { total } from "./combat";
import { overhear } from "./channel";
import { activeColonies, nameOfSystem, systemOf } from "./colonies";
import { SYSTEM_COUNT, type ShipId } from "./config";
import { GameError, addLog, advance, coolTo, garrisonNow, raidAlarm, raidWarningHours, reveal, shipCount, shipsCost, takeId, theName, type FSave } from "./engine";
import { FACTIONS, factionAt, shiftTrust, type FactionId } from "./factions";
import { sightAt } from "./fog";
import { worlds } from "./front";
import { lordOn, wants } from "./lords";
import { route } from "./map";
import { dayOf } from "./season";
import { planetAt } from "./sector";

const H = 3_600_000;
export type RivalId = "hale" | "solenne" | "rask";
export interface RivalDef { id: RivalId; name: string; short: string; title: string; color: string; who: string; style: string; /** how safe their word is */ word: string }
export const RIVALS: RivalDef[] = [
  { id: "hale", name: "Commander Corvin Hale", short: "Hale", title: "The Conqueror", color: "#ff9d5c", who: "Lost one war, and has decided that it was the last one he lost.", style: "Takes worlds by force, the Remnant's first. Goes for a colony that is badly guarded.", word: "Keeps his word, mostly" },
  { id: "solenne", name: "Commander Yara Solenne", short: "Solenne", title: "The Broker", color: "#f2d04b", who: "Never fired a shot she could sell instead.", style: "Settles free worlds and trades with everybody. Leaves a pact when you are far ahead.", word: "Her word is good, as long as it pays" },
  { id: "rask", name: "Commander Nox Rask", short: "Rask", title: "The Corsair", color: "#a98bff", who: "Says the ships were like that when they found them.", style: "Lives off other people's stock. Yours too, when it is worth the trip.", word: "A poor word: the pact buys time, not peace" },
];
export const RIVAL_IDS = RIVALS.map((r) => r.id);
export const rivalDef = (id: RivalId) => RIVALS.find((r) => r.id === id)!;
export type Errand = "settle" | "conquer" | "rival" | "people";
export interface Rival {
  /** The first one is their base. */ worlds: string[];
  ships: number; trust: number; moves: number; nextAt: number;
  /** They leave you alone until then. */ pact?: number;
  /** They are about to break it. */ plotting?: boolean;
  dealAt: number;
  /** On its way. */ flight?: { kind: Errand; to: string; from: string; leftAt: number; arrivesAt: number };
  /** Their raid on you. */ raid?: string;
  /** Somebody paid them to go after this one. */ grudge?: RivalId;
  /** What they did last, for the channel and their card. */ last?: string;
  /** Out of the race. */ out?: number;
}
export type Rivals = Partial<Record<RivalId, Rival>>;

export const RIVALS_H = 60;
export const RIVAL_WORLDS = 4;
export const RIVAL_START = 16;
/** Not before this day, and never two rival raids close together. */
export const RIVAL_RAID_DAY = 6;
export const RIVAL_RAID_EVERY_H = 84;
/** The Remnant has more to chase: its raids on you are this much smaller while they are around. */
export const SHARED_ATTENTION = 0.88;

export const rivalsOf = (s: FSave): Rivals => s.world?.rivals ?? {};
export const rivalAt = (s: FSave, coord: string): RivalId | null => { const w = s.world?.rivals; return w ? RIVAL_IDS.find((id) => !w[id]?.out && w[id]?.worlds.includes(coord)) ?? null : null; };
/** Belongs to somebody who is neither you nor the Remnant. */
export const othersAt = (s: FSave, coord: string): FactionId | RivalId | null => factionAt(s, coord) ?? rivalAt(s, coord);
export const alive = (s: FSave) => RIVAL_IDS.filter((id) => { const r = rivalsOf(s)[id]; return !!r?.worlds.length && !r.out; });
export const hasPact = (s: FSave, id: RivalId, at: number) => (rivalsOf(s)[id]?.pact ?? 0) > at;
/** What stands on one of their worlds: half the fleet is at the base. */
export function rivalForce(s: FSave, coord: string): { drones: number; turrets: number } | null {
  const id = rivalAt(s, coord);
  if (!id) return null;
  const r = rivalsOf(s)[id]!, base = r.worlds[0] === coord, n = r.ships * (r.worlds.length === 1 ? 0.8 : base ? 0.5 : 0.5 / (r.worlds.length - 1));
  return { drones: Math.max(2, Math.round(n * 0.8)), turrets: (base ? 4 : 1) + Math.round(n * 0.08) };
}
/** Worlds and ships: who is ahead. */
export function standings(s: FSave): { id: RivalId | "you"; name: string; worlds: number; ships: number; score: number; out?: boolean }[] {
  const score = (w: number, n: number) => w * 100 + Math.round(n) * 4;
  const mine = 1 + activeColonies(s).length, fleet = shipCount(s.ships) + s.fleets.reduce((a, f) => a + shipCount(f.ships), 0) + Object.values(s.colonies).reduce((a, c) => a + shipCount(c.guard), 0);
  return [{ id: "you" as const, name: s.alias, worlds: mine, ships: fleet, score: score(mine, fleet) }, ...RIVALS.flatMap((d) => {
    const r = rivalsOf(s)[d.id];
    return r ? [{ id: d.id, name: d.name, worlds: r.out ? 0 : r.worlds.length, ships: r.out ? 0 : Math.round(r.ships), score: r.out ? 0 : score(r.worlds.length, r.ships), out: !!r.out }] : [];
  })].sort((a, b) => b.score - a.score);
}
export const rankOf = (s: FSave) => standings(s).findIndex((x) => x.id === "you") + 1;

const nameAt = (s: FSave, c: string) => (sightAt(s, c) === "open" ? planetAt(s.seed, c)!.name : "a world in the fog");
const say = (s: FSave, r: Rival, text: string, at: number, seen = true) => { r.last = text; if (seen) addLog(s, "season", text, at); };
/** A world changes hands: what was shot or rebuilt before no longer counts. */
function clean(s: FSave, coord: string, at: number) { const p = s.planets[coord]; if (p) Object.assign(p, { lostDrones: 0, lostTurrets: 0, lostAt: at, alert: 0, alertAt: at, adapted: 0 }); if (s.intel[coord]?.defence || s.intel[coord]?.surface) { s.intel[coord] = { ...s.intel[coord], defence: undefined }; if (sightAt(s, coord) === "open") reveal(s, coord, at); } }
/** Where nothing else is going on. */
function quiet(s: FSave, coord: string) {
  const w = s.world!, n = systemOf(coord);
  return n > 1 && n < SYSTEM_COUNT && !s.colonies[coord] && !othersAt(s, coord) && !lordOn(s, coord) && !w.plans.some((p) => p.staging === coord || p.worlds?.includes(coord)) && !w.forges.includes(coord)
    && s.incoming?.home !== coord && !s.fleets.some((f) => !f.find && !f.hunt && f.coord === coord && f.phase !== "home" && f.phase !== "back") && !RIVAL_IDS.some((id) => rivalsOf(s)[id]?.flight?.to === coord)
    && !Object.values(s.factions?.asks ?? {}).some((a) => "coord" in a && a.coord === coord) && s.path?.turning?.coord !== coord;
}

function arrive(s: FSave, id: RivalId, at: number) {
  const all = s.world!.rivals!, d = rivalDef(id), me = all[id]!;
  // They turn up: a base far enough from yours, in a system of their own.
  const used = new Set(alive(s).map((x) => systemOf(all[x]!.worlds[0]))), open = worlds(s).filter((p) => p.system >= 4 && quiet(s, p.coord) && !used.has(p.system)), i = RIVAL_IDS.indexOf(id);
  const p = open[Math.floor(rand(s.seed + 52001 + i * 77) * open.length)];
  if (!p) { me.nextAt = at + 24 * H; return; }
  clean(s, p.coord, at);
  me.worlds = [p.coord];
  me.nextAt = at + 20 * H;
  clean(s, p.coord, at);
  addLog(s, "season", `${d.name} set up a base on ${nameAt(s, p.coord)}. ${d.who} You are not the only one who came here to win.`, at);
}
/** The stronger the difference, the surer it goes. Both sides lose ships. */
function clash(s: FSave, me: Rival, theirs: number, seed: number) {
  const sent = me.ships * 0.55, won = sent * (0.75 + rand(seed) * 0.5) > theirs, hurt = Math.min(sent, theirs * (won ? 0.3 : 0.55));
  me.ships = Math.max(4, me.ships - hurt);
  return won;
}
function land(s: FSave, id: RivalId, at: number) {
  const all = s.world!.rivals!, me = all[id]!, f = me.flight!, d = rivalDef(id), seed = s.seed + 53003 + me.moves * 191 + RIVAL_IDS.indexOf(id) * 7;
  me.flight = undefined;
  const c = f.to, where = nameAt(s, c), sees = sightAt(s, c) === "open", foe = rivalAt(s, c), who = factionAt(s, c);
  if (s.colonies[c] || s.fleets.some((x) => !x.find && !x.hunt && x.coord === c && (x.phase === "landed" || x.phase === "holding"))) { say(s, me, `${d.name} came for ${where}, saw your flag and turned around.`, at, sees); return; }
  const take = () => { clean(s, c, at); if (me.worlds.length < RIVAL_WORLDS) me.worlds.push(c); clean(s, c, at); };
  if (foe && foe !== id) {
    const them = all[foe]!, g = rivalForce(s, c)!, won = them.worlds.length > 1 && clash(s, me, g.drones + 2 * g.turrets, seed);
    them.ships = Math.max(4, them.ships - g.drones * (won ? 0.6 : 0.3));
    them.grudge = id;
    if (won) { them.worlds = them.worlds.filter((x) => x !== c); take(); }
    say(s, me, won ? `${d.name} took ${where} from ${rivalDef(foe).name}.` : `${d.name} attacked ${rivalDef(foe).name} and was thrown back.`, at);
  } else if (who) {
    const land = s.factions!.of[who].planets, won = land.length > 1 && clash(s, me, 14 + (s.factions!.of[who].life?.strength ?? 60) * 0.25, seed);
    if (won) { s.factions!.of[who].planets = land.filter((x) => x !== c); take(); }
    say(s, me, won ? `${d.name} drove ${theName(who)} off ${where}.` : `${d.name} attacked ${theName(who)}, and got nothing but a bill.`, at);
  } else {
    const g = garrisonNow(s, c, at), won = !g.drones && !g.turrets || clash(s, me, g.drones + 2 * g.turrets, seed);
    if (won) take();
    say(s, me, won ? `${d.name} ${f.kind === "settle" ? "settled" : "took"} ${where}${f.kind === "settle" ? "" : " from the Remnant"}.` : `${d.name} attacked ${where} and lost.`, at, sees);
  }
}

/** May one of them come for you now? */
function mayRaid(s: FSave, id: RivalId, at: number) {
  const w = s.world!;
  return !s.incoming && !s.ending && !s.war?.talks && !s.war?.last && dayOf(s, at) >= RIVAL_RAID_DAY && at >= (w.rivalRaidAt ?? 0) && !hasPact(s, id, at) && rivalsOf(s)[id]!.trust < 40;
}
export const RIVAL_RAID_SHARE = 0.45;
function comeForYou(s: FSave, id: RivalId, at: number) {
  const me = s.world!.rivals![id]!, d = rivalDef(id), open = activeColonies(s).filter((c) => at - c.since > 48 * H);
  // Rask wants what lies in your storage. The other two want ground.
  const goal = id === "rask" ? undefined : wants(s, id === "hale" ? "hammer" : "thief", open).coord ?? open[0]?.coord;
  if (id !== "rask" && !goal) return false;
  const n = me.ships * RIVAL_RAID_SHARE, share = id === "rask" ? 0.35 : 0.7, eta = Math.max(8, raidWarningHours(s));
  me.ships -= n;
  const force = { drone: Math.max(1, Math.round(n * share)), raider: Math.max(1, Math.round(n * (1 - share))) };
  const raid = { id: takeId(s, "x"), launchedAt: at, arrivesAt: at + eta * H, force, seed: s.seed + s.nextId * 101, target: goal, home: me.worlds[0], rival: id };
  s.incoming = raid;
  me.raid = raid.id;
  s.world!.rivalRaidAt = at + RIVAL_RAID_EVERY_H * H;
  const where = goal ? `your colony ${planetAt(s.seed, goal)!.name} (${goal})` : s.homeName;
  me.last = `${d.name} set out for ${goal ? planetAt(s.seed, goal)!.name : s.homeName}.`;
  addLog(s, "raid", `${d.name} is coming for ${where}: ${force.drone} fighters and ${force.raider} raiders, arriving in ${Math.round(eta)} h.`, at);
  raidAlarm(s, at, goal);
  return true;
}

/** The season ends, or the Remnant comes with everything it has: a rival fleet on its way to you goes home. */
export function turnBack(s: FSave, at: number) {
  const id = s.incoming?.rival, me = id && rivalsOf(s)[id];
  if (!me) return;
  me.ships += total(s.incoming!.force);
  me.raid = undefined;
  s.incoming = null;
  addLog(s, "season", `${rivalDef(id).name} was on the way to you, and turned around.`, at);
}

/** Their turn. */
export function rivalMove(s: FSave, id: RivalId, at: number) {
  const all = (s.world!.rivals ??= {}), i = RIVAL_IDS.indexOf(id), d = rivalDef(id);
  coolTo(s, at);
  if (!all[id]) all[id] = { worlds: [], ships: RIVAL_START, trust: 0, moves: 0, nextAt: at, dealAt: at };
  const me = all[id]!;
  if (!me.worlds.length) return arrive(s, id, at);
  if (me.flight) { land(s, id, at); me.nextAt = at + 10 * H; return; }
  const n = ++me.moves, r = (k: number) => rand(s.seed + 54001 + i * 4001 + n * 317 + k * 43), pause = 15 + r(1) * 11;
  me.nextAt = at + Math.round(pause * H);
  me.ships = Math.min(35 + 6 * dayOf(s, at), me.ships + (pause / 24) * (3 + 0.9 * me.worlds.length + 0.25 * dayOf(s, at)));
  if (me.raid && s.incoming?.id !== me.raid) {
    // Whoever got away with it brings ships home.
    const rep = s.reports.find((x) => x.kind === "raid" && x.at > at - 72 * H);
    if (rep?.won === false) me.ships += 6;
    me.raid = undefined;
  }
  if (me.raid) return;
  if (hasPact(s, id, at)) {
    me.trust = Math.min(100, me.trust + 1);
    const leading = rankOf(s) === 1, odds = { hale: 0.02, solenne: leading ? 0.1 : 0.02, rask: 0.11 }[id] * (me.trust > 30 ? 0.5 : 1);
    if (me.plotting) { me.plotting = false; me.pact = 0; me.trust -= 15; addLog(s, "season", `${d.name} broke the pact with you.`, at); if (mayRaid(s, id, at) && comeForYou(s, id, at)) return; }
    else if (r(2) < odds && dayOf(s, at) >= RIVAL_RAID_DAY) {
      me.plotting = true;
      addLog(s, "season", `${d.name} is moving ships closer to you, pact or no pact. It may be nothing.`, at);
      overhear(s, at, id === "rask" ? "solenne" : "rask", `${s.alias}, a friendly word. If I were ${d.short}'s friend, I would check my locks tonight.`);
      return;
    }
  }
  else me.plotting = false;
  // The Remnant doesn't like them either.
  if (me.worlds.length > 1 && r(3) < 0.12) { const lost = me.worlds.pop()!; clean(s, lost, at); say(s, me, `The Remnant threw ${d.name} off ${nameAt(s, lost)}.`, at, sightAt(s, lost) === "open"); return; }
  const home = systemOf(me.worlds[0]), near = (list: { coord: string; system: number }[]) => list.map((p, k) => ({ p, w: Math.min(...me.worlds.map((c) => route(systemOf(c), p.system).length)) + r(20 + k) })).sort((a, b) => a.w - b.w)[0]?.p.coord;
  const room = me.worlds.length < RIVAL_WORLDS, list = worlds(s).filter((p) => quiet(s, p.coord));
  const foes = alive(s).filter((x) => x !== id && all[x]!.worlds.length > 1), foe = me.grudge && foes.includes(me.grudge) ? me.grudge : foes[Math.floor(r(4) * foes.length)];
  const goals: { w: number; kind: Errand | "raid"; to?: string }[] = [
    { kind: "raid", w: mayRaid(s, id, at) ? { hale: 2.2, solenne: 0.5, rask: 3.5 }[id] * (me.trust < -20 ? 1.6 : 1) : 0 },
    { kind: "settle", w: room ? { hale: 1, solenne: 5, rask: 1.5 }[id] : 0, to: near(list.filter((p) => p.owner === "wild")) },
    { kind: "conquer", w: room ? { hale: 5, solenne: 1, rask: 1.5 }[id] : 0, to: near(list.filter((p) => { if (p.owner !== "remnant") return false; const g = garrisonNow(s, p.coord, at); return g.drones + 2 * g.turrets < me.ships * 0.6; })) },
    { kind: "rival", w: foe && me.ships > 18 ? (me.grudge === foe ? 5 : { hale: 1.5, solenne: 0.5, rask: 2.2 }[id]) : 0, to: foe && all[foe]!.worlds.at(-1) },
    { kind: "people", w: room && me.ships > 26 ? { hale: 0.9, solenne: 0.1, rask: 0.7 }[id] : 0, to: FACTIONS.map((f) => s.factions?.of[f.id].planets ?? []).filter((x) => x.length > 1).map((x) => x.at(-1)!)[0] },
  ];
  const can = goals.filter((g) => g.w > 0 && (g.kind === "raid" || g.to));
  let left = r(5) * (can.reduce((a, g) => a + g.w, 0) + 1);
  const pick = can.find((g) => (left -= g.w) <= 0);
  if (!pick) return;
  if (pick.kind === "raid") { comeForYou(s, id, at); return; }
  if (pick.kind === "rival") me.grudge = undefined;
  const from = me.worlds[0], hours = 6 + 3 * route(home, systemOf(pick.to!)).length;
  me.flight = { kind: pick.kind, to: pick.to!, from, leftAt: at, arrivesAt: at + hours * H };
  me.nextAt = me.flight.arrivesAt;
}
export function rivalEvents(s: FSave): { at: number; run: () => void }[] {
  if (s.ending) return [];
  return RIVAL_IDS.flatMap((id, i) => {
    const r = rivalsOf(s)[id];
    if (r?.out) return [];
    const at = r ? r.nextAt : Math.max(s.stockAt, s.createdAt + (RIVALS_H + i * 17) * H);
    return [{ at, run: () => rivalMove(s, id, at) }];
  });
}

// ---------- you and them ----------

export const LOST_TRUST = 25;
/** You won on one of their worlds. It is empty now; without a claim its old owners come back. */
export function rivalBeaten(s: FSave, id: RivalId, coord: string, at: number) {
  const me = s.world!.rivals![id]!, d = rivalDef(id), g = rivalForce(s, coord)!;
  me.ships = Math.max(3, me.ships - g.drones);
  me.worlds = me.worlds.filter((c) => c !== coord);
  me.trust = Math.max(-100, me.trust - LOST_TRUST);
  clean(s, coord, at);
  const now = garrisonNow(s, coord, at), p = (s.planets[coord] ??= { alert: 0, alertAt: at, lostDrones: 0, lostTurrets: 0, lostAt: at, taken: 0, takenAt: at, adapted: 0 });
  p.lostDrones = now.drones; p.lostTurrets = now.turrets; p.lostAt = at;
  if (me.worlds.length) { addLog(s, "season", `${d.name} lost ${planetAt(s.seed, coord)!.name} to you, and will remember it.`, at); return; }
  me.out = at; me.flight = undefined; me.pact = undefined;
  s.ships.escort += 8; s.ships.striker += 6;
  if (s.factions) shiftTrust(s, "clans", 6);
  addLog(s, "season", `${d.name} has nothing left, and is out of the race. Part of the fleet comes over to you: 8 escorts and 6 strikers.`, at);
}

const grown = (s: FSave, n: number, now: number) => Math.round((n * (1 + 0.15 * dayOf(s, now))) / 10) * 10;
export const PACT_H = 144;
export const DEAL_EVERY_H = 36;
export const pactCost = (s: FSave, id: RivalId, now: number): Cost => ({ metals: Math.round((grown(s, 450, now) * (rivalsOf(s)[id]!.trust < 0 ? 1.5 : 1)) / 10) * 10 });
export const inciteCost = (s: FSave, now: number): Cost => ({ metals: grown(s, 500, now), data: grown(s, 40, now) });
/** What each of them sells. */
export function dealOf(s: FSave, id: RivalId, now: number): { text: string; cost: Cost; get: Cost; ships?: [ShipId, number]; note?: string } {
  if (id === "hale") { const c = shipsCost(s, "striker", 6), k = 1.15; return { text: "6 strikers from his own yard, ready at once", cost: { metals: Math.round((c.metals ?? 0) * k), minerals: Math.round((c.minerals ?? 0) * k) }, get: {}, ships: ["striker", 6] }; }
  if (id === "solenne") { const n = grown(s, 200, now); return { text: `${n} Data, no questions`, cost: { minerals: Math.round(n * 2.4) }, get: { data: n } }; }
  const n = grown(s, 500, now);
  return { text: `${n} Minerals that fell off a freighter`, cost: { metals: n }, get: { minerals: n }, note: "The freighter was from the Combine: −3 trust there." };
}
const their = (s: FSave, id: RivalId) => { const r = rivalsOf(s)[id]; if (!r?.worlds.length || r.out) throw new GameError("There is nobody to talk to."); return r; };
export function dealBlocked(s: FSave, id: RivalId, now: number): string | null {
  const r = their(s, id);
  return r.trust <= -40 ? `${rivalDef(id).short} won't trade with you any more.` : now < r.dealAt ? `Something new in ${Math.ceil((r.dealAt - now) / H)} h.` : null;
}
export function pactBlocked(s: FSave, id: RivalId, now: number): string | null {
  const r = their(s, id);
  return hasPact(s, id, now) ? `The pact holds for ${Math.ceil((r.pact! - now) / H)} h.` : r.raid && s.incoming?.id === r.raid ? "Too late: the ships are on their way." : r.trust <= -60 ? `${rivalDef(id).short} wants to see you lose, not pay.` : null;
}
function paid(s: FSave, cost: Cost, now: number) { if (!canPay(s.stock, cost)) throw new GameError("Not enough resources."); coolTo(s, now); s.stock = pay(s.stock, cost); }
export function trade(save: FSave, id: RivalId, now: number): FSave {
  const s = advance(save, now), why = dealBlocked(s, id, now), d = dealOf(s, id, now);
  if (why) throw new GameError(why);
  paid(s, d.cost, now);
  for (const k of ["metals", "minerals", "data"] as const) s.stock[k] += d.get[k] ?? 0;
  if (d.ships) s.ships[d.ships[0]] += d.ships[1];
  if (id === "rask" && s.factions) shiftTrust(s, "combine", -3);
  const r = their(s, id);
  r.dealAt = now + DEAL_EVERY_H * H;
  r.trust = Math.min(100, r.trust + 4);
  addLog(s, "season", `You traded with ${rivalDef(id).name}: ${d.text}.`, now);
  return s;
}
export function makePact(save: FSave, id: RivalId, now: number): FSave {
  const s = advance(save, now), why = pactBlocked(s, id, now);
  if (why) throw new GameError(why);
  paid(s, pactCost(s, id, now), now);
  const r = their(s, id);
  r.pact = now + PACT_H * H; r.plotting = false;
  r.trust = Math.min(100, r.trust + 8);
  addLog(s, "season", `You and ${rivalDef(id).name} leave each other alone for ${PACT_H / 24} days. That is what the paper says.`, now);
  return s;
}
/** Your word counts too: the others hear of it. */
export function endPact(save: FSave, id: RivalId, now: number): FSave {
  const s = advance(save, now), r = their(s, id);
  if (!hasPact(s, id, now)) throw new GameError("There is no pact.");
  r.pact = 0; r.plotting = false;
  for (const x of alive(s)) { const o = rivalsOf(s)[x]!; o.trust = Math.max(-100, o.trust - (x === id ? 25 : 5)); }
  addLog(s, "season", `You ended the pact with ${rivalDef(id).name}. The others took note.`, now);
  return s;
}
export const FOUND_OUT = 0.3;
export function incite(save: FSave, id: RivalId, foe: RivalId, now: number): FSave {
  const s = advance(save, now), r = their(s, id), f = their(s, foe);
  if (id === foe) throw new GameError("Pick somebody else.");
  if (r.grudge === foe) throw new GameError("They already have their eye on them.");
  if (r.trust <= -40) throw new GameError(`${rivalDef(id).short} won't take your money.`);
  paid(s, inciteCost(s, now), now);
  r.grudge = foe;
  const known = rand(s.seed + r.moves * 97 + f.moves * 13 + s.nextId) < FOUND_OUT;
  if (known) f.trust = Math.max(-100, f.trust - 20);
  addLog(s, "season", `${rivalDef(id).name} took your money, and is looking at ${rivalDef(foe).name}.${known ? ` ${rivalDef(foe).short} found out who paid: trust −20.` : ""}`, now);
  return s;
}
export const whereIs = (s: FSave, id: RivalId) => { const r = rivalsOf(s)[id]; return r?.worlds.map((c) => (sightAt(s, c) === "open" ? `${planetAt(s.seed, c)!.name} (${c})` : `somewhere near ${sightAt(s, c) === "dark" ? "the fog" : nameOfSystem(s, systemOf(c))}`)) ?? []; };
