// The Leviathan (Plan 7, 6.1): something old that belongs to nobody. It crosses the sector one system at a time, towards
// the strongest smell of wrecks, and everybody runs. Where it stops, garrisons are eaten and colonies fall silent for a
// while. Nothing is ever lost to it. You can lay out wrecks and lead it: into a Remnant fortress, or away from you.

import type { Cost } from "../config";
import { canPay, pay } from "../economy";
import { rand } from "../rand";
import { overhear } from "./channel";
import { activeColonies, nameOfSystem, systemOf } from "./colonies";
import { LANES, SYSTEM_COUNT } from "./config";
import { GameError, addLog, advance, coolTo, garrisonNow, theName, type FSave } from "./engine";
import { FACTIONS, factionAt } from "./factions";
import { ringNow } from "./finale";
import { sightAt } from "./fog";
import { worlds } from "./front";
import { GENERALS } from "./generals";
import { recount } from "./kinds";
import { rivalAt } from "./rivals";
import { lifeOf } from "./neighbours";
import { wonAt } from "./plans";
import { dayOf } from "./season";
import { coordOf } from "./sector";

const H = 3_600_000;
export interface Leviathan { system: number; from: number; leftAt: number; arrivesAt: number; here: boolean; leavesAt: number; moves: number }
/** First heard of on day 7, two days before it comes out of the dark. */
export const FIRST_H = 6.5 * 24;
export const COMING_H = 48;
export const STAY_H = 30;
export const SWIM_H = 14;
/** What it leaves of a garrison. They rebuild it, like after a fight. */
export const EATS_DRONES = 0.6;
export const EATS_TURRETS = 0.4;
export const EATS_RING = 0.3;
export const BAIT = 60;
export const BAIT_EVERY_H = 20;

export const leviathanOf = (s: FSave) => s.world?.leviathan ?? null;
/** It lies over this system now: nothing works there and nobody dares to come. */
export const underIt = (s: FSave, coord: string) => { const l = leviathanOf(s); return !!l?.here && l.system === systemOf(coord); };
/** Nobody lands there at that moment. */
export const itShuts = (s: FSave, coord: string, at: number) => { const l = leviathanOf(s); return l && l.system === systemOf(coord) && at >= l.arrivesAt && at < (l.here ? l.leavesAt : l.arrivesAt + STAY_H * H) ? (l.here ? l.leavesAt : l.arrivesAt + STAY_H * H) : null; };
export const smellOf = (s: FSave, system: number) => Math.round(s.world?.wrecks?.[system] ?? 0);
export const nextTo = (n: number) => LANES.flatMap(([a, b]) => (a === n ? [b] : b === n ? [a] : []));
/** Where it goes next as things are now. Equal smells: it swims on instead of back, and it avoids the guns of The Bastion. */
export function headsFor(s: FSave): number | null {
  const l = leviathanOf(s);
  if (!l) return null;
  const luck = (n: number) => rand(s.seed + 71003 + l.moves * 131 + n * 17);
  return nextTo(l.system).map((n) => ({ n, w: smellOf(s, n) + luck(n) - (n === l.from ? 5 : 0) - (n === SYSTEM_COUNT ? 7 : 0) })).sort((a, b) => b.w - a.w)[0]?.n ?? null;
}
/** Every fight leaves something behind that it can smell. */
export function scatter(s: FSave, system: number, ships: number) {
  if (!s.world || ships < 1) return;
  const w = (s.world.wrecks ??= {});
  w[system] = Math.min(150, (w[system] ?? 0) + ships);
}
const Where = (s: FSave, n: number) => (sightAt(s, coordOf(n, 1)) === "dark" ? "a place in the fog" : nameOfSystem(s, n));

function eat(s: FSave, l: Leviathan, at: number) {
  const seen = sightAt(s, coordOf(l.system, 1)) === "open", yours = activeColonies(s).filter((c) => systemOf(c.coord) === l.system);
  let eaten = 0;
  for (const p of worlds(s)) {
    if (p.system !== l.system) continue;
    const who = factionAt(s, p.coord);
    if (who) { const life = lifeOf(s, who); s.factions!.of[who].life = { ...life, strength: Math.max(5, life.strength - 10) }; continue; }
    const other = rivalAt(s, p.coord);
    if (other) { const r = s.world!.rivals![other]!; r.ships = Math.max(4, r.ships * 0.8); continue; }
    if (p.owner !== "remnant" || s.colonies[p.coord]) continue;
    const now = garrisonNow(s, p.coord, at), d = Math.round(now.drones * EATS_DRONES), t = Math.round(now.turrets * EATS_TURRETS);
    const st = (s.planets[p.coord] ??= { alert: 0, alertAt: at, lostDrones: 0, lostTurrets: 0, lostAt: at, taken: 0, takenAt: at, adapted: 0 });
    // What they had lost before and not rebuilt yet stays lost.
    const full = garrisonNow({ ...s, planets: { ...s.planets, [p.coord]: { ...st, lostDrones: 0, lostTurrets: 0 } } }, p.coord, at);
    st.lostDrones = full.drones - now.drones + d; st.lostTurrets = full.turrets - now.turrets + t; st.lostAt = at;
    recount(s, p.coord, 1 - EATS_DRONES, 1 - EATS_TURRETS);
    eaten += d + t;
    if (s.world!.front.dug[p.coord]) delete s.world!.front.dug[p.coord];
    wonAt(s, p.coord, at);
  }
  for (const g of GENERALS) { const x = s.world!.lords?.[g.id]; if (x?.here && systemOf(x.coord) === l.system) { x.leavesAt = at; if (seen) addLog(s, "season", `${g.name} saw it coming, and ran.`, at); } }
  if (l.system === SYSTEM_COUNT && s.war && !s.ending) {
    const ring = ringNow(s, at);
    if (ring) { const d = Math.round(ring.drones * EATS_RING), t = Math.round(ring.turrets * EATS_RING); s.war.siege = { ...s.war.siege, drones: ring.drones - d, turrets: ring.turrets - t, at }; eaten += d + t; }
  }
  if (s.world!.wrecks) s.world!.wrecks[l.system] = 0;
  addLog(s, "event", `The Leviathan lies over ${Where(s, l.system)}.${eaten && (seen || l.system === SYSTEM_COUNT) ? ` It ate ${eaten} drones and guns of the Remnant.` : ""}${yours.length ? ` Your ${yours.length === 1 ? "colony there has" : "colonies there have"} switched everything off, and wait${yours.length === 1 ? "s" : ""} in the dark. Nothing is lost.` : ""} It stays about ${STAY_H} h.`, at);
}
export function leviathanEvent(s: FSave): { at: number; run: () => void } {
  const l = leviathanOf(s), w = s.world!;
  if (!l) { const at = Math.max(s.stockAt, s.createdAt + FIRST_H * H); return { at, run: () => {
    const system = 6 + Math.floor(rand(s.seed + 71001) * 3);
    w.leviathan = { system, from: 0, leftAt: at, arrivesAt: at + COMING_H * H, here: false, leavesAt: 0, moves: 0 };
    addLog(s, "event", `Something is coming in from the dark, larger than any ship. The Drift call it the Leviathan, and they are packing. It reaches ${Where(s, system)} in ${COMING_H} h. It eats wrecks, and it follows the smell.`, at);
    overhear(s, at, "drift", "Put your lamps out. It is back. It was old when my grandmother's grandmother saw it.");
  } }; }
  if (!l.here) return { at: l.arrivesAt, run: () => { coolTo(s, l.arrivesAt); l.here = true; l.leavesAt = l.arrivesAt + STAY_H * H; eat(s, l, l.arrivesAt); } };
  return { at: l.leavesAt, run: () => {
    const at = l.leavesAt, to = headsFor(s)!, left = l.system, smelled = smellOf(s, to) >= 8;
    coolTo(s, at);
    Object.assign(l, { system: to, from: left, leftAt: at, arrivesAt: at + SWIM_H * H, here: false, moves: l.moves + 1 });
    // Old wrecks cool down.
    for (const n of Object.keys(w.wrecks ?? {})) w.wrecks![Number(n)] = Math.floor(w.wrecks![Number(n)] * 0.7);
    addLog(s, "event", `The Leviathan leaves ${Where(s, left)} and swims to ${Where(s, to)}, there in ${SWIM_H} h.${smelled ? " It smells wrecks." : ""}${activeColonies(s).some((c) => systemOf(c.coord) === to) ? " You have a colony there: it will fall silent for a while." : ""}`, at);
  } };
}

// ---------- leading it ----------

export const baitCost = (s: FSave, now: number): Cost => ({ metals: Math.round((400 * (1 + 0.12 * dayOf(s, now))) / 10) * 10 });
export function baitBlocked(s: FSave, system: number, now: number): string | null {
  const l = leviathanOf(s), ready = s.world?.baitAt ?? 0;
  if (!l) return "There is nothing to lead.";
  if (s.ending) return "This season is over.";
  if (!nextTo(l.system).includes(system)) return "It can't smell that far.";
  return now < ready ? `Your crews are still dumping the last load. Ready in ${Math.ceil((ready - now) / H)} h.` : null;
}
/** Tow old hulls to a system next to it. The Drift don't like it: those hulls had names. */
export function layBait(save: FSave, system: number, now: number): FSave {
  const s = advance(save, now), why = baitBlocked(s, system, now), cost = baitCost(s, now);
  if (why) throw new GameError(why);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough Metals.");
  s.stock = pay(s.stock, cost);
  scatter(s, system, BAIT);
  s.world!.baitAt = now + BAIT_EVERY_H * H;
  const neighbour = FACTIONS.find((f) => worlds(s).some((p) => p.system === system && factionAt(s, p.coord) === f.id));
  addLog(s, "event", `Your crews left a trail of old hulls near ${Where(s, system)}.${neighbour ? ` ${theName(neighbour.id).replace(/^t/, "T")} live there, and they noticed.` : ""}`, now);
  if (neighbour) s.factions!.of[neighbour.id].trust = Math.max(-100, s.factions!.of[neighbour.id].trust - 6);
  return s;
}
