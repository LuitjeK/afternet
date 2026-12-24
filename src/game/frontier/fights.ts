// What makes a fight worth watching (Plan 7, 1.2 to 1.4): one unexpected moment, one lesson after a big fight, and an
// enemy that doesn't always fight on. The forecast plays with the same rules, so its chance already holds the luck.

import { rand } from "../rand";
import { captainOf } from "./captains";
import { total, type Force, type Mods } from "./combat";
import { GameError, addHeat, addLog, advance, coolTo, fullIntel, garrisonNow, heatNow, power, wreckValue, type FSave, type Fleet } from "./engine";
import { worlds } from "./front";
import { factionAt } from "./factions";
import { generalDef, type GeneralId } from "./generals";
import { terrainOf, type Terrain } from "./kinds";
import { learnPlan } from "./plans";
import { jumpsTo, planetAt } from "./sector";
import type { ApproachId, Formation } from "./tactics";

const H = 3_600_000;

// ---------- one unexpected moment (1.2) ----------

/** How far luck can push the guns of either side. Even fights stay open, and a large lead still wins. */
export const SWING = 0.25;
export interface Moment { good: boolean; text: string; /** what you see: the ground itself, or somebody's decision */ look: Terrain | "order" }
/** Who took part, for the film. */
export interface Cast { approach?: ApproachId; captain?: string; general?: GeneralId; form?: Formation; where: "land" | "meet" | "hold" }
/** Luck in this fight: how hard your guns and theirs hit. */
export function luck(seed: number) {
  const r = (k: number) => 1 + (rand(seed * 1.7 + 90_001 + k * 53) - 0.5) * 2 * SWING;
  return { mine: r(1), theirs: r(2) };
}
export const pushed = (m: Mods, k: number): Mods => ({ ...m, attack: m.attack * k });

const GROUND: Record<Terrain, [good: string, bad: string]> = {
  magma: ["The ground opens under their guns.", "An eruption cuts right through your formation."],
  loose: ["A wall of dust hides your ships until the last second.", "Dust gets into your engines, and half the fleet lags behind."],
  bunker: ["A tunnel roof gives way, with their hangar on top of it.", "Hidden guns open up from an old tunnel."],
  static: ["Lightning blinds their targeting.", "Lightning runs through your lead ships."],
  deep: ["Steam rises over the surface, and their guns fire at nothing.", "The cold gets into your guns, and half of them fall silent."],
};
const ORDER: Record<GeneralId, [good: string, bad: string]> = {
  hammer: ["Vann watches only the front, and your flank gets through.", "Vann sends in her reserve before anybody asked for it."],
  thief: ["Toller calls half his ships back to keep them whole.", "Toller's ships come out of your own shadow."],
  mason: ["Keel's second line waits for an order that never comes.", "Keel had expected you exactly here."],
};
const PLAIN: [string[], string[]] = [["Their help turns up too early, and alone.", "Two of their guns jam at the worst moment."], ["A lucky shot hits your signal ship.", "Your second wave comes in a minute too late."]];
/** The story of that luck. It is told once, and always fits the place and the people. */
export function momentOf(s: FSave, seed: number, o: { ground?: string; captain?: string; general?: GeneralId }): Moment {
  const l = luck(seed), good = l.mine >= l.theirs, i = good ? 0 : 1, name = captainOf(s, o.captain)?.name.split(" ")[0], r = (k: number) => rand(seed + 4409 + k * 31);
  const pool: Moment[] = PLAIN[i].map((text) => ({ good, text, look: "order" }));
  if (o.ground) { const look = terrainOf(s, o.ground); pool.push(...[0, 1, 2].map(() => ({ good, text: GROUND[look][i], look }))); }
  if (o.general) pool.push(...[0, 1].map((): Moment => ({ good, text: ORDER[o.general!][i], look: "order" })));
  if (name) pool.push(...[0, 1].map((): Moment => ({ good, text: good ? `${name} sees a gap in their line and doesn't ask for permission.` : `${name} hesitates for one minute, and it is the wrong minute.`, look: "order" })));
  return pool[Math.floor(r(1) * pool.length)];
}
/** Every Remnant world answers to one general. */
export function commanderOf(s: Pick<FSave, "seed">, coord: string): GeneralId {
  const n = Number(coord.split(":")[1]);
  return (["hammer", "thief", "mason"] as const)[(n + Math.floor(rand(s.seed + 77) * 3)) % 3];
}

// ---------- one lesson (1.3) ----------

export type Lesson = "wrecks" | "follow" | "study";
export type Verdict = "release" | "strip";
export interface Offer { kind: "lesson" | "mercy"; until: number; general?: GeneralId; /** what the wrecks are worth */ data: number; /** who gave up */ force?: Force; picked?: Lesson | Verdict; result?: string }
export const LESSON_H = 48;
export const BIG_FIGHT = 15;
export const STUDY = 1.1;
export const wreckData = (killed: Force) => Math.min(90, 10 + Math.round((killed.drone ?? 0) * 1 + (killed.raider ?? 0) * 1.5 + (killed.turret ?? 0) * 2.5));
/** After a big fight there is something to learn. */
export const lessonFrom = (sides: Force, killed: Force, at: number, general?: GeneralId): Offer | undefined =>
  (sides.drone ?? 0) + 1.5 * (sides.raider ?? 0) + 2.5 * (sides.turret ?? 0) >= BIG_FIGHT ? { kind: "lesson", until: at + LESSON_H * H, general, data: wreckData(killed) } : undefined;
/** You studied how this general fights: the next time counts. */
export const studied = (s: FSave, id: GeneralId | undefined) => (id && s.studied?.[id] ? STUDY : 1);
export function spend(s: FSave, id: GeneralId | undefined) { if (id && s.studied?.[id]) delete s.studied[id]; }

/** You pick one: a lesson after a fight, or what happens to those who gave up. */
export function answerOffer(save: FSave, report: string, pick: Lesson | Verdict, now: number): FSave {
  const s = advance(save, now), o = s.reports.find((r) => r.id === report)?.offer;
  if (!o || o.picked) throw new GameError("There is nothing left to decide there.");
  if (now >= o.until) throw new GameError("Too late: the wrecks have cooled, and everybody has gone.");
  if ((o.kind === "mercy") !== (pick === "release" || pick === "strip")) throw new GameError("That is not one of the choices.");
  o.picked = pick;
  if (pick === "wrecks") {
    s.stock.data += o.data;
    o.result = `The lab got ${o.data} Data out of the wrecks.`;
  } else if (pick === "study") {
    const id = o.general ?? "hammer";
    (s.studied ??= {})[id] = true;
    o.result = `Your captains know the moves of ${generalDef(id).name}. The next fight against those ships you hit 10% harder.`;
  } else if (pick === "follow") {
    if (s.world!.plans.some((p) => !p.known)) { learnPlan(s, now, "You followed the ones who fled"); o.result = "They led you to where the Remnant gathers. It is on your map now."; }
    else {
      const p = remnantNear(s, "7:1:1").find((x) => !s.intel[x]?.defence || now - s.intel[x].defence!.at > 24 * H);
      if (p) s.intel[p] = fullIntel(s, p, now, "the ones you followed");
      o.result = p ? `They fled to ${planetAt(s.seed, p)!.name} (${p}). You know exactly what stands there now.` : "They scattered between the stars. There was nothing you didn't know yet.";
    }
  } else {
    const n = total(o.force ?? {});
    coolTo(s, now);
    if (pick === "release") {
      s.mercy = Math.min(5, (s.mercy ?? 0) + 1);
      s.heat = Math.max(0, heatNow(s, now) - 1);
      o.result = "You let them go. Word gets around: Heat −1, and others will lay down their guns sooner.";
    } else {
      const metals = Math.round(wreckValue(s) * n * 1.5);
      s.mercy = Math.max(-5, (s.mercy ?? 0) - 1);
      s.stock.metals += metals;
      addHeat(s, now, 1);
      o.result = `You took their ships apart: +${metals} Metals. Word gets around: Heat +1, and others will fight to the end.`;
    }
  }
  addLog(s, "battle", o.result, now);
  return s;
}

// ---------- they don't always fight on (1.4) ----------

export type Yield = "flee" | "surrender" | "time";
/** They look at your fleet: from this much power on they start to doubt. */
export const DOUBT = 2.5;
export const DOUBT_WINS = 3;
export const TIME_H = 4;
export const FLEE_SHARE = 0.7;
export const yieldChance = (s: FSave) => 0.3 + 0.04 * (s.mercy ?? 0);
export const trapChance = (s: FSave) => 0.3 - 0.05 * (s.mercy ?? 0);
export function yields(s: FSave, f: Fleet, them: Force): Yield | null {
  if (s.stats.wins < DOUBT_WINS || total(them) < 3 || power(f.ships) < DOUBT * power(them)) return null;
  const r = rand(f.seed + 60_013) / yieldChance(s);
  return r >= 1 ? null : r < 0.4 ? "flee" : r < 0.7 ? "surrender" : "time";
}
const remnantNear = (s: FSave, coord: string) => {
  const sys = Number(coord.split(":")[1]);
  return worlds(s).filter((p) => p.owner === "remnant" && p.coord !== coord && !s.colonies[p.coord] && !factionAt(s, p.coord)).sort((a, b) => Math.abs(a.system - sys) - Math.abs(b.system - sys) || jumpsTo(a.coord) - jumpsTo(b.coord) || a.coord.localeCompare(b.coord)).map((p) => p.coord);
};
/** Drones that fled turn up somewhere else. Returns where. */
export function flee(s: FSave, from: string, drones: number, at: number): string | null {
  const to = remnantNear(s, from)[0], n = Math.round(drones * FLEE_SHARE);
  if (!to || !n) return null;
  const was = garrisonNow(s, to, at).drones, p = (s.planets[to] ??= { alert: 0, alertAt: at, lostDrones: 0, lostTurrets: 0, lostAt: at, taken: 0, takenAt: at, adapted: 0 });
  p.lostDrones -= n;
  if (p.lostDrones < 0 && garrisonNow(s, to, at).drones === was) p.lostAt = at;
  const d = s.intel[to]?.defence;
  if (d) s.intel[to].defence = { ...d, drones: d.drones + n };
  return to;
}
/** They asked for a few hours. You don't have to give them. */
export function refuseTime(save: FSave, id: string, now: number): FSave {
  const s = advance(save, now), f = s.fleets.find((x) => x.id === id);
  if (!f?.plea || f.phase !== "out" || f.plea.fight) throw new GameError("They are not asking for anything any more.");
  f.plea.fight = true;
  f.wait = Math.max(0, (f.wait ?? 0) - (f.arrivesAt - now));
  f.arrivesAt = now;
  return advance(s, now);
}
