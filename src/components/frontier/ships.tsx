// Ships and emblems. Every people builds in its own shape and colour (Plan 5, 6.3). Drawn in code, no image files.

import type { UnitId } from "@/game/frontier/config";
import { FACTIONS, type FactionId } from "@/game/frontier/factions";
import { HullArt, type Style } from "./hulls";
import { RACES, raceDef, type RaceId } from "@/game/frontier/races";

export type People = RaceId | FactionId | "remnant";
export const PEOPLE_COLOR: Record<People, string> = {
  hearthborn: raceDef("hearthborn").color, vael: raceDef("vael").color, ixen: raceDef("ixen").color,
  combine: "#5fcf8f", clans: "#e67fc4", drift: "#cfdcf0", remnant: "#e2503f",
};
const STYLE: Record<People, Style> = { hearthborn: "block", vael: "wing", ixen: "shard", combine: "block", clans: "claw", drift: "wing", remnant: "claw" };

/** One ship as SVG shapes, about 40 by 26 around 0,0, to place inside another drawing. */
export function ShipShape({ unit, people }: { unit: UnitId; people: People }) {
  return <HullArt unit={unit} style={STYLE[people]} color={PEOPLE_COLOR[people]} dark={people === "remnant"} />;
}

export function ShipArt({ unit, people, size = 40 }: { unit: UnitId; people: People; size?: number }) {
  return <svg width={size} height={size * 0.62} viewBox="-22 -13.6 44 27.2" aria-hidden style={{ flex: "none" }}><ShipShape unit={unit} people={people} /></svg>;
}

const MARK: Record<People, string> = {
  // A hearth fire under a roof.
  hearthborn: "M3 11L12 4L21 11M6 10V20H18V10M12 11C14.5 13.5 15 15 13.8 17.5H10.2C9 15.5 10.5 14 12 11Z",
  // Wings around a star.
  vael: "M12 3V9M12 14V21M12 11.5L2 6C3.5 11 6 14 12 14C18 14 20.5 11 22 6Z",
  // An eye that hears.
  ixen: "M2 12C6 6 18 6 22 12C18 18 6 18 2 12ZM12 8.5L15 12L12 15.5L9 12ZM12 2V5M12 19V22",
  combine: "M12 3L20 7.5V16.5L12 21L4 16.5V7.5ZM4 7.5L12 12L20 7.5M12 12V21",
  clans: "M5 3L19 19M19 3L5 19M3 16L8 21M21 16L16 21",
  drift: "M3 9C7 5 10 13 14 9S20 7 21 9M3 15C7 11 10 19 14 15S20 13 21 15",
  remnant: "M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9ZM12 9.5V14.5M9.5 12H14.5",
};
export const peopleName = (p: People) => (p === "remnant" ? "Remnant" : RACES.find((r) => r.id === p)?.name ?? FACTIONS.find((f) => f.id === p)!.name);
export function Emblem({ people, size = 24 }: { people: People; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={PEOPLE_COLOR[people]} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: "none" }}><path d={MARK[people]} /></svg>;
}
