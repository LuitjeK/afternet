// An honest forecast of a fight, before you send anybody (Plan 6). It plays the battle many times with the real
// rules and only with what you know: a rough scan gives a rough forecast, and no scan gives none.

import { rand } from "../rand";
import { battle, total, type Force } from "./combat";
import { SHIP_IDS, type ShipId } from "./config";
import { aftermath, approachFor, breakOff, cargoRoom, defenceAgainst, fleetSet, groundMods, helpGuess, holdBattle, holdHours, landingMods, ledMods, myMods, nextClaimCost, planets, power, raidMods, strikeDrones, strikeGuess, unseen, type FSave, type Raid, type Ships } from "./engine";
import { commanderOf, luck, pushed, studied } from "./fights";
import type { FactionId } from "./factions";
import { bonusOf, ringNow } from "./finale";
import { cutOf, jointHush, partnerShips, splitBattle } from "./joint";
import type { Cost } from "../config";
import { captainHold, captainOf } from "./captains";
import { mine } from "./breakthroughs";
import { readRaid } from "./generals";
import { meetBattle, type Lead } from "./raids";
import { APPROACHES, FORMATIONS, RING_FORMATION, gritOf, knownFormation, stands, type ApproachId, type Formation } from "./tactics";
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
  /** What a plunder brings home on average, for a planet whose loot you know. */
  loot?: number;
}

const RUNS = 80;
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
  const along = partner ? partnerShips(s, partner, send) : {}, keep = partner ? 1 - cutOf(partner, send, along) : 1;
  const all: Force = Object.fromEntries(SHIP_IDS.map((k) => [k, (send[k] ?? 0) + ((along as Partial<Ships>)[k] ?? 0)]));
  const range = ([lo, hi]: [number, number], r: number) => Math.round(lo + (hi - lo) * r);
  const mine_ = sent / Math.max(1, lostShips(all));
  // How they stand is only certain from a fresh defence scan.
  const form = now === undefined ? null : knownFormation(s, coord, now), any: Formation[] = ["wall", "swarm", "open"];
  const landers = !free && (send.lander ?? 0) > 0, there = p.intel.surface?.loot, all_ = there ? there.metals + there.minerals + there.data : 0;
  let claimed = 0, loot = 0;
  const results = times((seed, i) => {
    const them: Force = free ?? { drone: range(p.defence!.drones, rand(seed + 1)), turret: range(p.defence!.turrets, rand(seed + 2)) };
    const how = form ?? any[i % 3], fought = total(them) > 0, after = aftermath(s, { ...lead, form: how, fought, grit: gritOf(them) }), strikes = p.known === "remnant" ? strikeGuess(s, coord, after) : 0;
    const load = (left: Partial<Ships>) => { loot += Math.min(cargoRoom(s, left) * captainHold(captainOf(s, lead.captain)), all_ * keep) * after.loot; };
    // Holding on: a lander has to be left after the landing, and after their counterattack if it comes.
    const holds = (left: Partial<Ships>) => {
      if (!left.lander) return false;
      if (rand(seed + 3) >= strikes) return true;
      return (battle({ drone: strikeDrones(them.drone ?? 0, rand(seed + 4), after.strikeSize) }, { ...left }, seed + 13, raidMods(s), myMods(s)).defender.end.lander ?? 0) > 0;
    };
    if (!fought) { load(send); if (landers && holds(send)) claimed++; return { won: true, lost: 0 }; }
    const l = luck(seed), res = battle(all, them, seed, pushed(ledMods(s, lead, how, landingMods(s), false, coord), l.mine * (free ? 1 : studied(s, commanderOf(s, coord)))), pushed(stands(groundMods(s, free ? 0 : s.planets[coord]?.adapted ?? 0, coord), lead.approach, how), l.theirs), breakOff(lead));
    if (res.won) {
      const own = splitBattle({ ships: fleetSet(send), partner: partner && { id: partner, ships: fleetSet(along) } }, res).attacker;
      const back = (k: ShipId) => (mine(s, "lifeboats") ? Math.round((own.lost[k] ?? 0) / 3) : 0);
      const left = fleetSet(Object.fromEntries(SHIP_IDS.map((k) => [k, (own.end[k] ?? 0) + back(k)])));
      load(left);
      if (landers && holds(left)) claimed++;
    }
    const lost = lostShips(res.attacker.lost) * mine_;
    return { won: res.won && lostShips(res.attacker.end) > 0, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) };
  });
  return { ...sum(results, sent, !free && !p.defence!.exact), ...(landers ? { claim: claimed / RUNS } : {}), ...(there && !free ? { loot: Math.round(loot / RUNS) } : {}) };
}

/** The three approaches next to each other for one landing. Without an exact scan the hours and the level are a range. */
export interface LandingOption { id: ApproachId; odds: Forecast | null; /** chance that they call for help */ help: number; wait: [number, number]; hold: number; outpost: Cost; level: [number, number]; /** from the fight itself */ heat: number }
export function compareLandings(s: FSave, coord: string, send: Partial<Ships>, partner: FactionId | undefined, lead: Lead, now: number): LandingOption[] {
  const p = planets(s).find((x) => x.coord === coord)!, form = knownFormation(s, coord, now), price = nextClaimCost(s), held = p.colony?.occupier, d = p.defence;
  const grit = held ? [gritOf(held), gritOf(held)] : d ? [0, 1].map((i) => gritOf({ drone: d.drones[i], turret: d.turrets[i] })) : [0, 1];
  return APPROACHES.map(({ id }) => {
    const at = (g: number) => { const l = { ...lead, approach: id, grit: g }; return { a: approachFor(s, l, coord), after: aftermath(s, { ...l, form: form ?? "wall", fought: true }) }; };
    const lo = at(grit[0]), hi = at(grit[1]), { a, after } = at((grit[0] + grit[1]) / 2), hidden = !partner && !a.wait && unseen(send);
    return {
      id, odds: forecastLanding(s, coord, send, partner, { ...lead, approach: id }, now), help: hidden ? 0 : helpGuess(s, coord, a.help) * jointHush(partner && { id: partner, ships: fleetSet({}) }), wait: [lo.a.wait, hi.a.wait], hold: holdHours(s, coord, after.hold),
      outpost: { metals: Math.round((price.metals ?? 0) * after.outpost), minerals: Math.round((price.minerals ?? 0) * after.outpost) }, level: [lo.after.level, hi.after.level], heat: hidden ? 0 : a.heat + (form ? FORMATIONS[form].heat : 0),
    };
  });
}

/** The raid that is coming, against what stands there now. Losing means they get through, not that all is lost. */
export function forecastRaid(s: FSave, r: Raid): Forecast {
  const def = defenceAgainst(s, r);
  const results = times((seed) => {
    const res = holdBattle(s, r, def, seed), left = res.attacker.end;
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
  const known = readRaid(s, r), any: Formation[] = ["wall", "swarm", "open"];
  return sum(times((seed, i) => { const res = meetBattle(s, out, r, seed, lead, known ?? any[i % 3]), lost = lostShips(res.attacker.lost); return { won: res.won, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) }; }), sent, false);
}

/** An attack on the ring of The Bastion that stands. */
export function forecastSiege(s: FSave, send: Record<ShipId, number>, now: number, lead: Lead = {}): Forecast | null {
  const ring = ringNow(s, now), sent = lostShips(send);
  if (!ring || !sent) return null;
  const b = bonusOf(s), m = ledMods(s, lead, RING_FORMATION[s.war!.siege.ring]), mods = { ...m, attack: m.attack * (1 + b), hull: m.hull * (1 + b / 2), shield: projectOn(s, "sector_shield") ? 0.2 : 0 };
  return sum(times((seed) => {
    const res = battle({ ...send }, { drone: ring.drones, turret: ring.turrets }, seed, mods, stands({ attack: 1, hull: 1, shield: 0 }, lead.approach, RING_FORMATION[s.war!.siege.ring], "ring"), breakOff(lead)), lost = lostShips(res.attacker.lost);
    return { won: res.won, lost: Math.round(mine(s, "lifeboats") ? (lost * 2) / 3 : lost) };
  }), sent, false);
}
