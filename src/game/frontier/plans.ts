// What the Remnant is up to (Plan 6, 3.1). Every few days it starts three things at once, in three places.
// You always see what they want and when. Where they gather takes a scan. You have hands for one or two of them:
// beat the gathering, prepare for what follows, or let it happen.

import { othersAt } from "./rivals";
import { rand } from "../rand";
import { activeColonies, holds, nameOfSystem, near, suppliedSystems, systemOf } from "./colonies";
import { coolTo, addLog, sendRaid, theName, type FSave } from "./engine";
import { FACTIONS, factionAt, isAlly, shiftTrust, type FactionId } from "./factions";
import { sightAt } from "./fog";
import { generalMet, meetGeneral, planGeneral } from "./generals";
import { freeWorlds, settle, worlds } from "./front";
import { hangsOn, mood, wants } from "./lords";
import { actAt } from "./season";
import { planetAt } from "./sector";
import { projectOn } from "./war";

const H = 3_600_000;
export type PlanKind = "retake" | "strike" | "encircle" | "push" | "forge";
export interface Plan {
  id: string;
  kind: PlanKind;
  since: number;
  /** When they carry it out. */
  until: number;
  /** The world where they gather: beat them there and the plan is off. */
  staging: string;
  /** retake: a colony of yours. strike: a planet of a faction. */
  coord?: string;
  /** encircle: the system they cut off. */
  system?: number;
  /** push: the free worlds they want. */
  worlds?: string[];
  /** You know where they gather. */
  known: boolean;
}
export interface Blockade { system: number; until: number; staging: string }

/** Hours the first of a wave takes, per act. The others follow one after the other. */
export const PLAN_H: Record<number, number> = { 1: 60, 2: 54, 3: 48, 4: 40 };
export const PLAN_STEP_H = 16;
/** How many at once, per act. */
export const PLAN_COUNT: Record<number, number> = { 1: 2, 2: 3, 3: 3, 4: 3 };
export const PLAN_REST_H = 30;
export const BLOCKADE_H = 48;
/** Extra strength of the world where they gather, and of the raid that follows. */
export const STAGING_FORCE = 1.6;
export const RETAKE_SIZE = 1.4;
export const FOILED_HEAT = 2;
export const FOILED_TRUST = 10;
/** Every foundry makes all raids this much larger, until you win on it. */
export const FORGE_SIZE = 0.15;
export const MAX_FORGES = 3;

const planetName = (s: FSave, coord: string) => planetAt(s.seed, coord)!.name;
/** A name, or only that it is somewhere out there. */
export const placeName = (s: FSave, coord: string) => (sightAt(s, coord) === "open" ? planetName(s, coord) : "a world in the fog");
export const planTarget = (s: FSave, p: Plan) => p.system ?? systemOf(p.coord ?? p.worlds?.[0] ?? p.staging);
export const PLAN_TITLE: Record<PlanKind, string> = { retake: "An attack on your colony", strike: "An attack on a neighbour", encircle: "A blockade", push: "A leap of the front", forge: "A war foundry" };

/** What they want, in one line. */
export function planText(s: FSave, p: Plan): string {
  if (p.kind === "retake") return `Take ${planetName(s, p.coord!)} from you with a large raid`;
  if (p.kind === "encircle") return `Cut ${nameOfSystem(s, p.system!)} off from your supply lines for ${BLOCKADE_H} h`;
  if (p.kind === "push") return `Settle ${p.worlds!.map((c) => placeName(s, c)).join(" and ").replace("a world in the fog and a world in the fog", "two free worlds in the fog")}`;
  if (p.kind === "forge") return `Finish a war foundry that makes every raid ${Math.round(FORGE_SIZE * 100)}% larger`;
  const f = factionAt(s, p.coord!);
  return `Drive ${f ? theName(f) : "the settlers"} off ${placeName(s, p.coord!)}`;
}
/** What you can still do once it has happened. */
export const PLAN_AFTER: Record<PlanKind, string> = {
  retake: "You can also let them come: put guards there, raise its Bulwark, or catch the raid on its way.",
  strike: "If you let it happen, that faction loses a world. It never loses its home.",
  encircle: "If you let it happen, your colonies there send nothing home until it ends or until you break it.",
  push: "If you claim those worlds first, there is nothing left to settle.",
  forge: "If you let it happen, you can still win on that world later and tear the foundry down.",
};

function stagingFor(s: FSave, system: number, r: number): string | null {
  const taken = new Set(s.world!.plans.map((p) => p.staging));
  const open = worlds(s).filter((p) => p.owner === "remnant" && !s.colonies[p.coord] && !othersAt(s, p.coord) && !taken.has(p.coord));
  const close = open.filter((p) => near(p.system, system));
  const pool = (close.length ? close : open).sort((a, b) => a.system - b.system || a.drones + 3 * a.turrets - b.drones - 3 * b.turrets).slice(0, 3);
  return pool[Math.floor(r * pool.length)]?.coord ?? null;
}

/** One new goal of this kind, or null when there is nothing to want. */
export function planOf(s: FSave, kind: PlanKind, at: number, until: number, r: (k: number) => number): Plan | null {
  const w = s.world!, pick = <T,>(list: T[], k: number) => list[Math.floor(r(k) * list.length)] as T | undefined;
  const make = (system: number, more: Partial<Plan>): Plan | null => {
    const staging = stagingFor(s, system, r(3));
    return staging ? { id: `p${w.wave}-${w.plans.length}`, kind, since: at, until, staging, known: false, ...more } : null;
  };
  // Vann takes the weakest world, Keel cuts the lane that most of the others hang on.
  if (kind === "retake") { const open = activeColonies(s).filter((x) => systemOf(x.coord) > 1), c = open.find((x) => x.coord === wants(s, "hammer", open).coord); return c ? make(systemOf(c.coord), { coord: c.coord }) : null; }
  if (kind === "encircle") {
    const supplied = suppliedSystems(s), open = activeColonies(s).filter((c) => systemOf(c.coord) > 1 && supplied.has(systemOf(c.coord))), key = wants(s, "mason", open).coord, system = w.blockade || !key ? undefined : hangsOn(s, key) ? systemOf(key) : systemOf(pick(open, 2)!.coord);
    return system ? make(system, { system }) : null;
  }
  if (kind === "strike") { const coord = pick(FACTIONS.flatMap((f) => s.factions?.of[f.id].planets.slice(1) ?? []), 2); return coord ? make(systemOf(coord), { coord }) : null; }
  if (kind === "push") { const list = freeWorlds(s).sort((a, b) => a.system - b.system).slice(0, 2).map((p) => p.coord); return list.length ? make(systemOf(list[0]), { worlds: list }) : null; }
  return w.forges.length < MAX_FORGES ? make(2, {}) : null;
}

/** A new wave: different goals, different places, one deadline after the other. */
export function makePlans(s: FSave, at: number) {
  const w = s.world!, n = ++w.wave, act = actAt(s, at).id;
  const kinds = (["retake", "encircle", "strike", "push", "forge"] as PlanKind[]).map((k, i) => ({ k, r: rand(s.seed + n * 733 + i * 97) })).sort((a, b) => a.r - b.r).map((x) => x.k);
  for (const k of kinds) {
    if (w.plans.length >= PLAN_COUNT[act]) break;
    const i = w.plans.length, p = planOf(s, k, at, at + (PLAN_H[act] + i * PLAN_STEP_H) * mood(s).plan * H, (j) => rand(s.seed + n * 1033 + i * 211 + j * 61));
    if (p) w.plans.push(p);
  }
  if (!w.plans.length) { w.nextPlanAt = at + 24 * H; return; }
  const all = w.plans.length;
  addLog(s, "season", `The Remnant is working on ${all === 1 ? "something" : `${all} things at once`}. ${w.plans.map((p) => `${planText(s, p)}.`).join(" ")}`, at);
  for (const p of w.plans) meetGeneral(s, planGeneral(p.kind), at);
  if (n === 1) learnPlan(s, at, "They were careless");
  if (holds(s, "relay")) learnPlan(s, at, "The sunken relay passed on an order");
  if (projectOn(s, "deep_array")) learnPlan(s, at, "The Deep Listening Array heard everything", w.plans);
  else if (isAlly(s, "drift")) learnPlan(s, at, "Your allies in the Drift saw it", w.plans);
  else learnPlan(s, at, "Your listening post picked it up", w.plans.filter((p) => activeColonies(s).some((c) => c.role === "listening" && near(systemOf(c.coord), systemOf(p.staging)))));
}

/** You find out where they gather: for the plan that is ready first, unless others are named. */
export function learnPlan(s: FSave, at: number, how: string, which?: Plan[]) {
  const hidden = (which ?? s.world?.plans ?? []).filter((p) => !p.known).sort((a, b) => a.until - b.until);
  for (const p of which ? hidden : hidden.slice(0, 1)) {
    p.known = true;
    addLog(s, "season", `${how}: the Remnant gathers at ${planetName(s, p.staging)} (${p.staging}). Their plan there: ${planText(s, p).replace(/^\w/, (c) => c.toLowerCase())}.`, at);
  }
}

/** Is the goal still there? Planets change hands while they prepare. */
const stands = (s: FSave, p: Plan) => p.kind === "retake" ? !!s.colonies[p.coord!] && !s.colonies[p.coord!].occupier
  : p.kind === "strike" ? !!factionAt(s, p.coord!)
  : p.kind === "encircle" ? activeColonies(s).some((c) => systemOf(c.coord) === p.system)
  : p.kind === "push" ? freeWorlds(s).some((x) => p.worlds!.includes(x.coord))
  : !s.colonies[p.staging] && !othersAt(s, p.staging);

function close(s: FSave, p: Plan, at: number, rest: number) {
  const w = s.world!;
  w.plans = w.plans.filter((x) => x !== p);
  if (!w.plans.length) w.nextPlanAt = at + rest * H;
}

/** Their ships are ready. */
export function carryOutPlan(s: FSave, p: Plan, at: number) {
  const w = s.world!;
  // One raid at a time: they wait for the one that is on its way.
  if (p.kind === "retake" && s.incoming && stands(s, p)) { p.until = Math.max(at, s.incoming.arrivesAt) + H; return; }
  close(s, p, at, PLAN_REST_H);
  if (!stands(s, p)) { addLog(s, "season", "The Remnant called off a plan. What it wanted is no longer there.", at); return; }
  // Vann answers for her raid when it lands.
  if (p.kind !== "retake") generalMet(s, planGeneral(p.kind), false, at);
  if (p.kind === "retake") sendRaid(s, at, { target: p.coord, size: RETAKE_SIZE, heat: Math.max(4, s.heat), from: p.staging });
  else if (p.kind === "encircle") {
    w.blockade = { system: p.system!, until: at + BLOCKADE_H * H, staging: p.staging };
    addLog(s, "season", `Remnant ships block every lane to ${nameOfSystem(s, p.system!)}. Your colonies there send nothing home for ${BLOCKADE_H} h, or until you beat them at ${planetName(s, p.staging)} (${p.staging}).`, at, { kind: "blockade", place: nameOfSystem(s, p.system!) });
  } else if (p.kind === "push") {
    const got = freeWorlds(s).filter((x) => p.worlds!.includes(x.coord));
    addLog(s, "season", `The front leapt forward: the Remnant settled ${got.map((x) => placeName(s, x.coord)).join(" and ")}.`, at);
    for (const x of got) settle(s, x.coord, at);
  } else if (p.kind === "forge") {
    w.forges.push(p.staging);
    addLog(s, "season", `The war foundry on ${planetName(s, p.staging)} (${p.staging}) is running. Every raid is ${Math.round(FORGE_SIZE * 100)}% larger until you win there.`, at, { kind: "forge", place: planetName(s, p.staging) });
  } else loseTo(s, factionAt(s, p.coord!)!, p.coord!, at);
}

function loseTo(s: FSave, id: FactionId, coord: string, at: number) {
  const f = s.factions!.of[id];
  if (f.planets.length < 2) { addLog(s, "season", `The Remnant attacked the last world of ${theName(id)}. It held, barely.`, at); return; }
  f.planets = f.planets.filter((c) => c !== coord);
  s.stats.factionLost = { ...s.stats.factionLost, [id]: (s.stats.factionLost?.[id] ?? 0) + 1 };
  addLog(s, "season", `The Remnant took ${planetName(s, coord)} from ${theName(id)}. Nobody came to help.`, at, { kind: "neighbour", place: planetName(s, coord) });
}

/** You won on this planet. If they were gathering here, that was their plan. */
export function wonAt(s: FSave, coord: string, at: number) {
  const w = s.world!;
  if (w.blockade?.staging === coord) {
    coolTo(s, at);
    addLog(s, "season", `The blockade of ${nameOfSystem(s, w.blockade.system)} is broken. Your convoys fly again.`, at);
    w.blockade = null;
  }
  if (w.forges.includes(coord)) {
    w.forges = w.forges.filter((c) => c !== coord);
    addLog(s, "season", `The war foundry on ${planetName(s, coord)} is a hole in the ground. Raids shrink again.`, at);
  }
  const p = w.plans.find((x) => x.staging === coord);
  if (!p) return;
  close(s, p, at, PLAN_REST_H * 1.5);
  generalMet(s, planGeneral(p.kind), true, at);
  coolTo(s, at);
  s.heat = Math.max(0, s.heat - FOILED_HEAT);
  s.stats.foiled = (s.stats.foiled ?? 0) + 1;
  const saved = p.kind === "strike" ? factionAt(s, p.coord!) : null;
  if (saved) shiftTrust(s, saved, FOILED_TRUST);
  addLog(s, "season", `You broke up the Remnant fleet at ${planetName(s, coord)}. They wanted to ${planText(s, p).replace(/^\w/, (c) => c.toLowerCase())}. That is off now. Heat −${FOILED_HEAT}.${saved ? ` ${theName(saved).replace(/^t/, "T")} will not forget it. Trust +${FOILED_TRUST}.` : ""}`, at, { kind: "foiled", place: planetName(s, coord) });
}
