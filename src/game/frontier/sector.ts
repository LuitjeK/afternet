// The Frontier sector: nine systems, each with a few planets, generated from the run's seed.
// Coordinates are sector:system:planet (1.1), e.g. 7:3:2. Home is always 7:1:1.

import { rand } from "../rand";
import { SECTOR, SYSTEM_COUNT } from "./config";
import type { Cost } from "../config";

export type Owner = "home" | "wild" | "remnant";

export interface PlanetDef {
  coord: string;
  system: number;
  slot: number;
  name: string;
  kind: string;
  owner: Owner;
  /** Garrison at full strength, before alert. */
  drones: number;
  turrets: number;
  /** What can be taken when the planet is full. */
  loot: Required<Cost>;
}

const KINDS = ["Barren", "Desert", "Ice moon", "Iron world", "Ocean world", "Molten", "Gas giant", "Storm world", "Layered rock", "Glass plains", "Twilight world", "Dense core"];
/** Every season plays in another arm of the sector. The seed says which: whole multiples of ARM. */
export const ARM = 2 ** 31;
const ARMS: { name: string; systems: string[] }[] = [
  { name: "Sector 7", systems: ["Hearth", "Talon", "Mirel", "Okun", "Vash", "Teyra", "Grell", "Ombra", "The Bastion"] },
  { name: "Sector 7, the Sable arm", systems: ["Harrow", "Sable", "Quill", "Nerith", "Dusk", "Corrin", "Ashk", "Tamsin", "The Bastion"] },
  { name: "Sector 7, the Lantern arm", systems: ["Lantern", "Ferrow", "Isk", "Marrow", "Velm", "Sorrel", "Kest", "Undine", "The Bastion"] },
  { name: "Sector 7, the Winter arm", systems: ["Winter", "Brask", "Ellin", "Forge", "Thessaly", "Rook", "Oriel", "Cinder", "The Bastion"] },
];
const armOf = (seed: number) => ARMS[Math.floor(seed / ARM) % ARMS.length];
export const armName = (seed: number) => armOf(seed).name;
const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

export const HOME_COORD = `${SECTOR}:1:1`;
export const coordOf = (system: number, slot: number) => `${SECTOR}:${system}:${slot}`;
export const systemName = (seed: number, system: number) => armOf(seed).systems[system - 1] ?? `System ${system}`;
export const jumpsTo = (coord: string) => Math.max(0, Number(coord.split(":")[1]) - 1);

const cache = new Map<number, PlanetDef[]>();

/** Every planet in the sector, in coordinate order. Deterministic for a seed. */
export function sector(seed: number): PlanetDef[] {
  const hit = cache.get(seed);
  if (hit) return hit;
  const out: PlanetDef[] = [];
  let k = 1;
  const r = () => rand(seed + 7919 * k++);
  for (let sys = 1; sys <= SYSTEM_COUNT; sys++) {
    const count = sys === 1 ? 4 : 3 + Math.floor(r() * 3);
    for (let slot = 1; slot <= count; slot++) {
      const coord = coordOf(sys, slot);
      const kind = KINDS[Math.floor(r() * KINDS.length)];
      const name = `${systemName(seed, sys)} ${ROMAN[slot - 1]}`;
      if (sys === 1 && slot === 1) {
        out.push({ coord, system: sys, slot, name, kind: "colony", owner: "home", drones: 0, turrets: 0, loot: { metals: 0, minerals: 0, data: 0 } });
        continue;
      }
      // Home system and a few planets further out are unclaimed: little to take, nothing guarding it.
      const wild = sys === 1 || (sys <= 3 && r() < 0.35) || r() < 0.24;
      const power = wild ? 0 : (3 + 5 * (sys - 1)) * (0.6 + r() * 0.8);
      const turretShare = 0.3 + r() * 0.4;
      const turrets = Math.round((power * turretShare) / 2.5);
      const drones = Math.max(wild ? 0 : 1, Math.round(power * (1 - turretShare)));
      const rich = 0.6 + r() * 0.9;
      const scale = (wild ? 250 : 500 + 450 * (sys - 1)) * rich;
      out.push({
        coord, system: sys, slot, name, kind,
        owner: wild ? "wild" : "remnant",
        drones: wild ? 0 : drones, turrets: wild ? 0 : turrets,
        loot: { metals: Math.round(scale), minerals: Math.round(scale * (0.5 + r() * 0.4)), data: Math.round(scale * (0.05 + r() * 0.1)) },
      });
    }
  }
  cache.set(seed, out);
  return out;
}

export const planetAt = (seed: number, coord: string) => sector(seed).find((p) => p.coord === coord);
