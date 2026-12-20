// Game balance for First Contact. Pure data + formulas, no I/O.
// Every number here is a starting value to tune during the test (see docs/GAME_DESIGN.md).

export type Stock = "metals" | "minerals" | "data";
export type Resource = Stock | "energy";
export type Cost = Partial<Record<Stock, number>>;

export type BuildingId =
  | "metal_extractor"
  | "mineral_refinery"
  | "solar_array"
  | "data_uplink"
  | "storage_depot"
  | "probe_bay"
  | "trade_post"
  | "deep_array"
  | "decoder_lab"
  | "relay_beacon";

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
  /** Chapter index (0 = Chapter I) from which it can be built (A5). */
  unlockChapter?: number;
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
  {
    id: "probe_bay",
    name: "Probe Bay",
    blurb: "Builds and launches survey probes. +1 probe slot per level.",
    baseCost: { metals: 150, minerals: 100, data: 20 },
    baseSeconds: 480,
    energyPerLevel: 5,
  },
  // Chapter buildings (A5) and the megaproject (E3).
  {
    id: "trade_post",
    name: "Trade Post",
    blurb: "Automated haulers swap your spare Metals for Minerals. Better rates with every level.",
    baseCost: { metals: 250, minerals: 40 },
    baseSeconds: 300,
    energyPerLevel: 5,
    max: 5,
    unlockChapter: 1,
    effect: "Better Metals → Minerals rate",
  },
  {
    id: "deep_array",
    name: "Deep Array",
    blurb: "A field of dishes tuned to the faint signals between the stars.",
    baseCost: { metals: 300, minerals: 150, data: 40 },
    baseSeconds: 600,
    energyPerLevel: 15,
    max: 6,
    unlockChapter: 1,
    effect: "Signal missions 8% faster, signals yield 10% more",
  },
  {
    id: "decoder_lab",
    name: "Decoder Lab",
    blurb: "Quiet rooms full of people and machines that try to understand what the fragments say.",
    baseCost: { metals: 400, minerals: 250, data: 120 },
    baseSeconds: 900,
    energyPerLevel: 15,
    max: 5,
    unlockChapter: 2,
    effect: "Research 10% faster",
  },
  {
    id: "relay_beacon",
    name: "Relay Beacon",
    blurb: "A tower of light that can talk to the Relay. Five stages, each one taller. Hungry for Metals.",
    baseCost: { metals: 600, minerals: 150, data: 80 },
    baseSeconds: 1800,
    energyPerLevel: 20,
    max: 5,
    unlockChapter: 3,
    effect: "One stage taller",
  },
];

export const maxLevel = (def: BuildingDef) => def.max ?? MAX_BUILDING_LEVEL;

/** Metals needed for 1 Mineral at the Trade Post (E1). */
export const tradeRatio = (level: number) => Math.max(2, 3 - 0.25 * (level - 1));
export const TRADE_MIN = 100;

// ---------- planet ranks (A2) ----------

export interface RankDef { name: string; at: number; line: string }
export const RANKS: RankDef[] = [
  { name: "Outpost", at: 0, line: "A handful of domes and one stubborn probe." },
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

/** Hourly rates after applying the energy balance (see GAME_DESIGN §2). */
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
  // Specialisations live in the tech map as spec_<id> = 1 (see SPECS).
  const bonus = (r: Stock) =>
    r === "data"
      ? 1 + 0.1 * (tech.data_compression ?? 0) + 0.3 * (tech.spec_observatory ?? 0)
      : 1 + 0.05 * (tech.efficient_extraction ?? 0) + 0.25 * (tech.spec_mining ?? 0);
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
  /** Doctrines come in pairs: researching one closes the other for good. */
  excludes?: string;
}

export const TECHS: TechDef[] = [
  { id: "survey_optics", name: "Survey Optics", max: 3, effect: "−10% mission duration per level", baseCost: { minerals: 150, data: 60 }, baseSeconds: 600 },
  { id: "deep_scanning", name: "Deep Scanning", max: 3, effect: "+1 scan range (jumps) per level", baseCost: { metals: 100, minerals: 200, data: 80 }, baseSeconds: 900 },
  { id: "signal_analysis", name: "Signal Analysis", max: 3, effect: "Investigate signals up to strength = level", baseCost: { minerals: 150, data: 100 }, baseSeconds: 1000 },
  { id: "probe_shielding", name: "Probe Shielding", max: 2, effect: "Probes survive hazardous sites", baseCost: { metals: 300, minerals: 150, data: 60 }, baseSeconds: 1500 },
  { id: "efficient_extraction", name: "Efficient Extraction", max: 5, effect: "+5% Metals and Minerals per level", baseCost: { metals: 200, minerals: 200, data: 40 }, baseSeconds: 900 },
  { id: "energy_grid", name: "Energy Grid", max: 5, effect: "+5% Energy per level", baseCost: { metals: 150, minerals: 250, data: 40 }, baseSeconds: 900 },
  { id: "data_compression", name: "Data Compression", max: 3, effect: "+10% Data, +1 Data per discovery", baseCost: { minerals: 120, data: 150 }, baseSeconds: 1200 },
  { id: "xenolinguistics", name: "Xenolinguistics", max: 3, effect: "Decode Precursor fragments", baseCost: { minerals: 200, data: 220 }, baseSeconds: 1800 },
];

/** Doctrines: three pairs of mutually exclusive research paths. Pick one of each pair, or neither. */
export const DOCTRINES: TechDef[] = [
  { id: "fast_burn", name: "Fast Burn", max: 1, excludes: "patient_orbit", effect: "All missions take 20% less time", baseCost: { metals: 400, minerals: 300, data: 120 }, baseSeconds: 3600 },
  { id: "patient_orbit", name: "Patient Orbit", max: 1, excludes: "fast_burn", effect: "Discoveries yield 25% more", baseCost: { metals: 300, minerals: 400, data: 120 }, baseSeconds: 3600 },
  { id: "hardened_hulls", name: "Hardened Hulls", max: 1, excludes: "swarm_logistics", effect: "Bold missions fail half as often; careful missions lose their time penalty", baseCost: { metals: 500, minerals: 250, data: 100 }, baseSeconds: 3600 },
  { id: "swarm_logistics", name: "Swarm Logistics", max: 1, excludes: "hardened_hulls", effect: "+1 probe slot, and probes build twice as fast", baseCost: { metals: 450, minerals: 300, data: 80 }, baseSeconds: 3600 },
  { id: "resonance", name: "Resonance Theory", max: 1, excludes: "extraction_protocols", effect: "Untouched sites answer twice as fast and give 50% more", baseCost: { minerals: 350, data: 250 }, baseSeconds: 3600 },
  { id: "extraction_protocols", name: "Extraction Protocols", max: 1, excludes: "resonance", effect: "Harvesting a site yields 30% more", baseCost: { metals: 350, minerals: 350, data: 60 }, baseSeconds: 3600 },
];

export const ALL_TECHS: TechDef[] = [...TECHS, ...DOCTRINES];

export function techCost(def: TechDef, targetLevel: number): Cost {
  return scale(def.baseCost, 1.8 ** (targetLevel - 1));
}

export function techSeconds(def: TechDef, targetLevel: number, levels?: Partial<Levels>): number {
  const lab = 1 - 0.1 * (levels?.decoder_lab ?? 0);
  return Math.round(def.baseSeconds * 1.8 ** (targetLevel - 1) * lab);
}

export const PROBE_COST: Cost = { metals: 100, minerals: 60, data: 10 };
export const PROBE_SECONDS = 180;
export const START_STOCK = { metals: 500, minerals: 300, data: 50 };

// ---------- probe types (2.2) and mission risk (2.3) ----------

export type ProbeType = "scout" | "surveyor" | "lander";
export interface ProbeTypeDef { id: ProbeType; name: string; blurb: string; cost: Cost; seconds: number; time: number; reward: number; failRisk: number; hazardProof: boolean }
export const PROBE_TYPES: ProbeTypeDef[] = [
  { id: "scout", name: "Scout", blurb: "Fast and cheap. Brings back less, and breaks more easily on bold runs.", cost: { metals: 70, minerals: 40, data: 5 }, seconds: 120, time: 0.6, reward: 0.8, failRisk: 1.5, hazardProof: false },
  { id: "surveyor", name: "Surveyor", blurb: "The all-rounder. Normal speed, normal yield.", cost: PROBE_COST, seconds: PROBE_SECONDS, time: 1, reward: 1, failRisk: 1, hazardProof: false },
  { id: "lander", name: "Lander", blurb: "Slow and heavy. Survives hazards and never fails a bold run. Brings back 25% more.", cost: { metals: 180, minerals: 120, data: 30 }, seconds: 360, time: 1.3, reward: 1.25, failRisk: 0, hazardProof: true },
];
export const probeType = (id: ProbeType | undefined) => PROBE_TYPES.find((p) => p.id === (id ?? "surveyor"))!;

export type Risk = "careful" | "normal" | "bold";
export interface RiskDef { id: Risk; name: string; blurb: string; time: number; fail: number }
export const RISKS: RiskDef[] = [
  { id: "careful", name: "Careful", blurb: "Takes 30% longer. The probe never fails.", time: 1.3, fail: 0 },
  { id: "normal", name: "Normal", blurb: "Standard approach.", time: 1, fail: 0 },
  { id: "bold", name: "Bold", blurb: "30% faster, but the probe may be lost and bring nothing back.", time: 0.7, fail: 0.2 },
];
export const riskDef = (id: Risk | undefined) => RISKS.find((r) => r.id === (id ?? "normal"))!;

/** Chance (0–1) that a mission fails and the probe is lost. Hazards are separate. */
export function failChance(type: ProbeType | undefined, risk: Risk | undefined, tech: Record<string, number>) {
  const p = riskDef(risk).fail * probeType(type).failRisk * (tech.hardened_hulls ? 0.5 : 1);
  return Math.min(0.9, p);
}

/** Multiplier on mission duration from probe type, risk, specialisation and doctrine. */
export function missionFactor(type: ProbeType | undefined, risk: Risk | undefined, tech: Record<string, number>) {
  const r = riskDef(risk);
  const riskTime = r.id === "careful" && tech.hardened_hulls ? 1 : r.time;
  return probeType(type).time * riskTime * (tech.spec_observatory ? 0.85 : 1) * (tech.fast_burn ? 0.8 : 1);
}

export function probeCost(type: ProbeType, tech: Record<string, number>): Cost {
  return tech.spec_shipyard ? scale(probeType(type).cost, 0.7) : probeType(type).cost;
}
export function probeSeconds(type: ProbeType, tech: Record<string, number>) {
  return Math.round(probeType(type).seconds * (tech.spec_shipyard ? 0.5 : 1) * (tech.swarm_logistics ? 0.5 : 1));
}
export function probeSlots(levels: Levels, tech: Record<string, number>) {
  return (levels.probe_bay ?? 0) + (tech.spec_shipyard ? 1 : 0) + (tech.swarm_logistics ? 1 : 0);
}

// ---------- planet specialisation (2.4) ----------

export type SpecId = "mining" | "observatory" | "shipyard";
export const SPECS: { id: SpecId; name: string; effect: string }[] = [
  { id: "mining", name: "Mining World", effect: "+25% Metals and Minerals" },
  { id: "observatory", name: "Observatory", effect: "+30% Data, missions 15% faster" },
  { id: "shipyard", name: "Shipyard", effect: "+1 probe slot, probes 30% cheaper and twice as fast to build" },
];
/** Total building levels needed before a specialisation can be chosen. */
export const SPEC_UNLOCK_LEVELS = 14;
export const totalLevels = (levels: Partial<Levels>) => Object.values(levels).reduce((a, b) => a + (b ?? 0), 0);

// ---------- origins (5.3) ----------

export type OriginId = "colony" | "station" | "ark";
export interface OriginDef { id: OriginId; name: string; blurb: string; intro: string; levels: Partial<Levels>; tech: Record<string, number>; stock: Record<Stock, number>; probes: ProbeType[]; planetKind: string }
export const ORIGINS: OriginDef[] = [
  {
    id: "colony", name: "Mining Colony", blurb: "Strong industry from day one. Extractor 2, Refinery 1, extra Metals.",
    intro: "The colony charter was simple: dig, ship, repeat. Then the shipping lanes went quiet, and the colony started looking up instead of down.",
    levels: { metal_extractor: 2, mineral_refinery: 1, solar_array: 2, probe_bay: 1 }, tech: {}, stock: { metals: 900, minerals: 450, data: 90 }, probes: ["surveyor"], planetKind: "colony",
  },
  {
    id: "station", name: "Research Station", blurb: "Built to listen. Data Uplink 1, Signal Analysis 1, extra Data.",
    intro: "The station was put here to listen to one star. For eleven years it heard nothing. Last night, every antenna turned on its own toward the same empty patch of sky.",
    levels: { data_uplink: 1, solar_array: 1, probe_bay: 1 }, tech: { signal_analysis: 1 }, stock: { metals: 400, minerals: 300, data: 160 }, probes: ["surveyor"], planetKind: "station",
  },
  {
    id: "ark", name: "Refugee Ark", blurb: "A ship that had to land. Two probes and a bigger bay, but little stock.",
    intro: "The ark came down hard. Most of the cargo is gone. What survived are the probes, and the stubborn belief that somewhere out there is a better place to land.",
    levels: { solar_array: 1, probe_bay: 2 }, tech: {}, stock: { metals: 300, minerals: 200, data: 40 }, probes: ["surveyor", "scout"], planetKind: "ark",
  },
];
export const originById = (id: string | null | undefined) => ORIGINS.find((o) => o.id === id);
export const ORG_COST: Cost = { metals: 500 };
