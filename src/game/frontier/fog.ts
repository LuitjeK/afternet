// Fog over the sector (Plan 6, 1.1). You start with your own system and two vague signals next to it.
// A scan opens a system. The way further shows once you landed there, or looked at every planet in it.
// Computed from what you did, never stored, so it can't disagree with the rest of the save.

import { LANES, SYSTEM_COUNT } from "./config";
import type { FSave } from "./engine";
import { factionAt } from "./factions";
import { sector } from "./sector";

/** open: you know what is there. near: a signal you can scan or fly to. dark: nothing, not even where it is. */
export type Sight = "open" | "near" | "dark";
const nOf = (coord: string) => Number(coord.split(":")[1]);

/** What you know of every system; index 0 is system 1. */
export function sightOf(s: FSave): Sight[] {
  const all = sector(s.seed);
  const foot = new Set<number>([1]), open = new Set<number>([1]), near = new Set<number>();
  for (const c of Object.keys(s.colonies)) foot.add(nOf(c));
  for (const [c, p] of Object.entries(s.planets)) if (p.landed || p.adapted > 0) foot.add(nOf(c));
  // An ally shares its own maps.
  const ally = s.factions?.ally;
  if (ally) for (const c of s.factions!.of[ally.id].planets) foot.add(nOf(c));
  for (const n of foot) open.add(n);
  const seen = (c: string) => !!s.intel[c] && Object.keys(s.intel[c]).length > 0;
  for (const p of all) if (seen(p.coord)) open.add(p.system);
  for (const n of open) if (!foot.has(n) && all.filter((p) => p.system === n).every((p) => seen(p.coord) || factionAt(s, p.coord))) foot.add(n);
  for (const [a, b] of LANES) { if (foot.has(a)) near.add(b); if (foot.has(b)) near.add(a); }
  // Somebody gave you the coordinates.
  for (const a of Object.values(s.factions?.asks ?? {})) if ("coord" in a) near.add(nOf(a.coord));
  const w = s.world;
  for (const p of w?.plans ?? []) if (p.known) near.add(nOf(p.staging));
  for (const c of w?.forges ?? []) near.add(nOf(c));
  if (w?.blockade) near.add(nOf(w.blockade.staging));
  // Fleets under way, from before there was fog.
  for (const f of s.fleets) if (!f.hunt && !f.find) near.add(nOf(f.coord));
  // In the last act The Bastion lights up by itself.
  if (s.season.act >= 4 || s.ending) near.add(SYSTEM_COUNT);
  return Array.from({ length: SYSTEM_COUNT }, (_, i) => (open.has(i + 1) ? "open" : near.has(i + 1) ? "near" : "dark"));
}
export const sightAt = (s: FSave, coord: string) => sightOf(s)[nOf(coord) - 1];
