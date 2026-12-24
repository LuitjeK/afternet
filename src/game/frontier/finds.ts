// Strange signals (Plan 6, 1.2). Every system but yours hides one thing, another one each season. You see it once you
// know the system, but only a fleet that goes there finds out what it is. Then you choose on the spot.

import { canPay, pay } from "../economy";
import type { Cost } from "../config";
import { rand } from "../rand";
import { battle, total } from "./combat";
import { MAX_CAPTAINS, afterFight, captainMods, captainSpeed, captainOf, checkCaptain, recruit } from "./captains";
import { LANDING_WAIT_H, LANES, MAX_ROLE_LEVEL, SHIP_IDS, SYSTEM_COUNT } from "./config";
import { activeColonies, nameOfSystem } from "./colonies";
import { GameError, addLog, addReport, advance, battleSides, coolTo, fleetFuel, fleetMinutes, fleetSet, fullIntel, goHome, landingMods, raidMods, shipCount, surviveBattle, takeId, type FSave, type Fleet, type Ships } from "./engine";
import { factionAt, shiftTrust, type FactionId } from "./factions";
import { sightAt, sightOf } from "./fog";
import { rogueAt, secretsOf } from "./secrets";
import { worlds } from "./front";
import { flightNeeds, missing } from "./needs";
import { actAt, dayOf } from "./season";
import { coordOf, planetAt } from "./sector";

const H = 3_600_000;
export type FindKind = "wreck" | "ambush" | "station" | "people" | "rogue";
export interface Found { kind: FindKind; at: number; choice: string }
const KINDS: FindKind[] = ["wreck", "ambush", "station", "people"];

/** Every kind twice, in an order of its own each season. */
const ORDER = new Map<number, FindKind[]>();
export function findIn(seed: number, system: number): FindKind {
  let list = ORDER.get(seed);
  if (!list) {
    list = [...KINDS, ...KINDS].map((k, i) => ({ k, r: rand(seed + 60013 + i * 47) })).sort((a, b) => a.r - b.r).map((x) => x.k);
    ORDER.set(seed, list);
  }
  return list[system - 2];
}
/** What a fleet finds there now: the dark world comes before anything else (secrets.ts). */
export const findHere = (s: FSave, system: number): FindKind => (rogueAt(s) === system ? "rogue" : findIn(s.seed, system));
export const findOf = (s: FSave, f: Fleet): FindKind => (f.rogue ? "rogue" : findIn(s.seed, f.find!));
/** What your sensors make of it. Read well: a trap sounds almost right. */
export const HINT: Record<FindKind, string> = {
  wreck: "Something large, turning slowly. It gives off no heat at all.",
  ambush: "A call for help. It repeats itself, word for word, every eleven minutes.",
  station: "A beacon on a frequency nobody has used for ninety years.",
  people: "A call for help, and faint lights. Every message is a little different.",
  rogue: "A whole world without a sun. It is only passing through.",
};
export const FIND_TITLE: Record<FindKind, string> = { wreck: "A wreck the size of a town", ambush: "The call for help was bait", station: "An abandoned station", people: "They thought they were the last", rogue: "The dark world" };
export const FIND_TEXT: Record<FindKind, string> = {
  wreck: "It carried ten thousand people once. The log ends in the middle of a word. The hull is worth a fortune, and one hangar still has air.",
  ambush: "There is a transmitter, bolted to a rock. Behind the rock are drones, and they have just switched on their engines.",
  station: "The lights come on when you dock. Somebody kept this place running for a very long time, and then stopped. The reactor hums, unevenly.",
  people: "Four hundred people in a hollow moon, three generations in the dark. They hid from the Remnant so well that everybody else forgot them too.",
  rogue: "Black ice, and under it streets. Your lamps are the first light here in a very long time. The core is still warm, and there is a wall as long as a coast, covered in writing.",
};
export const signals = (s: FSave) => sightOf(s).flatMap((x, i) => (i > 0 && x !== "dark" && rogueAt(s) === i + 1 ? [i + 1] : i > 0 && x === "open" && !s.finds?.[i + 1] ? [i + 1] : []));

const grown = (s: FSave, n: number, at: number) => Math.round((n * (1 + 0.12 * dayOf(s, at))) / 10) * 10;
const trust = (s: FSave, id: FactionId, n: number) => { if (s.factions) shiftTrust(s, id, n); };
export const baitForce = (s: FSave, n: number, at: number) => ({ drone: Math.max(3, Math.round((3 + 5 * (n - 1)) * 0.55 * actAt(s, at).garrison)) });

export interface FindOption { label: string; text: string; why?: string | null; run: (s: FSave, f: Fleet, at: number) => string }
/** Lose this share of the fleet, at least one ship and never the last. */
function shed(s: FSave, f: Fleet, share: number) {
  let left = Math.min(shipCount(f.ships) - 1, Math.max(1, Math.round(shipCount(f.ships) * share)));
  const gone = left;
  for (const k of [...SHIP_IDS].sort((a, b) => f.ships[b] - f.ships[a])) { const n = Math.min(left, Math.ceil(f.ships[k] * share)); f.ships[k] -= n; left -= n; }
  for (const k of SHIP_IDS) { const n = Math.min(left, f.ships[k]); f.ships[k] -= n; left -= n; }
  s.stats.shipsLost += gone;
  return gone;
}
const load = (f: Fleet, c: Cost) => { for (const k of ["metals", "minerals", "data"] as const) f.cargo[k] += c[k] ?? 0; };

/** What you can do there. The last one is always safe, and happens if you don't answer. */
export function findOptions(s: FSave, f: Fleet, at: number): FindOption[] {
  const n = f.find!, kind = findOf(s, f);
  if (kind === "wreck") {
    const m = grown(s, 300 + 160 * n, at), ships = 2 + Math.ceil(n / 2);
    return [
      { label: "Strip the hull", text: `+${m} Metals and +${Math.round(m / 2)} Minerals. The Drift call it grave robbing: −5 trust.`, run: (x, g) => { load(g, { metals: m, minerals: Math.round(m / 2) }); trust(x, "drift", -5); return `The wreck gave you ${m} Metals and ${Math.round(m / 2)} Minerals.`; } },
      { label: "Open the hangar", text: `${ships} strikers, older than anyone aboard. One lander stays behind to power the doors.`, why: f.ships.lander > 0 ? null : "Needs a lander in the fleet.", run: (_, g) => { g.ships.lander--; g.ships.striker += ships; return `${ships} strikers flew for the first time in ninety years.`; } },
      { label: "Read the log aloud, and go", text: "Somebody should. The Drift hear of it: +4 trust.", run: (x) => { trust(x, "drift", 4); return "You read the log on the open channel, up to the unfinished word."; } },
    ];
  }
  if (kind === "ambush") {
    const bait = baitForce(s, n, at), d = grown(s, 60 + 30 * n, at);
    return [
      { label: "Turn and fight", text: `${bait.drone} drones. Beat them and the transmitter is yours: +${d} Data, and the exact defences of every world here.`, run: (x, g, t) => {
        const res = battle({ ...g.ships }, bait, g.seed + 5, captainMods(landingMods(x), captainOf(x, g.captain)), raidMods(x)), before = shipCount(g.ships), gone = surviveBattle(x, g, res), lost = shipCount(gone), won = res.won && shipCount(g.ships) > 0;
        x.stats.shipsLost += lost;
        afterFight(x, g.captain, { won, share: lost / before, wiped: shipCount(g.ships) === 0, where: worlds(x).find((p) => p.system === n && p.owner === "remnant" && !x.colonies[p.coord])?.coord, seed: g.seed }, t);
        if (won) { load(g, { data: d }); lookAround(x, n, t, "the transmitter in the trap"); }
        const body = won ? `You broke the trap and lost ${lost} ship${lost === 1 ? "" : "s"}. The transmitter held ${d} Data, and the exact defences of every world in this system.` : `The trap held. You lost ${lost} ship${lost === 1 ? "" : "s"}${shipCount(g.ships) ? ", the rest got away" : ", and nobody came home"}.`;
        addReport(x, { at: t, kind: "battle", title: won ? "The trap broke" : "Lost in a trap", body, won, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: battleSides(res, "attacker") });
        return body;
      } },
      { label: "Break away", text: "They get one good volley. You lose about one ship in six.", why: null, run: (x, g) => { const k = shipCount(g.ships) > 1 ? shed(x, g, 1 / 6) : 0; return k ? `You broke away. ${k} ship${k === 1 ? "" : "s"} didn't.` : "You broke away, barely."; } },
    ];
  }
  if (kind === "station") {
    const big = grown(s, 90 + 60 * n, at), small = grown(s, 30 + 20 * n, at);
    return [
      { label: "Push the reactor", text: `Two in three: the whole archive, +${big} Data. Otherwise it blows, and you lose one ship in five.`, run: (x, g) => { if (rand(g.seed + 9) < 2 / 3) { load(g, { data: big }); return `The archive opened all at once. +${big} Data.`; } const k = shipCount(g.ships) > 1 ? shed(x, g, 0.2) : 0; return `The reactor went. It took ${k ? `${k} ship${k === 1 ? "" : "s"} and ` : ""}the archive with it.`; } },
      { label: "Turn the telescope around", text: "An exact scan of every world in this system and the ones next to it.", run: (x, _, t) => { lookAround(x, n, t, "the old telescope", true); return "The old telescope still knew where to look. You have an exact scan of everything around here."; } },
      { label: "Copy what still works", text: `+${small} Data. No risk.`, run: (_, g) => { load(g, { data: small }); return `You copied what still worked: +${small} Data.`; } },
    ];
  }
  if (kind === "rogue") {
    const m = grown(s, 1300, at), d = grown(s, 420, at);
    return [
      { label: "Drill to the warm core", text: `+${m} Metals and +${Math.round(m / 2)} Minerals. The Drift ask you not to: −8 trust.`, run: (x, g) => { load(g, { metals: m, minerals: Math.round(m / 2) }); trust(x, "drift", -8); return `The core of the dark world gave you ${m} Metals and ${Math.round(m / 2)} Minerals.`; } },
      { label: "Copy the wall", text: `+${d} Data.`, run: (_, g) => { load(g, { data: d }); return `It took a whole day to copy the wall: +${d} Data. Most of it seems to be names.`; } },
      { label: "Leave a lamp burning", text: "It costs nothing and it shines for years. All three peoples hear of it: +7 trust.", run: (x) => { for (const id of ["combine", "clans", "drift"] as const) trust(x, id, 7); return "You left a lamp in the longest street. It is still burning, out there."; } },
    ];
  }
  const home = activeColonies(s).filter((c) => c.level < MAX_ROLE_LEVEL && !c.queue.some((j) => j.work === "role")).sort((a, b) => a.level - b.level)[0], c = grown(s, 200 + 40 * n, at);
  const room = (s.captains?.length ?? 0) < MAX_CAPTAINS;
  return [
    { label: "Offer them a home", text: home ? `They settle on ${planetAt(s.seed, home.coord)!.name} and raise it a level. The Combine respects it: +5 trust.` : "You have no colony with room for them.", why: !home ? "Needs a colony that can still grow." : canPay(s.stock, { minerals: c }) ? null : `Needs ${c} Minerals to move them.`, run: (x) => { const y = x.colonies[home!.coord]; x.stock = pay(x.stock, { minerals: c }); y.level++; trust(x, "combine", 5); return `Four hundred people saw a sunrise on ${planetAt(x.seed, y.coord)!.name}. It is level ${y.level} now.`; } },
    { label: "Ask who can fly", text: room ? "A captain joins you. The Clans approve: +4 trust." : "Eight escorts, kept in perfect order. The Clans approve: +4 trust.", run: (x, g, t) => { trust(x, "clans", 4); const who = recruit(x, t, "came out of the hollow moon and asked for a ship"); if (who) return `${who.name} left the moon with you.`; g.ships.escort += 8; return "Eight escorts left the moon with you."; } },
    { label: "Keep their secret", text: "Nobody hears of it from you. The Drift do anyway: +6 trust.", run: (x) => { trust(x, "drift", 6); return "You turned your transponder off until you were far away."; } },
  ];
}

/** Exact intel on everything in a system, and next to it. */
function lookAround(s: FSave, n: number, at: number, from: string, wide = false) {
  const near = new Set([n, ...(wide ? LANES.flatMap(([a, b]) => (a === n ? [b] : b === n ? [a] : [])) : [])]);
  for (const p of worlds(s)) if (near.has(p.system) && p.owner !== "home" && !s.colonies[p.coord] && !factionAt(s, p.coord)) s.intel[p.coord] = fullIntel(s, p.coord, at, from);
}

export function exploreBlocked(s: FSave, system: number): string | null {
  if (system < 2 || system > SYSTEM_COUNT || (sightAt(s, coordOf(system, 1)) !== "open" && !(rogueAt(s) === system && sightAt(s, coordOf(system, 1)) !== "dark"))) return "You know no signal there.";
  const rogue = rogueAt(s) === system;
  if (!rogue && s.finds?.[system]) return "You already know what that was.";
  if (s.fleets.some((f) => f.find === system && (f.phase === "out" || f.phase === "exploring"))) return "A fleet is already on its way there.";
  return missing(s, flightNeeds(s, coordOf(system, 1)));
}

/** Send a fleet to a signal. */
export function explore(save: FSave, system: number, ships: Partial<Ships>, now: number, captain?: string, seed = Math.floor(Math.random() * 2 ** 31)): FSave {
  const s = advance(save, now), why = exploreBlocked(s, system);
  if (why) throw new GameError(why);
  const send = fleetSet(Object.fromEntries(SHIP_IDS.map((k) => [k, Math.max(0, Math.floor(ships[k] ?? 0))])));
  if (shipCount(send) === 0) throw new GameError("Pick at least one ship.");
  if (SHIP_IDS.some((k) => send[k] > s.ships[k])) throw new GameError("You don't have that many ships at home.");
  checkCaptain(s, captain, now);
  const coord = coordOf(system, 1), fuel = fleetFuel(s, coord, send);
  if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for fuel.");
  s.stock = pay(s.stock, fuel);
  for (const k of SHIP_IDS) s.ships[k] -= send[k];
  s.fleets.push({ id: takeId(s, "f"), coord, ...(rogueAt(s) === system ? { rogue: true } : {}), ships: send, seed, launchedAt: now, arrivesAt: now + Math.round(fleetMinutes(s, coord, send) * captainSpeed(captainOf(s, captain))) * 60_000, phase: "out", cargo: { metals: 0, minerals: 0, data: 0 }, find: system, captain });
  return s;
}
export function arriveFind(s: FSave, f: Fleet) {
  f.phase = "exploring";
  f.landedAt = f.arrivesAt;
  addLog(s, "event", `${FIND_TITLE[findOf(s, f)]}. Your fleet near ${nameOfSystem(s, f.find!)} asks what to do.`, f.arrivesAt);
}
export const findUntil = (f: Fleet) => (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H;
export function settleFind(s: FSave, f: Fleet, o: FindOption, at: number) {
  coolTo(s, at);
  addLog(s, "event", o.run(s, f, at), at);
  if (f.rogue) { const x = secretsOf(s).find((y) => y.id === "rogue"); if (x) x.visited = true; }
  else (s.finds ??= {})[f.find!] = { kind: findIn(s.seed, f.find!), at, choice: o.label };
  if (total(f.ships) > 0) goHome(s, f, at); else f.phase = "home";
}
export function answerFind(save: FSave, id: string, pick: number, now: number): FSave {
  const s = advance(save, now), f = s.fleets.find((x) => x.id === id && x.phase === "exploring");
  if (!f) throw new GameError("That moment has passed.");
  const o = findOptions(s, f, now)[pick];
  if (!o) throw new GameError("Unknown choice.");
  if (o.why) throw new GameError(o.why);
  settleFind(s, f, o, now);
  return s;
}
