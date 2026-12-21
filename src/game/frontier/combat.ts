// Battles in three rounds (2.2). Both sides fire at the same time each round; damage is spread over
// the enemy by how many hulls each type has and how well this gun works against it. Deterministic per seed.

import { rand } from "../missions";
import { UNITS, type UnitId } from "./config";

export type Force = Partial<Record<UnitId, number>>;
export interface Mods { attack: number; hull: number; /** share of incoming damage blocked */ shield: number }
export interface RoundLog { attackerLost: Force; defenderLost: Force }
export interface BattleResult {
  won: boolean;
  rounds: RoundLog[];
  attacker: { start: Force; end: Force; lost: Force };
  defender: { start: Force; end: Force; lost: Force };
}

export const ROUNDS = 3;
const NONE: Mods = { attack: 1, hull: 1, shield: 0 };
const ids = (f: Force) => (Object.keys(f) as UnitId[]).filter((k) => (f[k] ?? 0) > 0);
export const total = (f: Force) => Object.values(f).reduce((a, b) => a + (b ?? 0), 0);
const eff = (a: UnitId, t: UnitId) => UNITS[a].vs?.[t] ?? 1;

/** Damage one side deals to each type of the other this round. */
function volley(from: Force, to: Force, mods: Mods, toMods: Mods, seed: number): Partial<Record<UnitId, number>> {
  const dmg: Partial<Record<UnitId, number>> = {};
  const targets = ids(to);
  if (!targets.length) return dmg;
  ids(from).forEach((a, i) => {
    const gun = UNITS[a].attack * (from[a] ?? 0) * mods.attack * (0.85 + rand(seed + i * 131) * 0.3);
    if (gun <= 0) return;
    const weights = targets.map((t) => (to[t] ?? 0) * UNITS[t].hull * eff(a, t));
    const sum = weights.reduce((x, y) => x + y, 0) || 1;
    targets.forEach((t, j) => { dmg[t] = (dmg[t] ?? 0) + gun * (weights[j] / sum) * eff(a, t) * (1 - toMods.shield); });
  });
  return dmg;
}

export function battle(attacker: Force, defender: Force, seed: number, aMods: Mods = NONE, dMods: Mods = NONE): BattleResult {
  const a: Force = { ...attacker }, d: Force = { ...defender };
  const carryA: Partial<Record<UnitId, number>> = {}, carryD: Partial<Record<UnitId, number>> = {};
  const rounds: RoundLog[] = [];
  const apply = (f: Force, dmg: Partial<Record<UnitId, number>>, carry: Partial<Record<UnitId, number>>, mods: Mods) => {
    const lost: Force = {};
    for (const t of Object.keys(dmg) as UnitId[]) {
      const hull = UNITS[t].hull * mods.hull;
      const pool = (dmg[t] ?? 0) + (carry[t] ?? 0);
      const kills = Math.min(f[t] ?? 0, Math.floor(pool / hull));
      carry[t] = kills >= (f[t] ?? 0) ? 0 : pool - kills * hull;
      if (kills > 0) { lost[t] = kills; f[t] = (f[t] ?? 0) - kills; }
    }
    return lost;
  };
  for (let r = 0; r < ROUNDS; r++) {
    if (!total(a) || !total(d)) break;
    const toD = volley(a, d, aMods, dMods, seed + r * 7);
    const toA = volley(d, a, dMods, aMods, seed + r * 7 + 3);
    rounds.push({ defenderLost: apply(d, toD, carryD, dMods), attackerLost: apply(a, toA, carryA, aMods) });
  }
  const diff = (s: Force, e: Force) => Object.fromEntries(ids(s).map((k) => [k, (s[k] ?? 0) - (e[k] ?? 0)]).filter(([, v]) => (v as number) > 0)) as Force;
  // Unarmed hulls (landers) can't hold a fight on their own: the attacker wins only if every defender is gone.
  return {
    won: total(d) === 0,
    rounds,
    attacker: { start: attacker, end: a, lost: diff(attacker, a) },
    defender: { start: defender, end: d, lost: diff(defender, d) },
  };
}
