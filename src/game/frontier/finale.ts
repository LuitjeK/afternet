// The end of a season (Plan 5, 2.2 to 2.4): the siege of The Bastion in the last week, three ways it can end,
// and what is remembered. Nobody ever loses a season: whoever does nothing has still held out.

import { mood } from "./lords";
import { alive, hasPact, turnBack } from "./rivals";
import type { Cost } from "../config";
import { canPay, pay } from "../economy";
import { battle, total } from "./combat";
import { SHIP_IDS, type ShipId } from "./config";
import { GameError, addLog, advance, addReport, approachFor, battleSides, breakOff, coolTo, fleetFuel, fleetSet, goHome, flightMinutes, ledMods, newFrontier, sendRaid, shipCount, surviveBattle, takeId, type FSave, type Fleet, type Ships } from "./engine";
import { FACTIONS, isAlly, isFriendly, shiftTrust, type FactionId } from "./factions";
import { flightNeeds, missing } from "./needs";
import { afterFight, checkCaptain } from "./captains";
import { FORMATIONS, RING_FORMATION, RING_HEADSTART, RING_PAUSE, planLine, stands } from "./tactics";
import type { Lead } from "./raids";
import type { PathId } from "./paths";
import type { RaceId } from "./races";
import { actStart, dayNumber, seasonEnd } from "./season";
import { coordOf } from "./sector";
import { CHEST_BONUS, projectOn, warOf } from "./war";

const H = 3_600_000;
export const BASTION = coordOf(9, 1);
export interface Ring { name: string; text: string; drones: number; turrets: number }
export const RINGS: Ring[] = [
  { name: "The Outer Ring", text: "Gun platforms, older than the sector's maps.", drones: 60, turrets: 22 },
  { name: "The Shelves", text: "Ninety years of taken worlds, sorted and guarded.", drones: 115, turrets: 46 },
  { name: "The Core", text: "The Curator, and everything that is left.", drones: 204, turrets: 88 },
];
/** A damaged ring repairs this share of its full strength a day. */
export const RING_REPAIR = 0.2;
/** Clearing a way through a broken ring: the next one can be attacked after this. It gives the last week its rhythm. */
export const RING_PAUSE_H = 36;
export const LAST_RAID_H = 36;
export const LAST_RAID_SIZE = 2;

export type EndingKind = "broken" | "peace" | "held";
export interface Ending { kind: EndingKind; at: number; seen?: boolean }
export const ENDINGS: Record<EndingKind, { name: string; title: string; text: string }> = {
  broken: { name: "The Bastion fell", title: "Breaker of the Bastion", text: "The Core went dark at last. Across the sector, sealed worlds opened their doors, one after the other, and looked outside. Nobody guards the shelves any more. What happens now is up to the people who were on them." },
  peace: { name: "A rare peace", title: "The one they listened to", text: "You read them for a whole season, and in the end you understood. They were never conquerors. They were librarians, afraid of losing one more thing. The Curator opened the doors from the inside. It asked only that somebody writes down what happened. Somebody will." },
  held: { name: "You held out", title: "Still here", text: "Twenty-eight days, and your lights still burn. The Bastion stands, but it has learned that there are things it can't put on a shelf. That is not a victory. It is a reason to come back." },
};

// ---------- strength ----------

/** Everything that helps you at The Bastion. Allies and kept promises count. */
/** Every plan you stopped is a part of The Bastion that was never built. */
export const FOILED_SHARE = 0.015;
export const FOILED_MAX = 0.2;
export function readiness(s: FSave): { label: string; share: number; from: string }[] {
  const w = warOf(s), f = s.factions;
  const kept = f ? Object.values(f.of).reduce((a, x) => a + (x.kept ?? 0), 0) : 0;
  const pacts = alive(s).filter((id) => hasPact(s, id, s.stockAt)).length;
  const friends = FACTIONS.filter((x) => f && isFriendly(s, x.id) && !isAlly(s, x.id));
  return [
    { label: "War stockpile", share: w.chest * CHEST_BONUS, from: `${w.chest} stages filled` },
    { label: "Your ally", share: f?.ally ? 0.2 : 0, from: f?.ally ? "They fly in front" : "No alliance" },
    { label: "Friends", share: friends.length * 0.08, from: friends.length ? friends.map((x) => x.name).join(", ") : "No friendly factions" },
    { label: "Kept promises", share: Math.min(0.12, kept * 0.02), from: `${kept} kept` },
    { label: "Plans you broke", share: Math.min(FOILED_MAX, (s.stats.foiled ?? 0) * FOILED_SHARE), from: `${s.stats.foiled ?? 0} stopped` },
    { label: "Pacts", share: pacts * 0.05, from: pacts ? `${pacts} rival${pacts === 1 ? "" : "s"} keep the lanes busy` : "No pact with a rival" },
    { label: "Jump Gate", share: projectOn(s, "jump_gate") ? 0.1 : 0, from: projectOn(s, "jump_gate") ? "Finished" : "Not built" },
  ];
}
export const bonusOf = (s: FSave) => readiness(s).reduce((a, x) => a + x.share, 0);

/** What you let happen comes back here (Plan 6): every foundry, settled world and trench makes The Bastion stronger. */
export function theirStrength(s: FSave): { share: number; from: string } {
  const w = s.world!, forges = w.forges.length, settled = Object.keys(w.front.taken).length, dug = Object.values(w.front.dug).reduce((a, b) => a + b, 0);
  const list = [forges && `${forges} war ${forges === 1 ? "foundry" : "foundries"}`, settled && `${settled} settled ${settled === 1 ? "world" : "worlds"}`, dug && `${dug} trench ${dug === 1 ? "line" : "lines"}`].filter(Boolean);
  return { share: Math.min(MAX_THEIRS, forges * 0.12 + settled * 0.04 + dug * 0.03), from: list.length ? list.join(", ") : "You left them nothing" };
}
export const MAX_THEIRS = 0.75;

const full = (s: FSave, ring: number) => { const k = (projectOn(s, "deep_array") ? 0.85 : 1) * (1 + theirStrength(s).share), r = RINGS[ring]; return { drones: Math.round(r.drones * k), turrets: Math.round(r.turrets * k) }; };
/** What stands in the current ring right now. */
export function ringNow(s: FSave, at: number): { drones: number; turrets: number } | null {
  const { siege } = warOf(s);
  if (siege.ring >= RINGS.length) return null;
  const f = full(s, siege.ring);
  if (!siege.at) return f;
  const back = (RING_REPAIR * FORMATIONS[RING_FORMATION[siege.ring]].ring.repair * Math.max(0, at - siege.at)) / (24 * H);
  return { drones: Math.min(f.drones, Math.round(siege.drones + f.drones * back)), turrets: Math.min(f.turrets, Math.round(siege.turrets + f.turrets * back)) };
}
export const siegeOpen = (s: FSave, now: number) => now >= actStart(s, 4) && now < seasonEnd(s) && !s.ending;

export function siegeBlocked(s: FSave, now: number): string | null {
  if (s.ending) return "This season is over.";
  if (!siegeOpen(s, now)) return "The Bastion opens in the last act.";
  if (s.war?.talks) return "You are talking to them. Nobody attacks now.";
  if (s.fleets.some((f) => f.siege && f.phase === "out")) return "A fleet is already on its way there.";
  const opens = s.war?.siege.opens ?? 0;
  if (now < opens) return `The way through the wreckage is clear in ${Math.max(1, Math.ceil((opens - now) / H))} h.`;
  return missing(s, flightNeeds({ ...s, colonies: {} }, BASTION));
}

/** Send a fleet against the ring that stands. */
export function assault(save: FSave, ships: Partial<Ships>, now: number, seed = Math.floor(Math.random() * 2 ** 31), lead: Lead = {}): FSave {
  const s = advance(save, now), why = siegeBlocked(s, now);
  if (why) throw new GameError(why);
  checkCaptain(s, lead.captain, now);
  const send = fleetSet(Object.fromEntries(SHIP_IDS.map((k): [ShipId, number] => [k, Math.max(0, Math.floor(ships[k] ?? 0))])));
  if (shipCount(send) === 0) throw new GameError("Pick at least one ship.");
  if (SHIP_IDS.some((k) => send[k] > s.ships[k])) throw new GameError("You don't have that many ships at home.");
  const fuel = fleetFuel(s, BASTION, send);
  if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for fuel.");
  s.stock = pay(s.stock, fuel);
  for (const k of SHIP_IDS) s.ships[k] -= send[k];
  const wait = approachFor(s, lead).wait * H;
  s.fleets.push({ id: takeId(s, "f"), coord: BASTION, ships: send, seed, launchedAt: now, arrivesAt: now + flightMinutes(s, BASTION, send, false, lead.captain) * 60_000 + wait, ...(wait ? { wait } : {}), phase: "out", cargo: { metals: 0, minerals: 0, data: 0 }, siege: true, ...lead });
  return s;
}

const ringPause = (f: Fleet) => (f.approach ? RING_PAUSE[f.approach] : RING_PAUSE_H);

/** The fleet is there. What you shoot down stays down, apart from what they repair. */
export function arriveSiege(s: FSave, f: Fleet) {
  const at = f.arrivesAt, w = s.war!, now = ringNow(s, at);
  if (!now || s.ending || w.talks) { addLog(s, "battle", "Your fleet reached The Bastion, but there was nothing left to fight.", at); goHome(s, f, at); return; }
  const ring = RINGS[w.siege.ring], b = bonusOf(s), form = RING_FORMATION[w.siege.ring], mods = ledMods(s, f, form), before = shipCount(f.ships);
  const res = battle({ ...f.ships }, { drone: now.drones, turret: now.turrets }, f.seed, { ...mods, attack: mods.attack * (1 + b), hull: mods.hull * (1 + b / 2), shield: projectOn(s, "sector_shield") ? 0.2 : 0 }, stands({ attack: 1, hull: 1, shield: 0 }, f.approach, form, "ring"), breakOff(f));
  const gone = surviveBattle(s, f, res), lost = shipCount(gone), won = total(res.defender.end) === 0;
  s.stats.shipsLost += lost;
  coolTo(s, at);
  afterFight(s, f.captain, { won, share: lost / before, wiped: shipCount(f.ships) === 0, where: BASTION, seed: f.seed }, at);
  if (won) {
    const n = w.siege.ring + 1, opens = at + ringPause(f) * H;
    w.siege = { ring: n, drones: 0, turrets: 0, at: 0, opens };
    // Their own guns, turned around: the next ring starts damaged, and repairs from there.
    if (f.approach === "precision" && n < RINGS.length) { const next = full(s, n); w.siege = { ...w.siege, drones: Math.round(next.drones * (1 - RING_HEADSTART)), turrets: Math.round(next.turrets * (1 - RING_HEADSTART)), at: opens }; }
    s.stats.farthestWin = 9;
    s.stats.wins++;
    if (s.factions) shiftTrust(s, "clans", 5);
  } else w.siege = { ...w.siege, drones: res.defender.end.drone ?? 0, turrets: res.defender.end.turret ?? 0, at };
  const left = total(res.defender.end);
  const body = won ? `${ring.name} is broken. You lost ${lost} ship${lost === 1 ? "" : "s"}.${w.siege.ring < RINGS.length ? ` Behind it waits ${RINGS[w.siege.ring].name.replace(/^The/, "the")}. Clearing a way through takes ${ringPause(f)} hours.${f.approach === "precision" ? " You turned its guns around, so the next ring is already damaged." : ""}` : ""}`
    : `${res.fled ? "Your fleet broke off, as you ordered. " : ""}${ring.name} still stands, with ${left} defenders left. You lost ${lost} ship${lost === 1 ? "" : "s"}. They repair ${Math.round(RING_REPAIR * FORMATIONS[form].ring.repair * 100)}% of it a day, so don't wait too long.`;
  addReport(s, { at, kind: "battle", coord: BASTION, title: won ? `${ring.name} is broken` : `${ring.name} holds`, body: body + planLine(f.approach, form), won, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: battleSides(res, "attacker") });
  addLog(s, "season", body, at);
  goHome(s, f, at);
  if (w.siege.ring >= RINGS.length) endSeason(s, "broken", at);
}

// ---------- peace ----------

export const PEACE = { scans: 50, plunders: 3, gentle: 8, data: 15_000, hours: 24 };
const did = (s: FSave) => { const l = s.stats.landings ?? {}; return { took: (l.plunder ?? 0) + (l.ransack ?? 0), gentle: (l.archives ?? 0) + (l.sabotage ?? 0) + (l.leave ?? 0) }; };
/** What the Remnant looks at before it will talk. */
export function peaceNeeds(s: FSave): { text: string; ok: boolean; /** can't be repaired any more */ lost?: boolean }[] {
  const { took, gentle } = did(s);
  return [
    { text: `Scan ${PEACE.scans} times (${Math.min(PEACE.scans, s.stats.scans)})`, ok: s.stats.scans >= PEACE.scans },
    { text: `Plunder ${PEACE.plunders} times at most (${took})`, ok: took <= PEACE.plunders, lost: took > PEACE.plunders },
    { text: `Copy archives, sabotage or leave quietly ${PEACE.gentle} times (${Math.min(PEACE.gentle, gentle)})`, ok: gentle >= PEACE.gentle },
    { text: "Finish the Deep Listening Array", ok: projectOn(s, "deep_array") },
    { text: "Leave the Core standing", ok: warOf(s).siege.ring < RINGS.length },
  ];
}
export const peaceCost: Cost = { data: PEACE.data };
export function openTalks(save: FSave, now: number): FSave {
  const s = advance(save, now);
  if (!siegeOpen(s, now)) throw new GameError(s.ending ? "This season is over." : "They only answer in the last act.");
  if (s.war!.talks) throw new GameError("You are already talking.");
  if (s.fleets.some((f) => f.siege && f.phase === "out")) throw new GameError("Call your attack back first.");
  if (peaceNeeds(s).some((n) => !n.ok)) throw new GameError("They don't answer. Not yet.");
  if (!canPay(s.stock, peaceCost)) throw new GameError("Not enough Data.");
  s.stock = pay(s.stock, peaceCost);
  s.war!.talks = { until: Math.min(now + PEACE.hours * H, seasonEnd(s) - 1) };
  addLog(s, "season", "You opened a channel to The Bastion. After ninety years of silence, something answered.", now);
  return s;
}

// ---------- the end ----------

export function endSeason(s: FSave, kind: EndingKind, at: number) {
  if (s.ending) return;
  coolTo(s, at);
  s.ending = { kind, at };
  s.war!.talks = undefined;
  turnBack(s, at);
  if (s.world) { s.world.plans = []; s.world.event = null; s.world.blockade = null; s.world.quarrel = null; }
  s.honours = [...(s.honours ?? []), honourOf(s)].slice(-20);
  addLog(s, "season", `${ENDINGS[kind].name}. The season is over.`, at);
  addLog(s, "season", mood(s).after, at);
}
/** The last raid of the season, on your base. */
export function lastRaid(s: FSave, at: number) {
  s.war!.last = true;
  turnBack(s, at);
  addLog(s, "season", "The Remnant sends everything it can still spare at your base. One last time.", at);
  sendRaid(s, at, { heat: 8, size: LAST_RAID_SIZE, home: true, last: true });
}

export interface Honour { n: number; alias: string; race: RaceId; path?: PathId; kind: EndingKind; day: number; at: number; score: number; worlds: number; wins: number }
export function scoreOf(s: FSave): { label: string; n: number; points: number }[] {
  const kept = s.factions ? Object.values(s.factions.of).reduce((a, f) => a + (f.kept ?? 0), 0) : 0;
  const kind = s.ending?.kind;
  const row = (label: string, n: number, each: number) => ({ label, n, points: n * each });
  return [
    { label: kind ? ENDINGS[kind].name : "The season goes on", n: 1, points: kind === "peace" ? 150 : kind === "broken" ? 120 : kind === "held" ? 40 : 0 },
    row("Worlds you hold", Object.values(s.colonies).filter((c) => !c.occupier).length, 10),
    row("Battles won", s.stats.wins, 2),
    row("Raids destroyed", s.stats.raidsRepelled, 4),
    row("Remnant plans broken", s.stats.foiled ?? 0, 8),
    row("Promises kept", kept, 3),
    row("Grand projects", warOf(s).projects.filter((p) => p.done >= 3).length, 30),
    row("Rings of The Bastion", warOf(s).siege.ring, 15),
  ];
}
const honourOf = (s: FSave): Honour => ({
  n: s.season.n, alias: s.alias, race: s.race, path: s.path?.id, kind: s.ending!.kind, day: dayNumber(s, s.ending!.at), at: s.ending!.at,
  score: scoreOf(s).reduce((a, x) => a + x.points, 0), worlds: Object.keys(s.colonies).length, wins: s.stats.wins,
});

const WORDS: Record<FactionId, Record<EndingKind, string> & { sour: string }> = {
  combine: { broken: "Prices will be chaos for a year. I have never been so happy to lose money.", peace: "A treaty with the Remnant. I had three lawyers read it. Two of them cried.", held: "You are still open for business. So are we. See you next season.", sour: "The books are closed. I will not pretend I enjoyed them." },
  clans: { broken: "The door our grandmothers died at is lying on the floor. Come home, commander. There is a chair.", peace: "I wanted to see it burn. But the children are asleep tonight, all of them. I can live with that.", held: "You stood. That is what we sing about, in the end. Not the winning.", sour: "It is over. We won't miss you." },
  drift: { broken: "It is very quiet where the Bastion was. We flew through it with our lights on.", peace: "You listened longer than anyone. We thought we were good at it.", held: "Your lamp was still lit when we passed. That is enough for us.", sour: "We have already left." },
};
/** What the others have to say about it. */
export function lastWords(s: FSave): { from: FactionId | "remnant"; text: string }[] {
  if (!s.ending) return [];
  const { kind } = s.ending;
  return [
    { from: "remnant", text: { broken: "So this is what losing something feels like. We only ever wrote it down.", peace: "We have made a new shelf. It is empty, and it will stay that way. We are calling it tomorrow.", held: "We did not finish the catalogue this season. There is one entry we could not close." }[kind] },
    ...(s.factions ? FACTIONS.map((f) => ({ from: f.id, text: s.factions!.of[f.id].trust < 0 ? WORDS[f.id].sour : WORDS[f.id][kind] })) : []),
  ];
}

export const closeReport = (save: FSave): FSave => ({ ...save, ending: save.ending && { ...save.ending, seen: true } });

/** A fresh season in another arm of the sector. The hall of honour comes along; nothing that gives power does. */
export function nextSeason(old: FSave, alias: string, home: string, race: RaceId, now: number, seed?: number): FSave {
  return newFrontier(alias, home, now, seed, race, { n: old.ending ? old.season.n + 1 : old.season.n, honours: old.honours ?? [] });
}
