// Raids on their way (Plan 6, 3.3). A raid leaves one Remnant world and flies system by system along the lanes.
// You can catch it in between, hold it up, or attack the world it left, which is nearly empty meanwhile.

import { othersAt } from "./rivals";
import { rand } from "../rand";
import { battle, total, type Force } from "./combat";
import { SHIP_IDS } from "./config";
import { systemOf } from "./colonies";
import { canPay, pay } from "../economy";
import { BURN_TIME, GameError, breakOff, addLog, addReport, advance, battleSides, coolTo, fleetSet, flightFuel, flightMinutes, goHome, landingMods, ledMods, raidMods, salvageFrom, shipCount, surviveBattle, takeId, type Fleet, type Led, type FSave, type Raid, type Ships } from "./engine";
import { afterFight, captainOf, checkCaptain, didDeed } from "./captains";
import { lessonFrom, luck, momentOf, pushed, spend, studied } from "./fights";
import { generalMet, knowsWeakness, openFlank } from "./generals";
import { FORMATIONS, RAID_SALVAGE, planLine, raidFormation, stands, type ApproachId } from "./tactics";
import { react } from "./factions";
import { sightAt } from "./fog";
import { worlds } from "./front";
import { route } from "./map";
import { flightNeeds, missing } from "./needs";
import { coordOf, planetAt } from "./sector";

const H = 3_600_000;
export type HuntMode = "catch" | "delay";
/** Strength that stays behind on the world a raid left. */
export const EMPTY_HOME = 0.4;
export const DELAY_H = 6;
/** Holding a raid up takes a quarter of its number, costs you a quarter of what you send, and them a tenth. */
export const DELAY_NEED = 0.25;
export const DELAY_COST = 0.25;
export const DELAY_HURT = 0.1;
/** Between two raids that heat brings on. Plans and the last raid don't wait for it. */
export const RAID_REST_H = 36;
/** A standing order only sends ships that will probably win. */
export const MEET_ODDS = 0.6;

const endOf = (r: Raid) => (r.target ? systemOf(r.target) : 1);
/** The systems it flies through, both ends included. */
export const raidRoute = (r: Raid) => route(r.home ? systemOf(r.home) : 9, endOf(r));

/** The world a raid leaves from: far enough for a chase, and one you may know if there is a choice. */
export function raidHome(s: FSave, target: string | undefined, seed: number): string | undefined {
  const to = target ? systemOf(target) : 1, jumps = (n: number) => route(n, to).length;
  const all = worlds(s).filter((p) => p.owner === "remnant" && !s.colonies[p.coord] && !othersAt(s, p.coord));
  const far = all.filter((p) => jumps(p.system) >= 3 && jumps(p.system) <= 4), seen = far.filter((p) => sightAt(s, p.coord) !== "dark");
  const pool = seen.length ? seen : far.length ? far : all.filter((p) => p.system !== to);
  return (pool[Math.floor(rand(seed) * pool.length)] ?? all[0])?.coord;
}

/** When it passes a system. */
export function passAt(r: Raid, system: number): number | null {
  const way = raidRoute(r), i = way.indexOf(system);
  return i < 0 || way.length < 2 ? null : r.launchedAt + ((r.arrivesAt - r.launchedAt) * i) / (way.length - 1);
}
/** Where you can still meet it: systems you can find, between its home and its goal. */
export const meetPoints = (s: FSave, r: Raid, now: number) =>
  raidRoute(r).slice(1, -1).map((system) => ({ system, at: passAt(r, system)! })).filter((p) => p.at > now && sightAt(s, coordOf(p.system, 1)) !== "dark");

const warships = (ships: Partial<Ships>): Ships => fleetSet({ ...ships, lander: 0 });
export const delayNeeds = (r: Raid) => Math.max(2, Math.ceil(total(r.force) * DELAY_NEED));

/** Can these ships be there in time, and what does it cost? They only burn hard if they must. */
export function meetPlan(s: FSave, r: Raid, system: number, ships: Partial<Ships>, mode: HuntMode, now: number, captain?: string) {
  const send = warships(ships), coord = coordOf(system, 1), pass = passAt(r, system) ?? 0;
  const slow = flightMinutes(s, coord, send, false, captain) * 60_000, burn = now + slow > pass, travel = burn ? slow * BURN_TIME : slow, fuel = flightFuel(s, coord, send, burn);
  const why = !meetPoints(s, r, now).some((p) => p.system === system) ? "The raid doesn't pass there any more."
    : shipCount(send) === 0 ? "Pick at least one warship."
    : missing(s, flightNeeds(s, coord))
    ?? (s.fleets.some((f) => f.hunt?.raid === r.id && f.phase === "out" && systemOf(f.coord) === system) ? "A fleet is already waiting for them there."
    : now + travel > pass ? "Too far: they would be past before your ships arrive."
    : mode === "delay" && r.delayed ? "They won't fall for that twice."
    : mode === "delay" && shipCount(send) < delayNeeds(r) ? `Holding them up takes at least ${delayNeeds(r)} ships.`
    : !canPay(s.stock, fuel) ? "Not enough Minerals for fuel." : null);
  return { why, burn, fuel, travel, pass };
}

export interface Lead { approach?: ApproachId; /** turn around at 40% losses */ retreat?: boolean; captain?: string }
function send(s: FSave, r: Raid, system: number, ships: Partial<Ships>, mode: HuntMode, now: number, seed: number, lead: Lead = {}) {
  const out = warships(ships), p = meetPlan(s, r, system, out, mode, now, lead.captain);
  s.stock = pay(s.stock, p.fuel);
  for (const k of SHIP_IDS) s.ships[k] -= out[k];
  // They leave base now and lie in wait, so the flight on the map ends when the raid passes.
  s.fleets.push({ id: takeId(s, "f"), coord: coordOf(system, 1), ships: out, seed, launchedAt: p.pass - p.travel, arrivesAt: p.pass, phase: "out", cargo: { metals: 0, minerals: 0, data: 0 }, hunt: { raid: r.id, mode }, ...lead, ...(p.burn ? { burn: true } : {}) });
}

export function intercept(save: FSave, system: number, ships: Partial<Ships>, mode: HuntMode, now: number, seed = Math.floor(Math.random() * 2 ** 31), lead: Lead = {}): FSave {
  const s = advance(save, now), r = s.incoming;
  if (!r) throw new GameError("No raid is on its way.");
  const out = warships(ships);
  if (SHIP_IDS.some((k) => out[k] < 0 || out[k] > s.ships[k] || !Number.isInteger(out[k]))) throw new GameError("You don't have that many ships at home.");
  checkCaptain(s, lead.captain, now);
  const { why } = meetPlan(s, r, system, out, mode, now, lead.captain);
  if (why) throw new GameError(why);
  send(s, r, system, out, mode, now, seed, lead);
  return s;
}

/** The fight between the systems. You were waiting for them, so you fire first. There are no turrets here. */
export function meetBattle(s: FSave, ships: Force, r: Raid, seed: number, lead: Led & Pick<Lead, "retreat"> = {}, form = raidFormation(r)) {
  const m = ledMods(s, lead, form, landingMods(s), true), l = luck(seed);
  return battle(ships, r.force, seed, { ...m, attack: m.attack * openFlank(s, r) * l.mine * studied(s, r.general), first: true }, { ...pushed(stands(raidMods(s), lead.approach, form, "raid"), l.theirs), first: false }, breakOff(lead));
}

/** How much of the wrecks you can use, by your approach and how they flew. */
export const raidSalvage = (r: Raid, id?: ApproachId) => (id ? RAID_SALVAGE[id] * FORMATIONS[raidFormation(r)].raid.salvage : 1);

/** They arrive later. Whoever else is waiting for them waits along. */
function holdUp(s: FSave, r: Raid, but: Fleet) {
  r.delayed = true;
  r.launchedAt += DELAY_H * H;
  r.arrivesAt += DELAY_H * H;
  for (const o of s.fleets) if (o !== but && o.phase === "out" && o.hunt?.raid === r.id) { o.launchedAt += DELAY_H * H; o.arrivesAt += DELAY_H * H; }
}

/** Your ships and the raid are in the same place. */
export function meetRaid(s: FSave, f: Fleet) {
  const at = f.arrivesAt, r = s.incoming, where = systemOf(f.coord);
  if (!r || r.id !== f.hunt!.raid) { addLog(s, "raid", "Your ambush waited for a raid that never came.", at); goHome(s, f, at); return; }
  coolTo(s, at);
  didDeed(s, f.captain, "catch", at);
  if (f.hunt!.mode === "delay") {
    const cost = Math.ceil(shipCount(f.ships) * DELAY_COST);
    let left = cost;
    for (const k of [...SHIP_IDS].sort((a, b) => f.ships[b] - f.ships[a])) { const n = Math.min(left, Math.ceil(f.ships[k] * DELAY_COST)); f.ships[k] -= n; left -= n; }
    const gone = cost - left;
    s.stats.shipsLost += gone;
    if (r.general === "thief" && knowsWeakness(s, "thief")) {
      s.incoming = null;
      s.stats.raidsSurvived++;
      s.stats.caught = (s.stats.caught ?? 0) + 1;
      generalMet(s, r.general, true, at);
      addLog(s, "raid", `Toller saw ships he hadn't counted on and turned his raid around, as you knew he would. It cost you ${gone} ship${gone === 1 ? "" : "s"}.`, at);
      goHome(s, f, at);
      return;
    }
    r.force = { drone: Math.max(1, Math.round((r.force.drone ?? 0) * (1 - DELAY_HURT))), raider: Math.max(1, Math.round((r.force.raider ?? 0) * (1 - DELAY_HURT))) };
    holdUp(s, r, f);
    addLog(s, "raid", `Your ships led the raid astray. It arrives ${DELAY_H} hours later and a little smaller. It cost you ${gone} ship${gone === 1 ? "" : "s"}.`, at);
    goHome(s, f, at);
    return;
  }
  const before = shipCount(f.ships), res = meetBattle(s, { ...f.ships }, r, f.seed, f), gone = surviveBattle(s, f, res), lost = shipCount(gone), won = res.won;
  s.stats.shipsLost += lost;
  afterFight(s, f.captain, { won, share: lost / before, wiped: shipCount(f.ships) === 0, where: r.home, seed: f.seed }, at);
  const salvage = salvageFrom(s, res.defender.lost, raidSalvage(r, f.approach));
  if (won) {
    s.incoming = null;
    s.stats.raidsSurvived++;
    s.stats.raidsRepelled++;
    s.stats.caught = (s.stats.caught ?? 0) + 1;
    generalMet(s, r.general, true, at);
    react(s, "raidBroken");
  } else r.force = res.defender.end;
  const late = !won && f.approach === "siege" && !r.delayed;
  if (late) holdUp(s, r, f);
  const body = won ? `The raid was destroyed on its way. You lost ${lost} ship${lost === 1 ? "" : "s"} and salvaged ${salvage} Metals.`
    : `${res.fled ? "Your ships broke off, as you ordered. " : ""}The raid fought its way through, with ${res.defender.end.drone ?? 0} drones and ${res.defender.end.raider ?? 0} raiders left. You lost ${lost} ship${lost === 1 ? "" : "s"} and salvaged ${salvage} Metals.${late ? ` You held them up: they arrive ${DELAY_H} hours later.` : ""}`;
  const facts = { moment: momentOf(s, f.seed, { captain: f.captain, general: r.general }), cast: { where: "meet" as const, approach: f.approach, captain: captainOf(s, f.captain)?.name, general: r.general, form: raidFormation(r) }, offer: lessonFrom(res.defender.start, res.defender.lost, at, r.general) };
  spend(s, r.general);
  addReport(s, { ...facts, at, kind: "battle", title: won ? "Raid caught" : "The raid broke through", body: body + planLine(f.approach, raidFormation(r)), won, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: battleSides(res, "attacker") });
  addLog(s, "raid", `In system ${where}: ${body}`, at);
  goHome(s, f, at);
}

/** You won on the world they came from: there is nothing left to go back to. */
export function homeLost(s: FSave, coord: string, at: number) {
  if (s.incoming?.home !== coord) return;
  generalMet(s, s.incoming.general, true, at);
  s.incoming = null;
  s.stats.raidsSurvived++;
  s.stats.caught = (s.stats.caught ?? 0) + 1;
  addLog(s, "raid", `You took ${planetAt(s.seed, coord)!.name} while its ships were out. The raid turned around and scattered.`, at);
}

/** Standing order: half the warships wait for the raid where it passes first, if they will probably win. */
export function meetByOrder(s: FSave, at: number) {
  const r = s.incoming!, half = warships(Object.fromEntries(SHIP_IDS.map((k) => [k, Math.floor(s.ships[k] / 2)])));
  const spot = shipCount(half) ? meetPoints(s, r, at).find((p) => !meetPlan(s, r, p.system, half, "catch", at).why) : undefined;
  const wins = spot ? Array.from({ length: 24 }, (_, i) => meetBattle(s, half, r, 9001 + i * 389)).filter((b) => b.won).length / 24 : 0;
  const why = !shipCount(half) ? "there are no warships at home" : !spot ? "nobody can reach its path in time" : wins < MEET_ODDS ? "half your warships would probably lose" : null;
  if (why) { addLog(s, "raid", `Standing order: the raid was not met on its way, because ${why}.`, at); return; }
  send(s, r, spot!.system, half, "catch", at, r.seed + 7);
  addLog(s, "raid", `Standing order: ${shipCount(half)} ships left to catch the raid on its way.`, at);
}
