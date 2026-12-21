// Frontier balance: ships, enemy units, scans, frontier buildings and research. Pure data + formulas.
// Every number is a first guess to tune while playing (see docs/FRONTIER.md).

import { BUILDINGS, TECHS, type BuildingDef, type Cost, type TechDef } from "../config";

// ---------- units ----------

export type ShipId = "escort" | "striker" | "lander";
export type EnemyId = "drone" | "turret" | "raider";
export type UnitId = ShipId | EnemyId;

export interface UnitDef {
  id: UnitId;
  name: string;
  blurb: string;
  attack: number;
  hull: number;
  /** Damage multiplier against each target (default 1). This is the rock-paper-scissors. */
  vs?: Partial<Record<UnitId, number>>;
  cargo?: number;
}

export const UNITS: Record<UnitId, UnitDef> = {
  escort: { id: "escort", name: "Escort", blurb: "Screens the fleet. Shreds drones and raiders, barely scratches turrets.", attack: 3, hull: 12, vs: { drone: 2, raider: 2, turret: 0.4 } },
  striker: { id: "striker", name: "Striker", blurb: "Heavy guns for cracking ground defences. Drones tear it apart if it flies alone.", attack: 6, hull: 10, vs: { turret: 2, drone: 0.5, raider: 0.6 } },
  lander: { id: "lander", name: "Lander", blurb: "Unarmed and slow. Without landers you can win a fight but bring nothing home.", attack: 0, hull: 16, cargo: 250 },
  drone: { id: "drone", name: "Drone", blurb: "Remnant interceptors. They go for strikers and landers first.", attack: 4, hull: 10, vs: { striker: 1.5, lander: 1.5, escort: 0.5, turret: 0.5 } },
  turret: { id: "turret", name: "Turret", blurb: "Fixed guns on the surface. Landers are easy targets.", attack: 5, hull: 30, vs: { lander: 1.5 } },
  raider: { id: "raider", name: "Raider", blurb: "Remnant cargo hulls. Whatever survives the fight leaves with your stock.", attack: 3, hull: 14, cargo: 200, vs: { lander: 1.5, turret: 0.5 } },
};

export interface ShipDef { id: ShipId; cost: Cost; seconds: number; /** travel time factor; a fleet moves at its slowest ship */ speed: number }
export const SHIPS: ShipDef[] = [
  { id: "escort", cost: { metals: 120, minerals: 40 }, seconds: 90, speed: 1 },
  { id: "striker", cost: { metals: 160, minerals: 90, data: 10 }, seconds: 120, speed: 1.15 },
  { id: "lander", cost: { metals: 140, minerals: 80 }, seconds: 100, speed: 1.3 },
];
export const SHIP_IDS: ShipId[] = ["escort", "striker", "lander"];
export const shipDef = (id: ShipId) => SHIPS.find((s) => s.id === id)!;
export const MAX_SHIP_BATCH = 20;

// ---------- sector ----------

export const SECTOR = 7;
export const SYSTEM_COUNT = 9;
/** Travel per jump between systems, plus a fixed launch/landing time (minutes, at speed 1). */
export const JUMP_MIN = 40;
export const BASE_MIN = 20;
/** Minerals burnt per ship per jump (there and back). */
export const FUEL_PER_SHIP_JUMP = 6;

// ---------- scans (1.2) ----------

export type ScanKind = "surface" | "defence" | "activity";
export interface ScanDef { id: ScanKind; name: string; blurb: string; data: number; minutes: number; alarm: number }
export const SCANS: ScanDef[] = [
  { id: "surface", name: "Surface scan", blurb: "Who owns it and what can be taken. Shows defences as a rough range.", data: 15, minutes: 8, alarm: 0.1 },
  { id: "defence", name: "Defence scan", blurb: "Exact drones and turrets at the moment of the scan.", data: 35, minutes: 15, alarm: 0.3 },
  { id: "activity", name: "Activity scan", blurb: "How alert they are and how likely they call for help.", data: 25, minutes: 12, alarm: 0.2 },
];
export const scanDef = (id: ScanKind) => SCANS.find((s) => s.id === id)!;
/** Extra Data and minutes per jump away from home. */
export const SCAN_DATA_PER_JUMP = 5;
export const SCAN_MIN_PER_JUMP = 4;

// ---------- alert, reinforcements, heat (3.2, 4.1) ----------

export const MAX_ALERT = 3;
/** Each alert level: +15% defenders and +15% chance to call reinforcements. */
export const ALERT_DEFENCE = 0.15;
export const ALERT_DECAY_H = 12;
export const REINFORCE_BASE = 0.15;
export const REINFORCE_PER_ALERT = 0.15;
export const MAX_HEAT = 10;
export const HEAT_ATTACK_AT = 4;
export const HEAT_DECAY_PER_DAY = 1;
/** Hours an unanswered landing decision waits before your commander decides. */
export const LANDING_WAIT_H = 12;
/** Defences rebuild and loot grows back over this many hours. */
export const REBUILD_H = 24;
export const REGROW_H = 48;
/** Enemy ETA: long at first, shorter as your research grows (Kevin's answer 3). */
export const RAID_ETA_START_H = 12;
export const RAID_ETA_MIN_H = 6;
export const RAID_ETA_PER_TECH_H = 0.5;
/** Raiders never take more than this share of a stockpile. */
export const RAID_MAX_SHARE = 0.3;
export const SALVAGE_PER_DRONE = 40;

// ---------- buildings ----------

export type FBuildingId = "shipyard" | "scanner_array" | "gun_platform" | "shield_generator";
export const FRONTIER_BUILDINGS: (Omit<BuildingDef, "id"> & { id: FBuildingId })[] = [
  { id: "shipyard", name: "Shipyard", blurb: "Builds escorts, strikers and landers. Faster with every level.", baseCost: { metals: 200, minerals: 120 }, baseSeconds: 300, max: 10, effect: "Ships 10% faster to build" },
  { id: "scanner_array", name: "Scanner Array", blurb: "Runs scans on other planets. One scan at a time per level.", baseCost: { metals: 150, minerals: 150, data: 30 }, baseSeconds: 300, max: 6, effect: "+1 scan at a time, scans 10% faster" },
  { id: "gun_platform", name: "Gun Platform", blurb: "Two turrets that defend your home when the Remnant comes.", baseCost: { metals: 250, minerals: 100 }, baseSeconds: 420, max: 10, effect: "+2 home turrets" },
  { id: "shield_generator", name: "Shield Generator", blurb: "A dome over your home. Weakens every shot fired at it.", baseCost: { metals: 300, minerals: 250, data: 40 }, baseSeconds: 600, max: 5, effect: "−10% damage taken at home" },
];
/** Production buildings carried over from First Contact. */
export const ECON_IDS = ["metal_extractor", "mineral_refinery", "solar_array", "data_uplink", "storage_depot"] as const;
export const ECON_BUILDINGS = BUILDINGS.filter((b) => (ECON_IDS as readonly string[]).includes(b.id));
export const ALL_FBUILDINGS = [...ECON_BUILDINGS, ...FRONTIER_BUILDINGS] as (Omit<BuildingDef, "id"> & { id: string })[];

// ---------- research ----------

export const FRONTIER_TECHS: TechDef[] = [
  ...TECHS.filter((t) => ["efficient_extraction", "energy_grid", "data_compression"].includes(t.id)),
  { id: "drives", name: "Fusion Drives", max: 3, effect: "Your fleets fly 10% faster per level", baseCost: { metals: 200, minerals: 200, data: 60 }, baseSeconds: 900 },
  { id: "targeting", name: "Targeting Computers", max: 3, effect: "+10% ship and turret damage per level", baseCost: { metals: 250, minerals: 150, data: 80 }, baseSeconds: 1200 },
  { id: "plating", name: "Hull Plating", max: 3, effect: "+10% ship hull per level", baseCost: { metals: 300, minerals: 150, data: 40 }, baseSeconds: 1200 },
  { id: "quiet_scanners", name: "Quiet Scanners", max: 2, effect: "−35% chance a scan alarms the target per level", baseCost: { minerals: 200, data: 120 }, baseSeconds: 1200 },
  { id: "cargo_holds", name: "Cargo Holds", max: 2, effect: "+25% lander cargo per level", baseCost: { metals: 250, minerals: 200, data: 40 }, baseSeconds: 900 },
];

// ---------- start ----------

export const F_START_LEVELS: Record<string, number> = {
  metal_extractor: 2, mineral_refinery: 2, solar_array: 3, data_uplink: 1, storage_depot: 0,
  shipyard: 1, scanner_array: 1, gun_platform: 1, shield_generator: 0,
};
export const F_START_STOCK = { metals: 1200, minerals: 700, data: 150 };
export const F_START_SHIPS: Record<ShipId, number> = { escort: 4, striker: 3, lander: 2 };
