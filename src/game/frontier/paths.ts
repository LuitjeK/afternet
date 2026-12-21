// Commander paths (Plan 4, 2.2): one choice per run. Each path has a passive, a ship of its own and
// an action that needs time to come back. The rules apply in engine.ts and colonies.ts.

import type { FSave } from "./engine";
import type { RoleId, ShipId } from "./config";

export type PathId = "privateer" | "warden" | "shade";
export interface PathDef { id: PathId; name: string; style: string; passive: string; ship: ShipId; action: string; actionText: string; cooldownH: number }
export const PATHS: PathDef[] = [
  { id: "privateer", name: "Privateer", style: "Strike, take, be gone.", passive: "Fleets fly home in half the time.", ship: "corsair", action: "Ransack", actionText: "After a won landing, take everything on the planet, whatever your cargo room. Heat +4.", cooldownH: 48 },
  { id: "warden", name: "Warden", style: "What you hold, you keep.", passive: "Every colony gets 2 extra turrets.", ship: "sentinel", action: "Call to Arms", actionText: "When a raid is on its way, double the turrets at its target for that fight.", cooldownH: 48 },
  { id: "shade", name: "Shade", style: "They never know it was you.", passive: "Scans take half the time and half the Data.", ship: "phantom", action: "Turn a World", actionText: "A Remnant planet you scanned as calm (alert 0) joins you after 8 h, without a fight. It fails if they get alarmed in the meantime. Agents can also free an occupied colony.", cooldownH: 72 },
];
export const pathDef = (id: PathId) => PATHS.find((p) => p.id === id)!;

export interface PathState {
  id: PathId;
  /** When the action can be used again. */
  readyAt: number;
  turning?: { coord: string; role: RoleId; startedAt: number; until: number };
}
export const onPath = (s: FSave, id: PathId) => s.path?.id === id;

export const RANSACK_HEAT = 4;
export const TURN_H = 8;
/** Data per system away from the start of the sector. Agents need no building materials. */
export const TURN_DATA = 150;
/** An activity scan older than this no longer proves that a planet is calm. */
export const TURN_SCAN_H = 24;
export const WARDEN_TURRETS = 2;
