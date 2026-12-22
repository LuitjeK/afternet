// Requirements (Plan 5, 5.1): what you need before something becomes possible. Never more than two things,
// and never one specific breakthrough, because you don't control which ones a study brings: only its area.
// The engine refuses through `need`, the screens show `unmet`.

import { ALL_FBUILDINGS, type RoleId, type ShipId } from "./config";
import { AREAS, breakDef, type Area } from "./breakthroughs";
import type { FSave } from "./engine";
import { ofRace } from "./races";
import { systemOf } from "./colonies";

export type Need = { building: string; level: number } | { area: Area } | { never: string };

const at = (building: string, level: number): Need => ({ building, level });
const area = (a: Area): Need => ({ area: a });

const SHIP_NEEDS: Record<ShipId, Need[]> = {
  escort: [at("shipyard", 1)], lander: [at("shipyard", 2)], striker: [at("shipyard", 3)],
  corsair: [at("shipyard", 4)], sentinel: [at("shipyard", 4)], phantom: [at("shipyard", 4)],
};
const ROLE_NEEDS: Record<RoleId, Need[]> = {
  mine: [], archive: [at("research_lab", 2)], yard: [at("shipyard", 3)], fortress: [at("gun_platform", 3)], listening: [at("scanner_array", 3)],
};
/** Levels of a building from which it asks for more. */
const BUILDING_NEEDS: Record<string, { from: number; needs: Need[] }[]> = {
  shield_generator: [{ from: 1, needs: [at("gun_platform", 3)] }],
  gun_platform: [{ from: 6, needs: [area("defence")] }],
  shipyard: [{ from: 7, needs: [area("fleet")] }],
  scanner_array: [{ from: 4, needs: [area("intel")] }],
  metal_extractor: [{ from: 8, needs: [area("realm")] }],
  mineral_refinery: [{ from: 8, needs: [area("realm")] }],
};

export const shipNeeds = (id: ShipId) => SHIP_NEEDS[id];
export const roleNeeds = (id: RoleId) => ROLE_NEEDS[id];
export function buildingNeeds(s: FSave, id: string, target: number): Need[] {
  if (id === "shield_generator" && ofRace(s, "vael")) return [{ never: "The Vael don't build shields" }];
  return (BUILDING_NEEDS[id] ?? []).filter((x) => target >= x.from).flatMap((x) => x.needs);
}
/** How far your fleets can go. Your own planets are never out of reach. */
export function flightNeeds(s: FSave, coord: string): Need[] {
  if (s.colonies[coord]) return [];
  const n = systemOf(coord);
  return n >= 9 ? [at("shipyard", 6), area("fleet")] : n >= 6 ? [at("shipyard", 5), area("fleet")] : n >= 4 ? [at("shipyard", 3)] : [];
}
/** Studies 1 and 2 need Lab 1, 3 and 4 Lab 2, and so on. */
export const labFor = (n: number) => [1, 1, 2, 2, 3, 3, 4, 5][n] ?? 5;
export const studyNeeds = (n: number): Need[] => [at("research_lab", labFor(n))];

export const holdsArea = (s: FSave, a: Area) => s.lab.mine.some((id) => breakDef(id).area === a);
export const met = (s: FSave, n: Need) => ("building" in n ? (s.levels[n.building] ?? 0) >= n.level : "area" in n ? holdsArea(s, n.area) : false);
export const needText = (n: Need) =>
  "building" in n ? `${ALL_FBUILDINGS.find((b) => b.id === n.building)!.name} ${n.level}` : "area" in n ? `a breakthrough in ${AREAS[n.area]}` : n.never;
export const unmet = (s: FSave, needs: Need[]) => needs.filter((n) => !met(s, n));
/** One sentence for everything that is missing, or null. */
export function missing(s: FSave, needs: Need[]): string | null {
  const open = unmet(s, needs);
  if (!open.length) return null;
  const never = open.find((n) => "never" in n);
  return never ? `${needText(never)}.` : `Needs ${open.map(needText).join(" and ")}.`;
}
