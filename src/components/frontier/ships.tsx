// Ships and emblems. Every people builds in its own shape and colour (Plan 5, 6.3). Drawn in code, no image files.

import type { UnitId } from "@/game/frontier/config";
import { FACTIONS, type FactionId } from "@/game/frontier/factions";
import { RACES, raceDef, type RaceId } from "@/game/frontier/races";

export type People = RaceId | FactionId | "remnant";
export const PEOPLE_COLOR: Record<People, string> = {
  hearthborn: raceDef("hearthborn").color, vael: raceDef("vael").color, ixen: raceDef("ixen").color,
  combine: "#5fcf8f", clans: "#e67fc4", drift: "#cfdcf0", remnant: "#e2503f",
};
type Style = "block" | "wing" | "shard" | "claw";
const STYLE: Record<People, Style> = { hearthborn: "block", vael: "wing", ixen: "shard", combine: "block", clans: "claw", drift: "wing", remnant: "claw" };

/** The hull, nose to the right, centred on 0,0. */
function hull(style: Style, l: number, w: number) {
  const x = l / 2, y = w / 2;
  if (style === "block") return `M${x} ${-y / 2}V${y / 2}L${x / 2} ${y}H${-x}V${-y}H${x / 2}Z`;
  if (style === "wing") return `M${x} 0Q0 ${y * 0.5} ${-x} ${y}Q${-x * 0.45} 0 ${-x} ${-y}Q0 ${-y * 0.5} ${x} 0Z`;
  if (style === "shard") return `M${x} 0L${-x * 0.1} ${y}L${-x} ${y * 0.45}L${-x * 0.6} 0L${-x} ${-y * 0.45}L${-x * 0.1} ${-y}Z`;
  return `M${x} 0L${x * 0.1} ${y * 0.45}L${-x * 0.2} ${y}L${-x} ${y * 0.7}L${-x * 0.45} 0L${-x} ${-y * 0.7}L${-x * 0.2} ${-y}L${x * 0.1} ${-y * 0.45}Z`;
}
const SIZE: Record<UnitId, [number, number]> = { escort: [20, 11], striker: [28, 10], lander: [26, 18], corsair: [26, 13], sentinel: [28, 19], phantom: [24, 12], drone: [18, 13], raider: [28, 17], turret: [20, 14] };

/** One ship as SVG shapes, to place inside another drawing. */
export function ShipShape({ unit, people }: { unit: UnitId; people: People }) {
  const c = PEOPLE_COLOR[people], [l, w] = SIZE[unit];
  if (unit === "turret") return (
    <g>
      <path d="M-10 7A10 10 0 0 1 10 7Z" fill={c} fillOpacity=".85" />
      <path d="M0 -1L12 -7" stroke={c} strokeWidth="3" strokeLinecap="round" />
      <path d="M-12 8H12" stroke={c} strokeWidth="2" strokeOpacity=".6" />
    </g>
  );
  return (
    <g>
      <path d={`M${-l / 2 + 2} 0H${-l / 2 - 7}`} stroke={c} strokeWidth="2.4" strokeOpacity=".45" strokeLinecap="round" />
      <path d={hull(STYLE[people], l, w)} fill={c} fillOpacity={unit === "phantom" ? 0.3 : 0.9} stroke={c} strokeWidth="1" strokeLinejoin="round" />
      {unit === "striker" && <path d={`M-4 ${-w / 2 - 1.5}H${l / 2 + 4}M-4 ${w / 2 + 1.5}H${l / 2 + 4}`} stroke={c} strokeWidth="1.8" />}
      {(unit === "lander" || unit === "raider") && <path d="M-7 -3.5H-1V3.5H-7ZM1 -3H5V3H1Z" fill="#0a0f1a" fillOpacity=".6" />}
      {unit === "sentinel" && <path d={`M${l / 2 + 1} -10Q${l / 2 + 8} 0 ${l / 2 + 1} 10`} fill="none" stroke={c} strokeWidth="2.2" />}
      {unit === "corsair" && <path d={`M-3 ${-w / 2}L-9 ${-w / 2 - 5}M-3 ${w / 2}L-9 ${w / 2 + 5}`} stroke={c} strokeWidth="2" />}
      {people === "remnant" ? <circle cx="1" cy="0" r="1.8" fill="#ffe0b0" /> : <circle cx={l / 5} cy="0" r="1.5" fill="#0a0f1a" fillOpacity=".7" />}
    </g>
  );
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
