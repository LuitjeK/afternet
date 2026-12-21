// Frontier balance: ships, enemy units, scans, frontier buildings and research. Pure data + formulas.
// Every number is a first guess to tune while playing (see docs/FRONTIER.md).

import { BUILDINGS, TECHS, buildingCost, buildingSeconds, type BuildingDef, type Cost, type TechDef } from "../config";

// ---------- units ----------

export type ShipId = "escort" | "striker" | "lander" | "corsair" | "sentinel" | "phantom";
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
  corsair: { id: "corsair", name: "Corsair", blurb: "Privateer ship. Fast, fights well enough, and has a hold of its own.", attack: 4, hull: 11, cargo: 120, vs: { drone: 1.5, raider: 1.5 } },
  sentinel: { id: "sentinel", name: "Sentinel", blurb: "Warden ship. A slow wall of armour that soaks up fire meant for others.", attack: 3, hull: 26, vs: { drone: 2, raider: 2, turret: 0.4 } },
  phantom: { id: "phantom", name: "Phantom", blurb: "Shade ship. A fleet of only Phantoms can't be seen coming: no call for help, no alert, no Heat from the fight.", attack: 5, hull: 8, vs: { turret: 1.5 } },
  drone: { id: "drone", name: "Drone", blurb: "Remnant interceptors. They go for strikers and landers first.", attack: 4, hull: 10, vs: { striker: 1.5, lander: 1.5, escort: 0.5, turret: 0.5 } },
  turret: { id: "turret", name: "Turret", blurb: "Fixed guns on the surface. Landers are easy targets.", attack: 5, hull: 30, vs: { lander: 1.5 } },
  raider: { id: "raider", name: "Raider", blurb: "Remnant cargo hulls. Whatever survives the fight leaves with your stock.", attack: 3, hull: 14, cargo: 200, vs: { lander: 1.5, turret: 0.5 } },
};

export interface ShipDef { id: ShipId; cost: Cost; seconds: number; /** travel time factor; a fleet moves at its slowest ship */ speed: number }
export const SHIPS: ShipDef[] = [
  { id: "escort", cost: { metals: 120, minerals: 40 }, seconds: 90, speed: 1 },
  { id: "striker", cost: { metals: 160, minerals: 90, data: 10 }, seconds: 120, speed: 1.15 },
  { id: "lander", cost: { metals: 140, minerals: 80 }, seconds: 100, speed: 1.3 },
  { id: "corsair", cost: { metals: 190, minerals: 100, data: 10 }, seconds: 130, speed: 0.9 },
  { id: "sentinel", cost: { metals: 220, minerals: 110, data: 5 }, seconds: 150, speed: 1.3 },
  { id: "phantom", cost: { metals: 170, minerals: 130, data: 25 }, seconds: 140, speed: 0.8 },
];
/** Everyone builds the first three; the others belong to a commander path (paths.ts). */
export const SHIP_IDS: ShipId[] = ["escort", "striker", "lander", "corsair", "sentinel", "phantom"];
export const COMMON_SHIPS: ShipId[] = ["escort", "striker", "lander"];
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
export const RAID_ETA_MIN_H = 8;
export const RAID_ETA_PER_TECH_H = 0.5;
/** Raiders never take more than this share of a stockpile. */
export const RAID_MAX_SHARE = 0.3;
export const SALVAGE_PER_DRONE = 40;

// ---------- colonies (Plan 4, step 1) ----------
// Balanced for 1× with a few visits a day. The 10× and 60× buttons are test tools.

export const MAX_COLONIES = 8;
export const QUEUE_LENGTH = 3;

export type RoleId = "mine" | "yard" | "fortress" | "listening" | "archive";
export interface RoleDef { id: RoleId; name: string; blurb: string; perLevel: string }
export const ROLES: RoleDef[] = [
  { id: "mine", name: "Mining world", blurb: "Sends Metals and Minerals home. Rich planets give much more.", perLevel: "More Metals and Minerals every hour" },
  { id: "yard", name: "Shipyard world", blurb: "Builds parts for your fleet, so ships cost less and finish sooner.", perLevel: "Ships 8% faster and 4% cheaper" },
  { id: "fortress", name: "Fortress", blurb: "Heavy guns that also cover your colonies in this system and one lane away.", perLevel: "+3 turrets here, +1 on every colony it covers" },
  { id: "listening", name: "Listening post", blurb: "Hears raids leave earlier. Scans in this system and one lane away are never noticed.", perLevel: "Raids seen 1 h earlier" },
  { id: "archive", name: "Archive world", blurb: "Studies what the first explorers left behind and sends Data home.", perLevel: "More Data every hour" },
];
export const roleDef = (id: RoleId) => ROLES.find((r) => r.id === id)!;
export const MAX_ROLE_LEVEL = 5;
export const MAX_BULWARK = 5;
export const YARD_TIME = 0.08;
export const YARD_COST = 0.04;
export const YARD_TIME_CAP = 0.5;
export const YARD_COST_CAP = 0.3;
export const LISTEN_CAP_H = 6;

export type ColonyWork = "role" | "bulwark";
const grow = (c: Cost, f: number): Cost => ({ metals: Math.round((c.metals ?? 0) * f), minerals: Math.round((c.minerals ?? 0) * f) });
/** Cost and time to reach a level of the planet's role, or of its Bulwark (turrets). */
export function workCost(work: ColonyWork, target: number): Cost {
  return work === "role" ? grow({ metals: 500, minerals: 300 }, 2.4 ** (target - 2)) : grow({ metals: 250, minerals: 120 }, 2 ** (target - 1));
}
export function workSeconds(work: ColonyWork, target: number) {
  return Math.round(work === "role" ? 7200 * 2.3 ** (target - 2) : 2700 * 2.1 ** (target - 1));
}
/** Every colony makes the next one more expensive. */
export const claimCost = (colonies: number): Cost => grow({ metals: 400, minerals: 250 }, 1.5 ** colonies);
/** Hours your fleet must hold a planet before the outpost stands. */
export const HOLD_WILD_H = 2;
export const HOLD_REMNANT_H = 8;
/** Extra chance (on top of the planet's call for help) that the Remnant strikes back while you hold it. */
export const STRIKE_BASE = 0.25;
/** A new colony is left alone this long. */
export const COLONY_GRACE_H = 24;
/** Share of raids aimed at a colony instead of your base, and how big those raids are. */
export const COLONY_RAID_SHARE = 0.65;
export const COLONY_RAID_SIZE = 0.6;

/** Lanes between systems: a northern and a southern arm with cross links. Supply runs along these. */
export const LANES: [number, number][] = [[1, 2], [1, 3], [2, 4], [3, 5], [4, 5], [4, 6], [5, 7], [6, 7], [6, 8], [7, 9], [8, 9]];

/** Own every planet in a system and you earn its bonus and the right to name it. */
export const SYSTEM_BONUS: Record<number, string> = {
  1: "Your base produces 15% more Metals, Minerals and Data",
  2: "Ships build 25% faster",
  3: "Fleets use half the fuel",
  4: "Your scans are never noticed",
  5: "Heat cools twice as fast",
  6: "+2 turrets on every colony",
  7: "50% more storage",
  8: "Your fleets fly 15% faster",
  9: "Remnant raids are 25% smaller",
};

// ---------- buildings ----------

export type FBuildingId = "shipyard" | "scanner_array" | "gun_platform" | "shield_generator";
export const FRONTIER_BUILDINGS: (Omit<BuildingDef, "id"> & { id: FBuildingId })[] = [
  { id: "shipyard", name: "Shipyard", blurb: "Builds escorts, strikers and landers. Every level also makes your ships better.", baseCost: { metals: 200, minerals: 120 }, baseSeconds: 300, max: 10, effect: "Ships build 10% faster, hit and hold 3% more, fly 2% faster" },
  { id: "scanner_array", name: "Scanner Array", blurb: "Runs scans on other planets. One scan at a time per level.", baseCost: { metals: 150, minerals: 150, data: 30 }, baseSeconds: 300, max: 6, effect: "+1 scan at a time, scans 10% faster" },
  { id: "gun_platform", name: "Gun Platform", blurb: "Two turrets that defend your home when the Remnant comes.", baseCost: { metals: 250, minerals: 100 }, baseSeconds: 420, max: 10, effect: "+2 home turrets" },
  { id: "shield_generator", name: "Shield Generator", blurb: "A dome over your home. Weakens every shot fired at it.", baseCost: { metals: 300, minerals: 250, data: 40 }, baseSeconds: 600, max: 5, effect: "−10% damage taken at home" },
];
/** Production buildings carried over from First Contact. */
export const ECON_IDS = ["metal_extractor", "mineral_refinery", "solar_array", "data_uplink", "storage_depot"] as const;
export const ECON_BUILDINGS = BUILDINGS.filter((b) => (ECON_IDS as readonly string[]).includes(b.id));
export const ALL_FBUILDINGS = [...ECON_BUILDINGS, ...FRONTIER_BUILDINGS] as (Omit<BuildingDef, "id"> & { id: string })[];

/**
 * Base buildings grow slower here than in First Contact: at 1× a run should last weeks, and new
 * planets should matter more than one more level at home.
 */
type AnyBuilding = Omit<BuildingDef, "id"> & { id: string };
export const baseCost = (def: AnyBuilding, target: number): Cost => {
  const c = buildingCost(def as BuildingDef, target), f = 1.18 ** (target - 1);
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round((v ?? 0) * f)])) as Cost;
};
export const baseSeconds = (def: AnyBuilding, target: number) => Math.round(buildingSeconds(def as BuildingDef, target) * 1.15 ** (target - 1));

/** What every Shipyard level above 1 adds to your ships (2.3: percentages belong to buildings, not research). */
export const YARD_POWER = 0.03;
export const YARD_SPEED = 0.02;

// ---------- earlier research ----------
// Replaced by breakthroughs (breakthroughs.ts). Levels researched before that keep working.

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
export const F_START_SHIPS: Record<ShipId, number> = { escort: 4, striker: 3, lander: 2, corsair: 0, sentinel: 0, phantom: 0 };
