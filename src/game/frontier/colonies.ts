// Your realm: what colonies produce, how supply reaches them, and which systems you own completely.
// Read-only rules over the save; the actions live in engine.ts.

import { underIt } from "./leviathan";
import { novaOutput, secretMod } from "./secrets";
import type { Extra } from "../economy";
import {
  LANES, LISTEN_CAP_H, ROLES, YARD_COST, YARD_COST_CAP, YARD_TIME, YARD_TIME_CAP, type ColonyWork, type RoleId,
} from "./config";
import { mine } from "./breakthroughs";
import type { Force } from "./combat";
import type { FSave, Ships } from "./engine";
import { friendHolds, friendlySystems, isCold } from "./factions";
import { aptitude, featureAt, shiftOutput, type FeatureId } from "./kinds";
import { WARDEN_TURRETS, onPath } from "./paths";
import { spec } from "./specs";
import { planetAt, sector, systemName } from "./sector";

export interface ColonyJob { id: string; work: ColonyWork; targetLevel: number; startedAt: number; finishesAt: number }
export interface Colony {
  coord: string;
  role: RoleId;
  level: number;
  /** Bulwark level: two turrets each. */
  bulwark: number;
  since: number;
  /** Ships stationed here to defend it. */
  guard: Ships;
  queue: ColonyJob[];
  /** Set while the Remnant holds it: the force you must beat to free it. */
  occupier: Force | null;
  fellAt?: number;
  /** The part of the guard that came on a standing order and leaves after the raid. */
  loan?: Ships;
}

export const systemOf = (coord: string) => Number(coord.split(":")[1]);
export const activeColonies = (s: FSave) => Object.values(s.colonies).filter((c) => !c.occupier);
export const near = (a: number, b: number) => a === b || LANES.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Systems that supply can reach: from home along lanes, through systems where you or friends hold a planet. */
export function suppliedSystems(s: FSave): Set<number> {
  const held = new Set([...activeColonies(s).map((c) => systemOf(c.coord)), ...friendlySystems(s)]);
  // A Remnant blockade closes one system for a while (plans.ts).
  if (s.world?.blockade) held.delete(s.world.blockade.system);
  if (mine(s, "ghost_convoys")) return new Set([1, ...held]);
  const seen = new Set([1]);
  const todo = [1];
  while (todo.length) {
    const at = todo.pop()!;
    for (const n of held) if (!seen.has(n) && near(at, n)) { seen.add(n); todo.push(n); }
  }
  return seen;
}
export const isSupplied = (s: FSave, coord: string) => suppliedSystems(s).has(systemOf(coord));

/** Every planet in this system is yours or a friend's, and at least one is yours (your base counts). */
export function ownsSystem(s: FSave, system: number) {
  return sector(s.seed).filter((p) => p.system === system && p.owner !== "home").every((p) => (s.colonies[p.coord] && !s.colonies[p.coord].occupier) || friendHolds(s, p.coord))
    && (system === 1 || activeColonies(s).some((c) => systemOf(c.coord) === system));
}
export const nameOfSystem = (s: FSave, system: number) => s.systemNames[system] ?? systemName(s.seed, system);

/** What an ordinary world yields, now that the right one yields more. */
const PLAIN_WORLD = 0.85;
/** How well a planet does this job, today. */
export const worth = (s: FSave, coord: string, role: RoleId) => aptitude(s, coord, role) * shiftOutput(s, coord, role) * (underIt(s, coord) ? 0 : 1) * novaOutput(s, coord) * secretMod(s, "output");
/** You hold a planet with this rare find on it, and it is connected. */
export function holds(s: FSave, id: FeatureId) {
  const list = activeColonies(s).filter((c) => featureAt(s, c.coord) === id);
  if (!list.length) return false;
  const supplied = suppliedSystems(s);
  return list.some((c) => supplied.has(systemOf(c.coord)));
}

/** What a colony of this role and level sends home per hour. */
export function roleIncome(s: FSave, coord: string, role: RoleId, level: number) {
  const loot = planetAt(s.seed, coord)?.loot ?? { metals: 0, minerals: 0, data: 0 }, k = PLAIN_WORLD * worth(s, coord, role);
  if (role === "mine") return { metals: Math.round(k * level * (30 + loot.metals / 25)), minerals: Math.round(k * level * (18 + loot.minerals / 25)), data: 0 };
  if (role === "archive") return { metals: 0, minerals: 0, data: Math.round(k * level * (5 + loot.data / 30)) };
  return { metals: 0, minerals: 0, data: 0 };
}

/** Colony income and system bonuses, for the shared economy. */
export function economyExtra(s: FSave): Extra {
  const flat = { metals: 0, minerals: 0, data: 0 };
  const supplied = suppliedSystems(s);
  for (const c of activeColonies(s)) {
    if (!supplied.has(systemOf(c.coord))) continue;
    const i = roleIncome(s, c.coord, c.role, c.level);
    flat.metals += i.metals; flat.minerals += i.minerals; flat.data += i.data + (mine(s, "open_archives") ? 3 * c.level : 0);
  }
  if (holds(s, "vein")) flat.metals += 40;
  if (holds(s, "crystals")) flat.data += 8;
  const home = ownsSystem(s, 1) ? 1.15 : 1;
  const mult = {
    metals: home * (spec(s, "deep_core") ? 1.35 : spec(s, "foundry") ? 0.9 : 1),
    minerals: home * (spec(s, "deep_core") ? 0.85 : 1) * secretMod(s, "minerals"),
    data: home * secretMod(s, "data"),
  };
  return { flat, mult, cap: (ownsSystem(s, 7) ? 1.5 : 1) * (holds(s, "caverns") ? 1.25 : 1) };
}

const working = (s: FSave, role: RoleId) => {
  const supplied = suppliedSystems(s);
  return activeColonies(s).filter((c) => c.role === role && supplied.has(systemOf(c.coord)));
};
/** Levels that count: a planet that is made for its role weighs more. */
const levels = (s: FSave, cs: Colony[]) => cs.reduce((a, c) => a + c.level * worth(s, c.coord, c.role), 0);

export function yardFactor(s: FSave) {
  const n = levels(s, working(s, "yard"));
  const own = spec(s, "mass_yard") ? { time: 0.6, cost: 0.75 } : spec(s, "elite_yard") ? { time: 1.3, cost: 1.2 } : { time: 1, cost: 1 };
  return { time: (1 - Math.min(YARD_TIME_CAP, YARD_TIME * n)) * (ownsSystem(s, 2) ? 0.75 : 1) * own.time, cost: (1 - Math.min(YARD_COST_CAP, YARD_COST * n)) * own.cost * (holds(s, "oldyard") ? 0.9 : 1) };
}
export const listenHours = (s: FSave) => Math.min(LISTEN_CAP_H, levels(s, working(s, "listening")));
export const quietScans = (s: FSave, coord: string) => ownsSystem(s, 4) || (s.factions?.camp === systemOf(coord) && !isCold(s, "drift")) || working(s, "listening").some((c) => near(systemOf(c.coord), systemOf(coord)));

/** Turrets that defend a colony: its own, its Bulwark, and fortresses that cover it. A fortress works without supply. */
export function turretsAt(s: FSave, coord: string) {
  const c = s.colonies[coord];
  if (!c) return 0;
  const cover = activeColonies(s).filter((f) => f.role === "fortress" && f.coord !== coord && near(systemOf(f.coord), systemOf(coord)));
  return (spec(s, "planet_net") ? 4 : spec(s, "flak_ring") ? 0 : 1) + 2 * c.bulwark + (featureAt(s, coord) === "people" ? 4 : 0) + Math.round((c.role === "fortress" ? 3 * c.level * worth(s, coord, "fortress") : 0) + levels(s, cover)) + (ownsSystem(s, 6) ? 2 : 0) + (onPath(s, "warden") ? WARDEN_TURRETS : 0);
}

export const isRole = (x: unknown): x is RoleId => ROLES.some((r) => r.id === x);
