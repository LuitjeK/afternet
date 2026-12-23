// Where everything is on the living map (Plan 5, 1.1): who holds which system, which lanes are quiet and
// which are a front, and how far every fleet has flown. Rules only; the drawing is in components/frontier/map.tsx.

import { LANES, SYSTEM_COUNT } from "./config";
import { suppliedSystems, systemOf } from "./colonies";
import { knownOwner, type Fleet, type FSave, type Raid } from "./engine";
import { FACTIONS, factionAt, isFriendly, type FactionId } from "./factions";
import { sightOf, type Sight } from "./fog";
import { planTarget } from "./plans";
import { sector } from "./sector";

export type Holder = "you" | "remnant" | "wild" | "unknown" | FactionId;
export interface Dot { coord: string; slot: number; holder: Holder; /** yours, but occupied */ lost?: boolean; home?: boolean }
export interface SystemView { n: number; dots: Dot[]; /** who dominates here */ holder: Holder; /** someone else with a foothold */ second: Holder | null; camp: boolean; sight: Sight }

export const SYSTEMS = Array.from({ length: SYSTEM_COUNT }, (_, i) => i + 1);

/** The map as you know it: planets you never scanned stay unknown. */
export function viewSystems(s: FSave): SystemView[] {
  const see = sightOf(s);
  return SYSTEMS.map((n) => {
    const sight = see[n - 1];
    const dots = sector(s.seed).filter((p) => p.system === n).map((p): Dot => {
      const c = s.colonies[p.coord];
      const holder: Holder = sight !== "open" ? "unknown" : p.owner === "home" || c ? "you" : factionAt(s, p.coord) ?? knownOwner(s, p.coord) as Holder | null ?? "unknown";
      return { coord: p.coord, slot: p.slot, holder, lost: !!c?.occupier, home: p.owner === "home" };
    });
    if (sight !== "open") return { n, dots, holder: "unknown", second: null, camp: false, sight };
    const weight = new Map<Holder, number>();
    for (const d of dots) {
      // Whatever nobody scanned belongs to the Remnant, until you know better.
      const h: Holder = d.lost || d.holder === "unknown" ? "remnant" : d.holder;
      weight.set(h, (weight.get(h) ?? 0) + (d.home ? 5 : h === "wild" ? 0.4 : d.holder === "unknown" ? 0.7 : 1));
    }
    const order = [...weight].sort((a, b) => b[1] - a[1]).map(([h]) => h);
    return { n, dots, holder: order[0], second: order.find((h) => h !== order[0] && h !== "wild") ?? null, camp: s.factions?.camp === n, sight };
  });
}

export type LaneState = "supply" | "front" | "remnant" | "quiet";
export function viewLanes(s: FSave, systems = viewSystems(s)): { a: number; b: number; state: LaneState }[] {
  const supplied = suppliedSystems(s), at = (n: number) => systems[n - 1];
  const yours = (n: number) => at(n).dots.some((d) => d.holder === "you" && !d.lost);
  const friend = (n: number) => FACTIONS.some((f) => isFriendly(s, f.id) && at(n).dots.some((d) => d.holder === f.id));
  const passes = (n: number) => supplied.has(n) && (yours(n) || friend(n));
  return LANES.map(([a, b]) => ({
    a, b,
    state: passes(a) && passes(b) ? "supply" : (yours(a) && at(b).holder === "remnant") || (yours(b) && at(a).holder === "remnant") ? "front" : at(a).holder === "remnant" && at(b).holder === "remnant" ? "remnant" : "quiet",
  }));
}

/** The shortest way along the lanes, both ends included. */
export function route(from: number, to: number): number[] {
  const prev = new Map<number, number>([[from, from]]);
  const todo = [from];
  while (todo.length && !prev.has(to)) {
    const at = todo.shift()!;
    for (const [a, b] of LANES) {
      const n = a === at ? b : b === at ? a : null;
      if (n && !prev.has(n)) { prev.set(n, at); todo.push(n); }
    }
  }
  const out = [to];
  while (out[0] !== from) out.unshift(prev.get(out[0])!);
  return out;
}

const share = (now: number, from: number, to: number) => (to <= from ? 1 : Math.max(0, Math.min(1, (now - from) / (to - from))));

/** How far from home a fleet is: 0 at your base, 1 at its target. */
export function fleetAt(f: Fleet, now: number): { at: number; homeward: boolean } {
  if (f.phase === "out") return { at: share(now, f.launchedAt, f.arrivesAt), homeward: false };
  if (f.phase !== "back") return { at: 1, homeward: false };
  const turned = f.backAt ?? f.arrivesAt;
  const reached = share(turned, f.launchedAt, f.arrivesAt);
  return { at: reached * (1 - share(now, turned, f.returnsAt ?? turned)), homeward: true };
}

/** Raids leave from the farthest system the Remnant still holds. */
export function raidFrom(s: FSave): number {
  return [...SYSTEMS].reverse().find((n) => sector(s.seed).some((p) => p.system === n && p.owner === "remnant" && !factionAt(s, p.coord) && (!s.colonies[p.coord] || s.colonies[p.coord].occupier))) ?? SYSTEM_COUNT;
}
export const raidAt = (r: Raid, now: number) => share(now, r.launchedAt, r.arrivesAt);
export const raidTarget = (r: Raid) => (r.target ? systemOf(r.target) : 1);

/** Where the Remnant gathers, as far as you know, and which system it threatens from there. */
export function gatherings(s: FSave): { at: string; system: number }[] {
  const plan = s.world?.plan, blockade = s.world?.blockade;
  return [
    ...(plan?.known ? [{ at: plan.staging, system: planTarget(s, plan) }] : []),
    ...(blockade ? [{ at: blockade.staging, system: blockade.system }] : []),
  ];
}
