// The front (Plan 6, 3.2): the Remnant advances by itself. Slowly at first, faster every act, it settles worlds
// nobody claimed. When those are gone it digs in on the worlds next to yours. It never enters your home system,
// and it only ever takes what is free, so a few days away cost you chances and not your realm.

import { othersAt, rivalForce } from "./rivals";
import { rand } from "../rand";
import { LANES, SYSTEM_COUNT } from "./config";
import { activeColonies, systemOf } from "./colonies";
import { addLog, reveal, type FSave } from "./engine";
import { sightAt } from "./fog";
import { actAt } from "./season";
import { planetAt, sector, type PlanetDef } from "./sector";

const H = 3_600_000;
export interface Front {
  /** Where they go next and when. `dig`: they strengthen a world they already hold. */
  next: { coord: string; at: number; dig?: boolean } | null;
  /** When they look for a new goal, if there was none. */
  lookAt: number;
  steps: number;
  /** Free worlds they settled, and when. */
  taken: Record<string, number>;
  /** How deep they dug in, per world. */
  dug: Record<string, number>;
}

/** They set out on the first evening. */
export const FIRST_FRONT_H = 6;
/** Hours between two steps, per act. */
export const FRONT_H: Record<number, number> = { 1: 60, 2: 48, 3: 36, 4: 24 };
export const MAX_DUG = 3;
export const DUG_FORCE = 0.15;

export const newFront = (at: number): Front => ({ next: null, lookAt: at + FIRST_FRONT_H * H, steps: 0, taken: {}, dug: {} });

/** A planet as it is this season: free worlds the front settled have a garrison and belong to the Remnant. */
export function worldAt(s: FSave, coord: string): PlanetDef | undefined {
  const p = planetAt(s.seed, coord);
  return p && settled(s, p);
}
function settled(s: FSave, p: PlanetDef): PlanetDef {
  // A rival's world fights like a Remnant one, with their ships.
  const theirs = rivalForce(s, p.coord);
  if (theirs) return { ...p, owner: "remnant", ...theirs };
  if (!s.world?.front.taken[p.coord]) return p;
  const power = (3 + 5 * (p.system - 1)) * 0.7;
  return { ...p, owner: "remnant", drones: Math.round(power * 0.7), turrets: Math.round((power * 0.3) / 2.5) };
}
export const worlds = (s: FSave): PlanetDef[] => (Object.keys(s.world?.front.taken ?? {}).length || s.world?.rivals ? sector(s.seed).map((p) => settled(s, p)) : sector(s.seed));

const busy = (s: FSave, coord: string) => !!s.colonies[coord] || !!othersAt(s, coord) || s.fleets.some((f) => !f.find && f.coord === coord && (f.phase === "landed" || f.phase === "holding"));
/** Worlds nobody has, outside your home system. */
export const freeWorlds = (s: FSave) => worlds(s).filter((p) => p.owner === "wild" && p.system > 1 && p.system < SYSTEM_COUNT && !busy(s, p.coord));

/** Pick the next step: the free world farthest from you, or a border world to dig in on. */
function aim(s: FSave, at: number) {
  const f = s.world!.front, every = FRONT_H[actAt(s, at).id] * H;
  const free = freeWorlds(s).sort((a, b) => b.system - a.system || a.slot - b.slot)[0];
  if (free) { f.next = { coord: free.coord, at: at + every }; return; }
  const yours = new Set([1, ...activeColonies(s).map((c) => systemOf(c.coord))]);
  const border = worlds(s).filter((p) => p.owner === "remnant" && !busy(s, p.coord) && (f.dug[p.coord] ?? 0) < MAX_DUG
    && (yours.has(p.system) || LANES.some(([a, b]) => (a === p.system && yours.has(b)) || (b === p.system && yours.has(a)))));
  const p = border[Math.floor(rand(s.seed + f.steps * 577) * border.length)];
  if (p) f.next = { coord: p.coord, at: at + every, dig: true };
  else { f.next = null; f.lookAt = at + every; }
}

/** They settle a free world. */
export function settle(s: FSave, coord: string, at: number) {
  s.world!.front.taken[coord] = at;
  if (sightAt(s, coord) === "open") reveal(s, coord, at);
}

/** The front moves, or looks where to go. */
export function frontStep(s: FSave, at: number) {
  const f = s.world!.front, n = f.next;
  f.steps++;
  if (n) {
    const p = worldAt(s, n.coord)!, open = sightAt(s, n.coord) === "open", name = open ? p.name : "a world in the fog";
    if (busy(s, n.coord) || (!n.dig && p.owner !== "wild")) addLog(s, "season", `The Remnant came for ${name}, found somebody there and turned around.`, at);
    else if (n.dig) {
      f.dug[n.coord] = (f.dug[n.coord] ?? 0) + 1;
      addLog(s, "season", `The front: the Remnant dug in on ${name}. Its garrison is ${Math.round(DUG_FORCE * 100)}% stronger until you win there.`, at);
    } else {
      settle(s, n.coord, at);
      addLog(s, "season", `The front moved: the Remnant settled ${name}${open ? ` (${n.coord})` : ""}. Nobody had claimed it.`, at);
    }
  }
  aim(s, at);
}

/** You won there: settlers leave, and what was dug is gone. */
export function pushBack(s: FSave, coord: string, at: number) {
  const f = s.world!.front, name = planetAt(s.seed, coord)!.name;
  if (f.dug[coord]) delete f.dug[coord];
  if (!f.taken[coord]) return;
  delete f.taken[coord];
  const seen = s.intel[coord]?.surface;
  if (seen) seen.owner = "wild";
  addLog(s, "season", `The front moved back: ${name} is free again. Claim it before they return.`, at);
}
