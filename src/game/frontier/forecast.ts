// An honest forecast of a fight, before you send anybody (Plan 6). It plays the battle many times with the real
// rules and only with what you know: a rough scan gives a rough forecast, and no scan gives none.

import { rand } from "../rand";
import { battle, total, type Force, type Mods } from "./combat";
import { SHIP_IDS, type ShipId } from "./config";
import { defenceAgainst, fleetSet, groundMods, guardMods, ledMods, myMods, planets, power, raidMods, strikeDrones, strikeGuess, type FSave, type Raid, type Ships } from "./engine";
import type { FactionId } from "./factions";
import { bonusOf, ringNow } from "./finale";
import { partnerShips, splitBattle } from "./joint";
import { mine } from "./breakthroughs";
import { meetBattle, type Lead } from "./raids";
import { RING_FORMATION, knownFormation, type Formation } from "./tactics";
import { projectOn } from "./war";

export interface Forecast {
  /** Share of the fights you win, 0 to 1. */
  win: number;
  /** Your own ships lost: a good day and a bad day. */
  loss: [number, number];
  /** The part of that force that is lost on average, 0 to 1. */
  share: number;
  /** Based on an estimate, so the truth can lie outside it. */
  rough: boolean;
  /** With landers: the chance that one of them survives and the planet becomes yours, 0 to 1. */
  claim?: number;
}

const RUNS = 48;
const lostShips = (f: Force) => SHIP_IDS.reduce((a, k) => a + (f[k] ?? 0), 0);

function sum(results: { won: boolean; lost: number }[], sent: number, rough: boolean): Forecast {
  const lost = results.map((r) => r.lost).sort((a, b) => a - b), at = (q: number) => lost[Math.round(q * (lost.length - 1))];
  return { win: results.filter((r) => r.won).length / results.length, loss: [at(0.1), at(0.9)], share: sent ? lost.reduce((a, b) => a + b, 0) / lost.length / sent : 0, rough };
}
const times = <T,>(f: (seed: number, i: number) => T) => Array.from({ length: RUNS }, (_, i) => f(7001 + i * 389, i));

/** A landing, or freeing one of your own planets. Null when you know nothing about who waits there. */
export function forecastLanding(s: FSave, coord: string, send: Partial<Ships>, partner?: FactionId, lead: Lead = {}, now?: number): Forecast | null {
  const p = planets(s).find((x) => x.coord === coord)!, sent = lostShips(send);
  if (!sent) return null;
  const free = p.colony?.occupier;
  if (p.colony && !free) return null;
  if (!free && !p.defence) return p.known === "wild" ? { win: 1, loss: [0, 0], share: 0, rough: false, ...(send.lander ? { claim: 1 } : {}) } : null;
  const along = partner ? partnerShips(s, partner, send) : {};
  const all: Force = Object.fromEntries(SHIP_IDS.map((k) => [k, (send[k] ?? 0) + ((along as Partial<Ships>)[k] ?? 0)]));
  const range = ([lo, hi]: [number, number], r: number) => Math.round(lo + (hi - lo) * r);
  const mine_ = sent / Math.max(1, lostShips(all));
  // How they stand is only certain from a fresh defence scan.
  const form = now === undefined ? null : knownFormation(s, coord, now), any: Formation[] = ["wall", "swarm", "open"];
  const landers = !free && (send.lander ?? 0) > 0, strikes = p.known === "remnant" ? strikeGuess(s, coord) : 0;
  let claimed = 0;
  const results = times((seed, i) => {
    const them: Force = free ?? { drone: range(p.defence!.drones, rand(seed + 1)), turret: range(p.defence!.turrets, rand(seed + 2)) };
    // Holding on: a lander has to be left after the landing, and after their counterattack if it comes.
    const holds = (left: Partial<Ships>) => {
      if (!left.lander) return false;
      if (rand(seed + 3) >= strikes) return true;
      return (battle({ drone: strikeDrones(them.drone ?? 0, rand(seed + 4)) }, { ...left }, seed + 13, raidMods(s), myMods(s)).defender.end.lander ?? 0) > 0;
    };
    if (!total(them)) { if (landers && holds(send)) claimed++; return { won: true, lost: 0 }; }
    const res = battle(all, them, seed, ledMods(s, lead, form ?? any[i % 3]), groundMods(s, free ? 0 : s.planets[coord]?.adapted ?? 0));
    if (landers && res.won) {
      const own = splitBattle({ ships: fleetSet(send), partner: partner && { id: partner, ships: fleetSet(along) } }, res).attacker;
      const back = (k: ShipId) => (mine(s, "lifeboats") ? Math.round((own.lost[k] ?? 0) / 3) : 0);
      if (holds(fleetSet(Object.fromEntries(SHIP_IDS.map((k) => [k, (own.end[k] ?? 0) + back(k)]))))) claimed++;
    }
    const lost = lostShips(res.attacker.lost) * mine_;
    return { won: res.won && lostShips(res.attacker.end) > 0, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) };
  });
  return { ...sum(results, sent, !free && !p.defence!.exact), ...(landers ? { claim: claimed / RUNS } : {}) };
}

/** The raid that is coming, against what stands there now. Losing means they get through, not that all is lost. */
export function forecastRaid(s: FSave, r: Raid): Forecast {
  const def = defenceAgainst(s, r), mods: Mods = guardMods(s, r.target ? mine(s, "shared_shield") : true);
  const results = times((seed) => {
    const res = battle(r.force, def, seed, raidMods(s), mods), left = res.attacker.end;
    // The same tests as when it really lands (engine.ts).
    const held = r.target ? !(total(left) > 0 && power(left) > power(res.defender.end)) : (left.raider ?? 0) === 0;
    return { won: held, lost: lostShips(res.defender.lost) };
  });
  return sum(results, lostShips(def), false);
}

/** Lying in wait for a raid between the systems. */
export function forecastMeet(s: FSave, send: Partial<Ships>, r: Raid, lead: Lead = {}): Forecast | null {
  const out = { ...send, lander: 0 }, sent = lostShips(out);
  if (!sent) return null;
  return sum(times((seed) => { const res = meetBattle(s, out, r, seed, lead), lost = lostShips(res.attacker.lost); return { won: res.won, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) }; }), sent, false);
}

/** An attack on the ring of The Bastion that stands. */
export function forecastSiege(s: FSave, send: Record<ShipId, number>, now: number, lead: Lead = {}): Forecast | null {
  const ring = ringNow(s, now), sent = lostShips(send);
  if (!ring || !sent) return null;
  const b = bonusOf(s), m = ledMods(s, lead, RING_FORMATION[s.war!.siege.ring]), mods = { ...m, attack: m.attack * (1 + b), hull: m.hull * (1 + b / 2), shield: projectOn(s, "sector_shield") ? 0.2 : 0 };
  return sum(times((seed) => {
    const res = battle({ ...send }, { drone: ring.drones, turret: ring.turrets }, seed, mods), lost = lostShips(res.attacker.lost);
    return { won: res.won, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) };
  }), sent, false);
}
