// The base economy: production buildings, energy, storage and planet ranks. Pure data + formulas, no I/O.
// Ships, colonies and everything else in the sector is in frontier/config.ts.

export type Stock = "metals" | "minerals" | "data";
export type Resource = Stock | "energy";
export type Cost = Partial<Record<Stock, number>>;

export type BuildingId =
  | "metal_extractor"
  | "mineral_refinery"
  | "solar_array"
  | "data_uplink"
  | "storage_depot";

export interface BuildingDef {
  id: BuildingId;
  name: string;
  blurb: string;
  baseCost: Cost;
  baseSeconds: number;
  produces?: { resource: Resource; base: number };
  energyPerLevel?: number;
  /** Max level (default MAX_BUILDING_LEVEL). */
  max?: number;
  /** What one more level does, for the planet screen. */
  effect?: string;
}

export const COST_GROWTH = 1.6;
export const TIME_GROWTH = 1.7;
export const MAX_BUILDING_LEVEL = 12;

export const BUILDINGS: BuildingDef[] = [
  {
    id: "metal_extractor",
    name: "Metal Extractor",
    blurb: "Drills the crust for iron, nickel and rarer alloys.",
    baseCost: { metals: 60, minerals: 15 },
    baseSeconds: 120,
    produces: { resource: "metals", base: 40 },
    energyPerLevel: 10,
  },
  {
    id: "mineral_refinery",
    name: "Mineral Refinery",
    blurb: "Separates crystalline compounds from regolith.",
    baseCost: { metals: 50, minerals: 25 },
    baseSeconds: 120,
    produces: { resource: "minerals", base: 25 },
    energyPerLevel: 10,
  },
  {
    id: "solar_array",
    name: "Solar Array",
    blurb: "Photovoltaic fields tuned to your star's spectrum.",
    baseCost: { metals: 75, minerals: 30 },
    baseSeconds: 120,
    produces: { resource: "energy", base: 22 },
  },
  {
    id: "data_uplink",
    name: "Data Uplink",
    blurb: "Listens to the deep net between the stars.",
    baseCost: { metals: 120, minerals: 80 },
    baseSeconds: 300,
    produces: { resource: "data", base: 6 },
    energyPerLevel: 15,
  },
  {
    id: "storage_depot",
    name: "Storage Depot",
    blurb: "Raises the cap on every stockpile.",
    baseCost: { metals: 200, minerals: 100 },
    baseSeconds: 360,
  },
];

export const maxLevel = (def: BuildingDef) => def.max ?? MAX_BUILDING_LEVEL;

// ---------- planet ranks ----------

export interface RankDef { name: string; at: number; line: string }
export const RANKS: RankDef[] = [
  { name: "Outpost", at: 0, line: "A handful of domes and one stubborn crew." },
  { name: "Colony", at: 10, line: "Lights on the night side. People are starting to stay." },
  { name: "Settlement", at: 20, line: "Roads between the domes, and traffic on the roads." },
  { name: "Hub", at: 32, line: "Ships come to you now. Your planet is a place on the map." },
  { name: "Beacon", at: 46, line: "From three systems away, your world is the brightest thing in the sky." },
];
/** +5% production for every rank above Outpost. */
export const RANK_BONUS = 0.05;
export function rankIndex(levels: Partial<Levels>) {
  const t = totalLevels(levels);
  let i = 0;
  RANKS.forEach((r, k) => { if (t >= r.at) i = k; });
  return i;
}

export const BASE_TRICKLE: Partial<Record<Resource, number>> = { metals: 30, minerals: 15 };

const scale = (cost: Cost, f: number): Cost =>
  Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, Math.floor((v ?? 0) * f)])) as Cost;

export function buildingCost(def: BuildingDef, targetLevel: number): Cost {
  return scale(def.baseCost, COST_GROWTH ** (targetLevel - 1));
}

export function buildingSeconds(def: BuildingDef, targetLevel: number): number {
  return Math.round(def.baseSeconds * TIME_GROWTH ** (targetLevel - 1));
}

export function productionAt(def: BuildingDef, level: number): number {
  if (!def.produces || level <= 0) return 0;
  return Math.round(def.produces.base * level * 1.1 ** level);
}

export function energyUse(def: BuildingDef, level: number): number {
  return (def.energyPerLevel ?? 0) * level;
}

export function storageCap(depotLevel: number): number {
  return Math.round(5000 * 1.5 ** depotLevel);
}

export type Levels = Record<BuildingId, number>;

/** Hourly rates after applying the energy balance. */
export function hourlyRates(levels: Levels, tech: Record<string, number> = {}) {
  let produced = 0;
  let consumed = 0;
  const raw: Record<Stock, number> = { metals: BASE_TRICKLE.metals ?? 0, minerals: BASE_TRICKLE.minerals ?? 0, data: 0 };
  for (const def of BUILDINGS) {
    const lvl = levels[def.id] ?? 0;
    consumed += energyUse(def, lvl);
    if (!def.produces) continue;
    if (def.produces.resource === "energy") produced += productionAt(def, lvl) * (1 + 0.05 * (tech.energy_grid ?? 0));
    else raw[def.produces.resource] += productionAt(def, lvl);
  }
  produced = Math.round(produced);
  const efficiency = consumed === 0 ? 1 : Math.min(1, produced / consumed);
  const bonus = (r: Stock) =>
    r === "data"
      ? 1 + 0.1 * (tech.data_compression ?? 0)
      : 1 + 0.05 * (tech.efficient_extraction ?? 0);
  const rank = 1 + RANK_BONUS * rankIndex(levels);
  const scaleStock = (r: Stock) => {
    const trickle = BASE_TRICKLE[r] ?? 0;
    return Math.round(trickle + (raw[r] - trickle) * efficiency * bonus(r) * rank);
  };
  return {
    metals: scaleStock("metals"),
    minerals: scaleStock("minerals"),
    data: scaleStock("data"),
    energy: { produced, consumed, efficiency },
  };
}

export interface TechDef {
  id: string;
  name: string;
  max: number;
  effect: string;
  baseCost: Cost;
  baseSeconds: number;
}

export const TECHS: TechDef[] = [
  { id: "efficient_extraction", name: "Efficient Extraction", max: 5, effect: "+5% Metals and Minerals per level", baseCost: { metals: 200, minerals: 200, data: 40 }, baseSeconds: 900 },
  { id: "energy_grid", name: "Energy Grid", max: 5, effect: "+5% Energy per level", baseCost: { metals: 150, minerals: 250, data: 40 }, baseSeconds: 900 },
  { id: "data_compression", name: "Data Compression", max: 3, effect: "+10% Data", baseCost: { minerals: 120, data: 150 }, baseSeconds: 1200 },
];

export const totalLevels = (levels: Partial<Levels>) => Object.values(levels).reduce((a, b) => a + (b ?? 0), 0);
