// The Remnant with a plan (Plan 5, 1.2). Every few days it picks a goal and gathers ships on one of its worlds.
// You can find out what it wants (scan, listen, ask the Drift), prepare for it, or beat the gathering first.

import { rand } from "../rand";
import { activeColonies, nameOfSystem, near, suppliedSystems, systemOf } from "./colonies";
import { coolTo, addLog, sendRaid, theName, type FSave } from "./engine";
import { FACTIONS, factionAt, isAlly, shiftTrust, type FactionId } from "./factions";
import { actAt } from "./season";
import { planetAt, sector } from "./sector";
import { projectOn } from "./war";

const H = 3_600_000;
export type PlanKind = "retake" | "strike" | "encircle";
export interface Plan {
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
  known: boolean;
}
export interface Blockade { system: number; until: number; staging: string }

/** Hours they need, per act. */
export const PLAN_H: Record<number, number> = { 1: 72, 2: 72, 3: 60, 4: 48 };
export const PLAN_REST_H = 30;
export const BLOCKADE_H = 48;
/** Extra strength of the world where they gather, and of the raid that follows. */
export const STAGING_FORCE = 1.6;
export const RETAKE_SIZE = 1.7;
export const FOILED_HEAT = 2;
export const FOILED_TRUST = 10;

const planetName = (s: FSave, coord: string) => planetAt(s.seed, coord)!.name;
export const planTarget = (s: FSave, p: Plan) => p.system ?? systemOf(p.coord!);

/** What they want, in one line. */
export function planText(s: FSave, p: Plan): string {
  if (p.kind === "retake") return `Take ${planetName(s, p.coord!)} from you with a large raid`;
  if (p.kind === "encircle") return `Cut ${nameOfSystem(s, p.system!)} off from your supply lines for ${BLOCKADE_H} h`;
  const f = factionAt(s, p.coord!);
  return `Drive ${f ? theName(f) : "the settlers"} off ${planetName(s, p.coord!)}`;
}

function stagingFor(s: FSave, system: number, r: number): string | null {
  const open = sector(s.seed).filter((p) => p.owner === "remnant" && !s.colonies[p.coord] && !factionAt(s, p.coord));
  const close = open.filter((p) => near(p.system, system));
  const pool = (close.length ? close : open).sort((a, b) => a.system - b.system || a.drones + 3 * a.turrets - b.drones - 3 * b.turrets).slice(0, 3);
  return pool[Math.floor(r * pool.length)]?.coord ?? null;
}

/** Pick a new goal from what hurts most right now. */
export function makePlan(s: FSave, at: number) {
  const w = s.world!, n = ++w.plans, r = (k: number) => rand(s.seed + n * 733 + k * 97);
  const pick = <T,>(list: T[], k: number) => list[Math.floor(r(k) * list.length)] as T | undefined;
  const supplied = suppliedSystems(s);
  const mine = activeColonies(s).filter((c) => systemOf(c.coord) > 1);
  const cut = [...new Set(mine.map((c) => systemOf(c.coord)))].filter((x) => supplied.has(x));
  const theirs = FACTIONS.flatMap((f) => (s.factions?.of[f.id].planets.length ?? 0) > 1 ? s.factions!.of[f.id].planets : []);
  const goals = ([["retake", mine.length], ["encircle", cut.length], ["strike", theirs.length]] as [PlanKind, number][]).filter(([, k]) => k > 0).map(([k]) => k);
  const kind = pick(goals, 1);
  const coord = kind === "retake" ? pick(mine, 2)?.coord : kind === "strike" ? pick(theirs, 2) : undefined;
  const system = kind === "encircle" ? pick(cut, 2) : undefined;
  const staging = kind ? stagingFor(s, system ?? systemOf(coord!), r(3)) : null;
  if (!kind || !staging) { w.nextPlanAt = at + 24 * H; return; }
  w.plan = { kind, since: at, until: at + PLAN_H[actAt(s, at).id] * H, staging, coord, system, known: false };
  addLog(s, "season", "The Remnant is gathering ships for something. An activity scan of one of their worlds can tell you what.", at);
  if (projectOn(s, "deep_array")) learnPlan(s, at, "The Deep Listening Array heard everything");
  else if (isAlly(s, "drift")) learnPlan(s, at, "Your allies in the Drift saw it");
  else if (activeColonies(s).some((c) => c.role === "listening" && near(systemOf(c.coord), systemOf(staging)))) learnPlan(s, at, "Your listening post picked it up");
}

export function learnPlan(s: FSave, at: number, how: string) {
  const p = s.world?.plan;
  if (!p || p.known) return;
  p.known = true;
  addLog(s, "season", `${how}: the Remnant gathers at ${planetName(s, p.staging)} (${p.staging}). Their plan: ${planText(s, p).replace(/^\w/, (c) => c.toLowerCase())}.`, at);
}

/** Is the goal still there? Planets change hands while they prepare. */
const stands = (s: FSave, p: Plan) => p.kind === "retake" ? !!s.colonies[p.coord!] && !s.colonies[p.coord!].occupier
  : p.kind === "strike" ? !!factionAt(s, p.coord!) : activeColonies(s).some((c) => systemOf(c.coord) === p.system);

/** Their ships are ready. */
export function carryOutPlan(s: FSave, at: number) {
  const w = s.world!, p = w.plan!;
  // One raid at a time: they wait for the one that is on its way.
  if (p.kind === "retake" && s.incoming && stands(s, p)) { p.until = Math.max(at, s.incoming.arrivesAt) + H; return; }
  w.plan = null;
  w.nextPlanAt = at + PLAN_REST_H * H;
  if (!stands(s, p)) { addLog(s, "season", "The Remnant called off its plan. What it wanted is no longer there.", at); return; }
  if (p.kind === "retake") sendRaid(s, at, { target: p.coord, size: RETAKE_SIZE, heat: Math.max(5, s.heat) });
  else if (p.kind === "encircle") {
    w.blockade = { system: p.system!, until: at + BLOCKADE_H * H, staging: p.staging };
    addLog(s, "season", `Remnant ships block every lane to ${nameOfSystem(s, p.system!)}. Your colonies there send nothing home for ${BLOCKADE_H} h, or until you beat them at ${planetName(s, p.staging)} (${p.staging}).`, at);
  } else loseTo(s, factionAt(s, p.coord!)!, p.coord!, at);
}

function loseTo(s: FSave, id: FactionId, coord: string, at: number) {
  const f = s.factions!.of[id];
  if (f.planets.length < 2) { addLog(s, "season", `The Remnant attacked the last world of ${theName(id)}. It held, barely.`, at); return; }
  f.planets = f.planets.filter((c) => c !== coord);
  s.stats.factionLost = { ...s.stats.factionLost, [id]: (s.stats.factionLost?.[id] ?? 0) + 1 };
  addLog(s, "season", `The Remnant took ${planetName(s, coord)} from ${theName(id)}. Nobody came to help.`, at);
}

/** You won on this planet. If they were gathering here, that was their plan. */
export function wonAt(s: FSave, coord: string, at: number) {
  const w = s.world;
  if (!w) return;
  if (w.blockade?.staging === coord) {
    coolTo(s, at);
    addLog(s, "season", `The blockade of ${nameOfSystem(s, w.blockade.system)} is broken. Your convoys fly again.`, at);
    w.blockade = null;
  }
  const p = w.plan;
  if (p?.staging !== coord) return;
  w.plan = null;
  w.nextPlanAt = at + PLAN_REST_H * 1.5 * H;
  coolTo(s, at);
  s.heat = Math.max(0, s.heat - FOILED_HEAT);
  s.stats.foiled = (s.stats.foiled ?? 0) + 1;
  const saved = p.kind === "strike" ? factionAt(s, p.coord!) : null;
  if (saved) shiftTrust(s, saved, FOILED_TRUST);
  addLog(s, "season", `You broke up the Remnant fleet at ${planetName(s, coord)}. They wanted to ${planText(s, p).replace(/^\w/, (c) => c.toLowerCase())}. That is off now. Heat −${FOILED_HEAT}.${saved ? ` ${theName(saved).replace(/^t/, "T")} will not forget it. Trust +${FOILED_TRUST}.` : ""}`, at);
}
