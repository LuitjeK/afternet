// Frontier engine. The whole run is one JSON save and every function is pure:
// (save, game time) → new save. Events (ships done, scans back, fleets arriving, raids landing) are
// applied one at a time in time order, so a long absence replays correctly.

import { maxLevel, type Cost, type Stock } from "../config";
import { canPay, pay, settle, type Amounts, type Job } from "../economy";
import { rand } from "../rand";
import { MAX_BREAKTHROUGHS, breakDef, makeOffer, mine, newLab, remnantTakes, studyCost, studySeconds, theirs, type BreakId, type Lab } from "./breakthroughs";
import { battle, total, type BattleResult, type Force, type Mods, type RoundLog } from "./combat";
import {
  ALERT_DECAY_H, ALERT_DEFENCE, ALL_FBUILDINGS, BASE_MIN, F_START_LEVELS, F_START_SHIPS, F_START_STOCK, FUEL_PER_SHIP_JUMP,
  CLAIM_LOOK_MIN, HEAT_ATTACK_AT, HEAT_DECAY_PER_DAY, JUMP_MIN, LANDING_WAIT_H, MAX_ALERT, MAX_HEAT, MAX_SHIP_BATCH, RAID_ETA_MIN_H, RAID_ETA_PER_TECH_H,
  RAID_ETA_START_H, RAID_MAX_SHARE, REBUILD_H, REGROW_H, REINFORCE_BASE, REINFORCE_PER_ALERT, SALVAGE_PER_DRONE, SCAN_DATA_PER_JUMP,
  SCAN_MIN_PER_JUMP, COMMON_SHIPS, SHIP_IDS, UNITS, scanDef, shipDef, type ScanKind, type ShipId,
  COLONY_GRACE_H, COLONY_RAID_SHARE, COLONY_RAID_SIZE, HOLD_REMNANT_H, HOLD_WILD_H, MAX_BULWARK, MAX_COLONIES, MAX_ROLE_LEVEL, QUEUE_LENGTH,
  STRIKE_BASE, LAB_SPEED, baseCost, baseSeconds, YARD_POWER, YARD_SPEED, claimCost, roleDef, workCost, workSeconds, type ColonyWork, type RoleId,
} from "./config";
import {
  activeColonies, economyExtra, holds, isRole, listenHours, nameOfSystem, ownsSystem, quietScans, systemOf, turretsAt, yardFactor, type Colony,
} from "./colonies";
import { TIME_H, commanderOf, flee, lessonFrom, luck, momentOf, pushed, spend, studied, trapChance, yields, type Cast, type Moment, type Offer } from "./fights";
import { FEATURES, TERRAIN, closedUntil, featureAt, featureHinted, kindOf, madeFor, nextShiftAt, noCalls, onGround, shiftForce, stir, terrainOf, theirGround, turnShift, yourGround } from "./kinds";
import { PATHS, RANSACK_HEAT, TURN_DATA, TURN_H, TURN_SCAN_H, onPath, pathDef, type PathId, type PathState } from "./paths";
import { ALLY_HELP, DRIFT_WARNING_H, factionAt, factionDef, factionTick, isAlly, meetFactions, react, shiftTrust, type FactionId, type FactionsState } from "./factions";
import { chatter, nextTalkAt } from "./channel";
import { SHARED_ATTENTION, alive, hasPact, rivalAt, rivalBeaten, rivalDef, rivalEvents, rivalForce, type RivalId } from "./rivals";
import { itShuts, leviathanEvent, scatter, underIt } from "./leviathan";
import { novaForce, secretEvents, secretMod } from "./secrets";
import { busyWith, flightEvents, friendsFly, friendsSend, lifeTick } from "./neighbours";
import { askTick, endAsk, fulfilledBy, keepPromise } from "./promises";
import { JOINT_EVERY_H, JOINT_LEFT, JOINT_LOST, JOINT_WON, allShips, cutOf, jointBlocked, jointHush, partnerName, partnerShips, splitBattle, type Partner } from "./joint";
import { buildingNeeds, flightNeeds, missing, roleNeeds, shipNeeds, studyNeeds, type Need } from "./needs";
import { buildLanes, ofRace, perOrder, raceDef, type RaceId } from "./races";
import { ACTS, actAt, actStart, seasonEnd, type Season } from "./season";
import { isSpecBuilding, spec, SPEC_AT, SPECS, type SpecBuilding, type SpecId } from "./specs";
import { endQuarrel, letItPass, raiseEvent, raiseScout } from "./events";
import { hearLeaders } from "./leaders";
import { afterFight, captainHold, captainMods, captainOf, captainSpeed, checkCaptain, didDeed, freeCaptains, musterCaptains, softens, type Captain } from "./captains";
import { arriveFind, findOptions, findUntil, settleFind, type Found } from "./finds";
import type { Lead } from "./raids";
import { lordBeaten, lordGone, lordEvents, lordForce, lordMove, lordOn, lordRaids, mood, raider, reachable, wants } from "./lords";
import { MASON_BLIND, favourite, generalMet, grudge, knowsWeakness, learnGeneral, meetGeneral, raidHaste, generalDef, planGeneral, shapeRaid, type GeneralId, type GeneralState } from "./generals";
import { FORMATIONS, PRECISE_GRIT, PRECISE_LEVEL, RETREAT_AT, approachOf, formationAt, gritOf, planLine, stands, withOldPlan, type ApproachId, type Formation, type OldPlan } from "./tactics";
import type { StoryKind } from "./news";
import { DUG_FORCE, frontStep, pushBack, worldAt, worlds } from "./front";
import { FORGE_SIZE, STAGING_FORCE, carryOutPlan, learnPlan, makePlans, wonAt } from "./plans";
import { EMPTY_HOME, RAID_REST_H, homeLost, meetByOrder, meetRaid, raidHome, type HuntMode } from "./raids";
import { sightAt } from "./fog";
import { closeMissions, newStory, type Story } from "./missions";
import { newWorld, type World } from "./world";
import { LAST_RAID_H, arriveSiege, endSeason, lastRaid, type Ending, type Honour } from "./finale";
import { finishPhase, newWar, projectOn, type War } from "./war";
import { ARM, HOME_COORD, jumpsTo, type Owner, type PlanetDef } from "./sector";

/** Version 10 brought the front, three plans at once and raids you can catch. Runs from before that have ended. */
export const F_SAVE_VERSION = 10;
const H = 3_600_000;
const DAY = 24 * H;

export type Ships = Record<ShipId, number>;
export type LandingOption = "plunder" | "ransack" | "salvage" | "archives" | "sabotage" | "leave" | "claim";

export interface FQueue { id: string; kind: "building" | "ship"; target: string; targetLevel: number; count?: number; startedAt: number; finishesAt: number }
export interface PlanetState { alert: number; alertAt: number; lostDrones: number; lostTurrets: number; lostAt: number; taken: number; takenAt: number; adapted: number; /** a fleet of yours stood here */ landed?: boolean }
export interface Intel {
  surface?: { at: number; owner: Owner; loot: Required<Cost>; drones: [number, number]; turrets: [number, number] };
  defence?: { at: number; drones: number; turrets: number; /** who told you, if it wasn't a scan of your own */ from?: string };
  activity?: { at: number; alert: number; reinforce: number };
}
export interface ScanJob { id: string; kind: ScanKind; coord: string; startedAt: number; finishesAt: number; seed: number }
export interface LandingOrder { choice: LandingOption; role?: RoleId }
/** Standing orders (4.3): what your fleets do while you are away. */
export interface Orders {
  /** Reinforcements ahead: fly on, turn back if they are strong, or always turn back. */
  reinforce: "press" | "careful" | "retreat";
  /** Send half the warships at home to a colony that is about to be raided. */
  defend: boolean;
  /** Send half the warships at home to catch a raid on its way, if they will probably win. */
  meet: boolean;
  /** Warden: use Call to Arms as soon as a raid is seen. */
  arms: boolean;
}
export interface Fleet {
  id: string; coord: string; ships: Ships; seed: number; launchedAt: number; arrivesAt: number;
  phase: "out" | "landed" | "holding" | "exploring" | "back" | "home";
  returnsAt?: number;
  /** When the fleet turned for home. */
  backAt?: number;
  reinforce?: { noticeAt: number; drones: number; seen: boolean; answer?: "press" | "retreat" | "boost" };
  landedAt?: number;
  killed?: Force;
  landing?: LandingOption;
  cargo: Required<Cost>;
  /** Holding a planet to claim it: when the outpost stands, and the counterattack that may come first. */
  /** What to do on landing, given along at launch. Without it the fleet waits for you. */
  order?: LandingOrder;
  /** On a planet you want but can't pay for yet: it claims it for this role as soon as you can. */
  waitClaim?: RoleId;
  /** Sent by a standing order to help a colony; flies home after the raid. */
  helper?: boolean;
  /** Flew out on full burn, and comes home at normal speed. */
  burn?: boolean;
  /** A faction flying along (3.4). */
  partner?: Partner;
  /** On its way to The Bastion in the last act (finale.ts). */
  siege?: boolean;
  /** Lying in wait for a raid (raids.ts); `coord` only names the system. */
  hunt?: { raid: string; mode: HuntMode };
  /** Going to look at the signal in this system (finds.ts). */
  find?: number;
  /** On its way to the dark world that drifts past there (secrets.ts). */
  rogue?: boolean;
  /** How it attacks, whether it turns around when it goes badly, and who leads. */
  approach?: ApproachId;
  retreat?: boolean;
  captain?: string;
  /** How they stood when this fleet left: a scan you acted on stays true. */
  form?: Formation;
  /** Time around the planet before the fight, part of `arrivesAt`. */
  wait?: number;
  /** How hard the planet could resist when this fleet left, 0 to 1 (tactics.ts). */
  grit?: number;
  /** There was a fight, so the approach and their formation count for what comes after it. */
  fought?: boolean;
  /** From before the approaches (tactics.ts). */
  tactic?: OldPlan;
  /** They asked for a few hours before you land (fights.ts). */
  plea?: { until: number; trap: boolean; /** you said no */ fight?: boolean };
  claim?: { role: RoleId; until: number; strike?: { at: number; drones: number } };
}
export interface Raid { /** another commander, not the Remnant (rivals.ts) */ rival?: RivalId; id: string; launchedAt: number; arrivesAt: number; force: Force; seed: number; /** a colony; empty = your base */ target?: string; /** Warden: turrets doubled for this fight */ rally?: boolean; /** the world it left */ home?: string; /** you held it up once */ delayed?: boolean; general?: GeneralId }
export interface Report {
  id: string; at: number; kind: "battle" | "raid" | "scan" | "landing" | "colony"; title: string; body: string;
  won?: boolean; coord?: string; lost?: Force; killed?: Force; loot?: Cost; rounds?: RoundLog[];
  /** What nobody saw coming, who took part, and what you may still decide about it (fights.ts). */
  moment?: Moment; cast?: Cast; offer?: Offer;
  /** Who stood on both sides, to play the battle back. */
  sides?: { attacker: Force; defender: Force; you: "attacker" | "defender" };
}
export interface LogEntry { id: number; kind: "event" | "battle" | "raid" | "system" | "objective" | "colony" | "faction" | "season"; text: string; at: number; /** what the paper makes of it */ news?: { kind: StoryKind; place: string } }
export interface Stats { scans: number; defenceScans: number; shipsBuilt: number; wins: number; losses: number; plundered: number; raidsSurvived: number; raidsRepelled: number; farthestWin: number; shipsLost: number; claimed?: number; liberated?: number; joint?: number;
  /** What you did after landing, colonies you lost, Remnant plans you broke, and planets each faction lost. */
  landings?: Partial<Record<LandingOption, number>>; fallen?: number; foiled?: number; /** raids that never arrived because of you */ caught?: number; /** generals beaten where they stood */ hunted?: number; factionLost?: Partial<Record<FactionId, number>> }

export interface FSave {
  version: number;
  mode: "frontier";
  alias: string;
  homeName: string;
  createdAt: number;
  seed: number;
  stock: Amounts;
  stockAt: number;
  levels: Record<string, number>;
  queues: FQueue[];
  ships: Ships;
  planets: Record<string, PlanetState>;
  intel: Record<string, Intel>;
  scans: ScanJob[];
  fleets: Fleet[];
  heat: number;
  heatAt: number;
  incoming: Raid | null;
  reports: Report[];
  unread: string[];
  log: LogEntry[];
  objectivesDone: string[];
  stats: Stats;
  lastVisit: number;
  nextId: number;
  // v2
  colonies: Record<string, Colony>;
  /** Names you gave to systems you own completely. */
  systemNames: Record<number, string>;
  /** Your stock when you last left, for the report on return. */
  visit: { at: number; stock: Amounts } | null;
  // v3
  /** Studies and breakthroughs. */
  lab: Lab;
  // v4
  /** The commander path, once chosen. */
  path: PathState | null;
  // v5
  orders: Orders;
  // v6
  /** The three factions, once you met them. */
  factions: FactionsState | null;
  // v9
  race: RaceId;
  season: Season;
  /** What your level 5 buildings became. */
  specs: Partial<Record<SpecBuilding, SpecId>>;
  /** Plans, the front, events and messages. */
  world?: World;
  /** The stockpile, grand projects and the siege. */
  war?: War;
  /** Signals you looked at, by system. */
  finds?: Record<number, Found>;
  captains?: Captain[];
  /** The last day of which you read the paper (news.ts). */
  newsRead?: number;
  generals?: Partial<Record<GeneralId, GeneralState>>;
  /** Generals whose next fight you studied for, and what the Remnant says about how you treat those who give up. */
  studied?: Partial<Record<GeneralId, true>>;
  mercy?: number;
  /** The main mission and how it began (missions.ts). */
  story?: Story;
  ending?: Ending;
  /** Seasons you finished. They carry over, and give no power. */
  honours?: Honour[];
}

export class GameError extends Error {}

const uid = (s: FSave, p: string) => `${p}${s.nextId++}`;
const clone = (s: FSave): FSave => structuredClone(s);
const log = (s: FSave, kind: LogEntry["kind"], text: string, at: number, news?: LogEntry["news"]) => { s.log.unshift({ id: s.nextId++, kind, text, at, ...(news ? { news } : {}) }); s.log = s.log.slice(0, 200); };
export const addLog = log;
export const payable = (s: FSave, c: Cost) => canPay(s.stock, c);
export const takeId = uid;
const report = (s: FSave, r: Omit<Report, "id">) => { const id = uid(s, "r"); s.reports.unshift({ id, ...r }); s.unread.push(id);
  if (r.kind === "battle" || r.kind === "raid") scatter(s, r.coord ? systemOf(r.coord) : 1, total(r.killed ?? {}) + total(r.lost ?? {}));
  // Scans come in by the dozen, so they never push a battle out of the list.
  let scans = 0, others = 0;
  s.reports = s.reports.filter((x) => (x.kind === "scan" ? ++scans : ++others) <= (x.kind === "scan" ? 40 : 60));
  s.unread = s.unread.filter((u) => s.reports.some((x) => x.id === u)); };
const some = (f: Force): Force => Object.fromEntries(Object.entries(f).filter(([, n]) => (n ?? 0) > 0));
const sides = (r: BattleResult, you: "attacker" | "defender"): Report["sides"] => ({ attacker: some(r.attacker.start), defender: some(r.defender.start), you });
export const addReport = report;
export const battleSides = sides;
const add = (stock: Amounts, c: Cost): Amounts => ({
  metals: Math.max(0, stock.metals + (c.metals ?? 0)),
  minerals: Math.max(0, stock.minerals + (c.minerals ?? 0)),
  data: Math.max(0, stock.data + (c.data ?? 0)),
});
const noShips = (): Ships => ({ escort: 0, striker: 0, lander: 0, corsair: 0, sentinel: 0, phantom: 0 });
const noCargo = (): Required<Cost> => ({ metals: 0, minerals: 0, data: 0 });
/** A full set of ship counts from the types you name. */
export const fleetSet = (sh: Partial<Ships>): Ships => ({ ...noShips(), ...sh });
export const shipCount = (sh: Partial<Ships>) => SHIP_IDS.reduce((a, k) => a + (sh[k] ?? 0), 0);

export function isFSave(x: unknown): x is FSave {
  const s = x as FSave;
  return !!s && typeof s === "object" && s.mode === "frontier" && s.version >= 10 && s.version <= F_SAVE_VERSION && typeof s.alias === "string" && typeof s.seed === "number" && !!s.stock && !!s.ships;
}

const newOrders = (): Orders => ({ reinforce: "press", defend: false, meet: false, arms: false });

export function newFrontier(alias: string, homeName: string, now: number, seed = Math.floor(Math.random() * 2 ** 31), race: RaceId = "hearthborn", carry: { n: number; honours: Honour[] } = { n: 1, honours: [] }): FSave {
  // The seed also carries which arm of the sector this is, so later seasons have other names.
  seed = (seed % ARM) + (carry.n - 1) * ARM;
  const s: FSave = {
    version: F_SAVE_VERSION, mode: "frontier", alias, homeName: homeName || "Hearth I", createdAt: now, seed,
    stock: { ...F_START_STOCK }, stockAt: now, levels: { ...F_START_LEVELS }, queues: [], ships: { ...F_START_SHIPS },
    planets: {}, intel: {}, scans: [], fleets: [], heat: 0, heatAt: now, incoming: null, reports: [], unread: [], log: [], objectivesDone: [],
    stats: { scans: 0, defenceScans: 0, shipsBuilt: 0, wins: 0, losses: 0, plundered: 0, raidsSurvived: 0, raidsRepelled: 0, farthestWin: 0, shipsLost: 0 },
    lastVisit: now, nextId: 1, colonies: {}, systemNames: {}, visit: null, lab: newLab(), path: null, orders: newOrders(), factions: null,
    race, season: { n: carry.n, act: 1 }, specs: {}, war: newWar(), honours: carry.honours, story: newStory(now),
  };
  s.world = newWorld(s, now);
  log(s, "system", `${alias} took command at ${HOME_COORD}. You lead the ${raceDef(race).name}. Beyond your own system lies fog, and two signals you don't know.`, now);
  return s;
}

// ---------- derived state ----------

const pstate = (s: FSave, coord: string): PlanetState =>
  (s.planets[coord] ??= { alert: 0, alertAt: s.createdAt, lostDrones: 0, lostTurrets: 0, lostAt: s.createdAt, taken: 0, takenAt: s.createdAt, adapted: 0 });
const peek = (s: FSave, coord: string): PlanetState =>
  s.planets[coord] ?? { alert: 0, alertAt: s.createdAt, lostDrones: 0, lostTurrets: 0, lostAt: s.createdAt, taken: 0, takenAt: s.createdAt, adapted: 0 };

export function alertNow(s: FSave, coord: string, at: number) {
  const p = peek(s, coord);
  return Math.max(0, p.alert - Math.floor(Math.max(0, at - p.alertAt) / (ALERT_DECAY_H * (theirs(s, "deep_scan") ? 2 : 1) * H)));
}

function setAlert(s: FSave, coord: string, at: number, value: number) {
  const p = pstate(s, coord);
  p.alert = Math.max(0, Math.min(MAX_ALERT, value));
  p.alertAt = at;
}

const rebuildMs = (s: FSave) => REBUILD_H * H * (theirs(s, "lifeboats") ? 0.5 : 1);
const regrowMs = (s: FSave) => REGROW_H * H * (theirs(s, "reclaimers") ? 2 : 1);

/** The garrison right now: full strength, raised by alert and by what they learnt, minus losses not yet rebuilt. */
export function garrisonNow(s: FSave, coord: string, at: number): { drones: number; turrets: number } {
  const def = worldAt(s, coord);
  if (!def || def.owner !== "remnant" || s.colonies[coord]) return { drones: 0, turrets: 0 };
  const p = peek(s, coord);
  // Another commander's ships know nothing of alerts, acts and generals.
  const other = rivalForce(s, coord);
  if (other) { const left = Math.max(0, 1 - (at - p.lostAt) / rebuildMs(s)); return { drones: Math.max(0, other.drones - Math.round(p.lostDrones * left)), turrets: Math.max(0, other.turrets - Math.round(p.lostTurrets * left)) }; }
  const mult = (1 + ALERT_DEFENCE * alertNow(s, coord, at)) * (1 + 0.1 * p.adapted) * actAt(s, at).garrison * (s.world?.plans.some((x) => x.staging === coord) ? STAGING_FORCE : 1) * (1 + DUG_FORCE * (s.world?.front.dug[coord] ?? 0)) * (s.incoming?.home === coord ? EMPTY_HOME : 1), ground = shiftForce(s, coord), lord = lordOn(s, coord), temper = mood(s).garrison * secretMod(s, "garrison") * novaForce(s, coord), rust = secretMod(s, "drones");
  const left = Math.max(0, 1 - (at - p.lostAt) / rebuildMs(s));
  // A general who lost to you before brings more, and a known weak spot helps.
  const plan = s.world?.plans.find((x) => x.staging === coord), lead = grudge(s, plan && planGeneral(plan.kind)), blind = plan && planGeneral(plan.kind) === "mason" && knowsWeakness(s, "mason") ? MASON_BLIND : 1;
  return {
    drones: Math.max(0, Math.round(def.drones * mult * lead * ground.drones * temper * rust) + (lord ? lordForce(s, lord, at) : 0) - Math.round(p.lostDrones * left)),
    turrets: Math.max(0, Math.round((def.turrets + (theirs(s, "deep_bunkers") ? 2 : 0)) * mult * lead * blind * ground.turrets * temper) - Math.round(p.lostTurrets * left)),
  };
}

/** Silent Vaults in Remnant hands hide part of what their planets hold. */
const lootShare = (s: FSave, owner: Owner) => (owner === "remnant" && theirs(s, "silent_vaults") ? 0.6 : 1);

export function lootNow(s: FSave, coord: string, at: number): Required<Cost> {
  const def = worldAt(s, coord);
  if (!def) return noCargo();
  const p = peek(s, coord);
  const taken = p.taken * Math.max(0, 1 - (at - p.takenAt) / regrowMs(s));
  const f = Math.max(0, 1 - taken) * lootShare(s, def.owner);
  return { metals: Math.round(def.loot.metals * f), minerals: Math.round(def.loot.minerals * f), data: Math.round(def.loot.data * f) };
}

export function reinforceChance(s: FSave, coord: string, at: number) {
  if (worldAt(s, coord)?.owner !== "remnant" || rivalAt(s, coord) || noCalls(s, coord)) return 0;
  return reinforceAt(s, alertNow(s, coord, at));
}
/** The chance that a Remnant planet calls for help at this alert level. */
function reinforceAt(s: FSave, alert: number) {
  if (alert === 0 && mine(s, "jammers")) return 0;
  return Math.min(0.9, REINFORCE_BASE + REINFORCE_PER_ALERT * alert + (theirs(s, "jammers") ? 0.15 : 0));
}

export function heatNow(s: FSave, at: number) {
  return Math.max(heatFloor(s, at), s.heat - (HEAT_DECAY_PER_DAY * (ownsSystem(s, 5) ? 2 : 1) * (holds(s, "hush") ? 1.25 : 1) * (theirs(s, "open_archives") ? 0.5 : 1) * Math.max(0, at - s.heatAt)) / DAY);
}
/** In the later acts the Remnant never calms down completely, but calm enough to hold off a raid. */
export const heatFloor = (s: FSave, at: number) => Math.min(actAt(s, at).floor, heatLimit(s) - 1);

/** Raids start slow and get faster with every breakthrough (Kevin: "lange ETA, die naarmate je vordert sneller kan"). */
export const raidEtaHours = (s: Pick<FSave, "specs" | "lab">) => Math.max(RAID_ETA_MIN_H, RAID_ETA_START_H - RAID_ETA_PER_TECH_H * s.lab.mine.length) - (spec(s, "open_institute") ? 2 : 0);
/** Hours between spotting a raid and its arrival, with everything that helps you see it sooner. */
export const raidWarningHours = (s: FSave) => (raidEtaHours(s) + listenHours(s) + (mine(s, "early_warning") ? 4 : 0) + (spec(s, "deep_ear") ? 3 : 0) + (isAlly(s, "drift") ? DRIFT_WARNING_H : 0)) * secretMod(s, "warning");
/** The heat at which the Remnant sends a raid. */
export const heatLimit = (s: FSave) => HEAT_ATTACK_AT - (theirs(s, "early_warning") ? 1 : 0);
export const queueLength = (s: FSave) => (mine(s, "second_crew") ? 5 : QUEUE_LENGTH);
export const plunderHeat = (s: FSave) => (theirs(s, "matter_exchange") ? 3 : 2);
export const raidShare = (s: FSave) => (mine(s, "silent_vaults") ? 0.1 : theirs(s, "double_orders") ? 0.4 : RAID_MAX_SHARE);
export const wreckValue = (s: FSave) => SALVAGE_PER_DRONE * (mine(s, "reclaimers") ? 2 : 1);
const yardLevels = (s: FSave) => Math.max(0, (s.levels.shipyard ?? 1) - 1);

export function travelMinutes(coord: string, ships: Partial<Ships>) {
  if (shipCount(ships) === 0) ships = { escort: 1 };
  const slowest = Math.max(...SHIP_IDS.filter((k) => (ships[k] ?? 0) > 0).map((k) => shipDef(k).speed));
  return Math.round((BASE_MIN + JUMP_MIN * jumpsTo(coord)) * slowest);
}
export const fuelCost = (coord: string, ships: Partial<Ships>): Cost => ({ minerals: FUEL_PER_SHIP_JUMP * shipCount(ships) * Math.max(1, jumpsTo(coord)) });

/** Travel, fuel and ships as they are for this run, with system and shipyard bonuses. */
export const fleetMinutes = (s: FSave, coord: string, ships: Partial<Ships>) => Math.round(travelMinutes(coord, ships) * secretMod(s, "flight") * (1 - YARD_SPEED * yardLevels(s)) * (ownsSystem(s, 8) ? 0.85 : 1) * (holds(s, "well") ? 0.92 : 1) * (projectOn(s, "jump_gate") ? 0.5 : 1));
export const fleetFuel = (s: FSave, coord: string, ships: Partial<Ships>): Cost => ({ minerals: mine(s, "long_tanks") ? 0 : Math.ceil((fuelCost(coord, ships).minerals ?? 0) * (ownsSystem(s, 3) ? 0.5 : 1)) });
/** Full burn: there in 60% of the time, for four times the fuel. Long Tanks make the normal fuel free, not the extra. */
export const BURN_TIME = 0.6;
export const BURN_FUEL = 3;
export const flightMinutes = (s: FSave, coord: string, ships: Partial<Ships>, burn = false, captain?: string) => Math.round(fleetMinutes(s, coord, ships) * (burn ? BURN_TIME : 1) * captainSpeed(captainOf(s, captain)));
export const flightFuel = (s: FSave, coord: string, ships: Partial<Ships>, burn = false): Cost => ({
  minerals: (fleetFuel(s, coord, ships).minerals ?? 0) + (burn ? Math.ceil(BURN_FUEL * (fuelCost(coord, ships).minerals ?? 0) * (ownsSystem(s, 3) ? 0.5 : 1)) : 0),
});
export function shipsCost(s: FSave, id: ShipId, n: number): Cost {
  const c = shipDef(id).cost, f = yardFactor(s).cost * n;
  return { metals: Math.ceil((c.metals ?? 0) * f), minerals: Math.ceil((c.minerals ?? 0) * f), data: Math.ceil((c.data ?? 0) * f) };
}
export const shipsSeconds = (s: FSave, id: ShipId, n: number, levels = s.levels) => Math.round(shipSeconds(id, levels) * n * yardFactor(s).time * secretMod(s, "yard"));
export const noticeChance = (s: FSave, kind: ScanKind, coord: string) => (mine(s, "ghost_signals") || quietScans(s, coord) || rivalAt(s, coord) ? 0 : scanDef(kind).alarm * mood(s).notice * secretMod(s, "notice") * (spec(s, "deep_ear") ? 0.5 : 1));

const scanEffort = (s: FSave) => (onPath(s, "shade") ? 0.5 : 1);
export const scanCost = (s: FSave, kind: ScanKind, coord: string): Cost => ({ data: Math.ceil((scanDef(kind).data + SCAN_DATA_PER_JUMP * jumpsTo(coord)) * scanEffort(s) * (kind === "surface" && spec(s, "wide_net") ? 2 : 1)) });
export function scanMinutes(s: FSave, kind: ScanKind, coord: string, levels = s.levels) {
  return Math.round(scanEffort(s) * (spec(s, "deep_ear") ? 1.5 : 1) * (scanDef(kind).minutes + SCAN_MIN_PER_JUMP * jumpsTo(coord)) * (1 - 0.1 * Math.max(0, (levels.scanner_array ?? 1) - 1)));
}

export const shipSeconds = (id: ShipId, levels: Record<string, number>) => Math.round(shipDef(id).seconds * Math.max(0.3, 1 - 0.1 * ((levels.shipyard ?? 1) - 1)));
/** What one ship of this type can carry home. */
export const shipCargo = (s: FSave, id: ShipId) => Math.round((UNITS[id].cargo ?? 0) * (mine(s, "folded_holds") ? 2 : 1));
export const cargoRoom = (s: FSave, ships: Partial<Ships>) => SHIP_IDS.reduce((a, k) => a + (ships[k] ?? 0) * shipCargo(s, k), 0);
/** Metals from ships shot down in your space. */
export function salvageFrom(s: FSave, killed: Force, share = 1): number { const n = Math.round(wreckValue(s) * total(killed) * share); s.stock = add(s.stock, { metals: n }); return n; }
/** The same for a fleet with somebody who knows how to load it. */
export const fleetRoom = (s: FSave, f: Fleet) => Math.round(cargoRoom(s, f.ships) * captainHold(captainOf(s, f.captain)));
/** Only Phantoms: nobody sees this fleet coming. */
export const unseen = (ships: Partial<Ships>) => (ships.phantom ?? 0) > 0 && shipCount(ships) === ships.phantom;

// Who fights how. Yours: Shipyard levels, its specialisation, breakthroughs. Theirs: what they took from your offers.
/** How much harder your ships hit, and how much more they take, than fresh from a level 1 yard. */
export const shipEdge = (s: FSave) => 1 + YARD_POWER * yardLevels(s) + (spec(s, "elite_yard") ? 0.25 : spec(s, "mass_yard") ? -0.1 : 0);
export const myMods = (s: FSave): Mods => ({
  attack: shipEdge(s), hull: shipEdge(s), shield: 0,
  screen: mine(s, "shepherds") ? ["lander", "escort"] : undefined, vs: mine(s, "siege_lances") ? { escort: { turret: 1 } } : undefined,
});
export const landingMods = (s: FSave): Mods => ({ ...myMods(s), first: mine(s, "cold_approach") });
/** A landing led by somebody, with a plan. */
export type Led = Pick<Fleet, "approach" | "captain" | "tactic" | "grit">;
/** What the approach does in the hands of whoever leads, and on this planet if there is one. */
export const approachFor = (s: FSave, f: Led, on?: string) => { const a = approachOf(f.approach, softens(captainOf(s, f.captain)), f.grit); return on ? onGround(a, terrainOf(s, on), f.approach) : a; };
export function ledMods(s: FSave, f: Led, formation: Formation, base: Mods = landingMods(s), ambush = false, /** the planet below */ on?: string): Mods {
  const a = approachFor(s, f), m = withOldPlan(captainMods(base, captainOf(s, f.captain), ambush), f.tactic, formation);
  const out = { ...m, attack: m.attack * a.attack, hull: m.hull * a.hull };
  return on ? yourGround(out, terrainOf(s, on), f.approach) : out;
}
/** When a fleet breaks off, as an argument for `battle`. */
export const breakOff = (f: { retreat?: boolean }) => (f.retreat ? RETREAT_AT : undefined);
/** What a landing leaves you: the approach and how they stood, together. Without a fight nothing changes. */
export interface Aftermath { loot: number; outpost: number; hold: number; strike: number; /** a counterattack never (0) or always (1) comes */ strikes?: number; strikeSize: number; level: number }
export function aftermath(s: FSave, f: Led & Pick<Fleet, "fought" | "form">): Aftermath {
  if (!f.approach || !f.fought || !f.form) return { loot: 1, outpost: 1, hold: 1, strike: 1, strikeSize: 1, level: 1 };
  const a = approachFor(s, f), d = FORMATIONS[f.form];
  return { loot: a.loot * d.loot, outpost: a.outpost, hold: a.hold, strike: a.strike, strikes: d.strikes, strikeSize: d.strikeSize, level: f.approach === "precision" && (f.grit ?? 1) >= PRECISE_GRIT ? PRECISE_LEVEL : 1 };
}
export const guardMods = (s: FSave, shielded: boolean): Mods => ({ ...myMods(s), first: mine(s, "early_guns"), shield: (shielded ? 0.1 * (s.levels.shield_generator ?? 0) : 0) + (projectOn(s, "sector_shield") ? 0.15 : 0) });
export const raidMods = (s: FSave): Mods => ({
  attack: 1, hull: 1, shield: theirs(s, "shared_shield") ? 0.15 : 0, first: theirs(s, "cold_approach"),
  screen: theirs(s, "shepherds") ? ["raider", "drone"] : undefined, vs: theirs(s, "siege_lances") ? { drone: { turret: 1 } } : undefined,
});
export const groundMods = (s: FSave, adapted: number, on: string): Mods => theirGround({ attack: 1 + 0.1 * adapted, hull: 1, shield: 0, first: theirs(s, "early_guns") }, terrainOf(s, on));

/** Ships at home, as a force. */
export const homeForce = (s: FSave): Force => ({ ...s.ships, turret: gunsPerLevel(s) * (s.levels.gun_platform ?? 0) });
export const gunsPerLevel = (s: FSave) => (spec(s, "flak_ring") ? 3 : spec(s, "planet_net") ? 1 : 2);

/** What a raid will run into: your base, or the colony it is heading for. */
export function defenceAgainst(s: FSave, r: Raid): Force {
  const c = r.target ? s.colonies[r.target] : undefined;
  const f: Force = r.target ? { ...(c?.guard ?? {}), turret: c ? turretsAt(s, r.target) : 0 } : homeForce(s);
  return r.rally ? { ...f, turret: 2 * (f.turret ?? 0) } : f;
}

// ---------- heat and raids (4.1, 4.2) ----------

/** Fix the heat at this moment, before something changes how fast it cools. */
export function coolTo(s: FSave, at: number) { s.heat = heatNow(s, at); s.heatAt = at; }

export function addHeat(s: FSave, at: number, n: number) {
  s.heat = Math.max(0, Math.min(MAX_HEAT, heatNow(s, at) + n));
  s.heatAt = at;
  if (s.heat < heatLimit(s) || s.incoming || s.ending || s.war?.talks || at < s.world!.calmUntil) return;
  const k = s.nextId;
  if (mine(s, "decoys") && rand(s.seed + k * 53) < 1 / 3) {
    s.heat = Math.max(0, s.heat - 3);
    log(s, "raid", "A Remnant raid followed one of your decoys into empty space. It won't arrive.", at);
    return;
  }
  sendRaid(s, at, { heat: s.heat });
  s.heat = Math.max(0, s.heat - 3);
}

/** Ships leave for your base or a colony. Without a target they choose one themselves. */
export function sendRaid(s: FSave, at: number, { heat, target: fixed, size: factor = 1, home, from, last }: { /** the final raid of a season */ last?: boolean; heat: number; target?: string; size?: number; home?: boolean; /** the world they leave from */ from?: string }) {
  if (s.war?.last && !last) return; // what they sent last was everything they had
  const k = s.nextId;
  // A bigger realm draws bigger raids.
  const realm = Object.values(s.colonies).reduce((a, c) => a + c.level, 0);
  // Raids look for colonies first, once those have had a day to settle.
  const open = activeColonies(s).filter((c) => at - c.since >= (theirs(s, "ghost_convoys") ? 0 : COLONY_GRACE_H) * H);
  const goals = reachable(s, open, at + raidWarningHours(s) * H), rare = goals.filter((c) => featureAt(s, c.coord));
  const general = fixed ? (lordGone(s, "hammer") ? undefined : "hammer") : last ? favourite(s) : raider(s, goals, rand(s.seed + k * 71));
  // Each general knows what they want. Now and then somebody just goes for your base, or for a rare find.
  const wish = general && !fixed && !home ? wants(s, general, rare.length && rand(s.seed + k * 43) < 0.2 ? rare : goals) : null;
  const target = home ? undefined : fixed ?? (wish?.coord && (general === "thief" || rand(s.seed + k * 41) < COLONY_RAID_SHARE + 0.15) ? wish.coord : undefined);
  const size = factor * (alive(s).length ? SHARED_ATTENTION : 1) * mood(s).raid * secretMod(s, "raid") * (general ? 1 : 0.7) * actAt(s, at).raid * RAID_WEIGHT * (1 + FORGE_SIZE * s.world!.forges.length) * (target ? COLONY_RAID_SIZE : 1) * (ownsSystem(s, 9) ? 0.75 : 1) * (projectOn(s, "sector_shield") ? 0.75 : 1);
  const drones = Math.max(1, Math.round((2 + heat * 1.2 + s.stats.wins * 0.4 + realm * 0.5) * (0.85 + rand(s.seed + k * 17) * 0.3) * size)) + (theirs(s, "decoys") && rand(s.seed + k * 59) < 1 / 3 ? 4 : 0);
  const raiders = Math.max(1, Math.round((2 + heat * 0.6 + realm * 0.15) * (0.85 + rand(s.seed + k * 29) * 0.3) * size));
  if (general) meetGeneral(s, general, at);
  const force = general ? shapeRaid(s, general, { drone: drones, raider: raiders }) : { drone: drones, raider: raiders };
  const eta = Math.max(6, raidWarningHours(s) + (general ? raidHaste(general) : 0));
  s.incoming = { id: uid(s, "x"), launchedAt: at, arrivesAt: at + eta * H, force: { ...force }, seed: s.seed + k * 101, target, general, home: from ?? raidHome(s, target, s.seed + k * 67) };
  if (general) lordRaids(s, general, s.incoming.id, at);
  s.world!.calmUntil = at + (eta + RAID_REST_H * mood(s).rest) * H;
  const where = target ? `your colony ${worldAt(s, target)?.name} (${target})` : s.homeName;
  log(s, "raid", `${general ? generalDef(general).name : "A Remnant raid without a general"} is coming for ${where}${wish && (target || general === "thief") ? `, because ${wish.why}` : ""}: ${force.drone} drones and ${force.raider} raiders, arriving in ${Math.round(eta)} h.`, at);
  const ally = s.factions?.ally;
  if (ally) {
    const left = (n: number) => Math.max(1, Math.round(n * (1 - ALLY_HELP[ally.id] * (busyWith(s, ally.id) ? 0.5 : 1))));
    s.incoming.force = { drone: left(force.drone!), raider: left(force.raider!) };
    const gone = force.drone! + force.raider! - left(force.drone!) - left(force.raider!);
    if (gone > 0) log(s, "faction", `Your allies met the raid on its way and destroyed ${gone} ship${gone === 1 ? "" : "s"}. ${left(force.drone!)} drones and ${left(force.raider!)} raiders are left.`, at);
  }
  raidAlarm(s, at, target);
}
/** Everybody on your side who acts by themselves when a raid leaves: friends and standing orders. */
export function raidAlarm(s: FSave, at: number, target?: string) {
  friendsFly(s, at);
  if (s.orders.arms && onPath(s, "warden") && at >= s.path!.readyAt) rally(s, at);
  if (s.orders.meet) meetByOrder(s, at);
  if (target && s.orders.defend) sendHelp(s, target, at);
}

/** Raids are rare since you can catch them, so each one weighs more. */
export const RAID_WEIGHT = 1.3;
/** The share of warships at home that a standing order sends to help. */
const HELP_SHARE = 0.5;
/** Reinforcements worth more than this share of the fleet make a careful fleet turn back. */
export const CAREFUL_SHARE = 1 / 3;

/** Standing order: half the warships fly to the colony, if they can be there before the raid. */
function sendHelp(s: FSave, coord: string, at: number) {
  const ships = noShips();
  for (const k of SHIP_IDS) if (k !== "lander") ships[k] = Math.floor(s.ships[k] * HELP_SHARE);
  const name = worldAt(s, coord)!.name;
  const fuel = fleetFuel(s, coord, ships), arrivesAt = at + fleetMinutes(s, coord, ships) * 60_000;
  const why = shipCount(ships) === 0 ? "there are no warships at home" : arrivesAt >= s.incoming!.arrivesAt ? "they would be too late" : !canPay(s.stock, fuel) ? "there is no fuel" : null;
  if (why) { log(s, "raid", `Standing order: no help for ${name}, because ${why}.`, at); return; }
  s.stock = pay(s.stock, fuel);
  for (const k of SHIP_IDS) s.ships[k] -= ships[k];
  s.fleets.push({ id: uid(s, "f"), coord, ships, seed: 0, launchedAt: at, arrivesAt, phase: "out", cargo: noCargo(), helper: true });
  log(s, "raid", `Standing order: ${shipCount(ships)} ships left to help ${name}.`, at);
}

/** Helpers fly home once the raid is over. */
function releaseHelpers(s: FSave, c: Colony, at: number) {
  const loan = c.loan;
  c.loan = undefined;
  if (!loan) return;
  const back = noShips();
  for (const k of SHIP_IDS) { back[k] = Math.min(c.guard[k], loan[k]); c.guard[k] -= back[k]; }
  if (shipCount(back) > 0) flyBack(s, c.coord, back, at);
}

const flyBack = (s: FSave, coord: string, ships: Ships, at: number) =>
  s.fleets.push({ id: uid(s, "f"), coord, ships, seed: 0, launchedAt: at, arrivesAt: at, phase: "back", backAt: at, returnsAt: at + fleetMinutes(s, coord, ships) * 60_000, cargo: noCargo() });

/** Send a colony's guard back to base. */
function retreat(s: FSave, c: Colony, at: number) {
  flyBack(s, c.coord, c.guard, at);
  c.guard = noShips();
  c.loan = undefined;
}

/** A raid meets whoever stands there. Luck and what you studied count on both sides. */
export function holdBattle(s: FSave, r: Raid, def: Force, seed: number) {
  const l = luck(seed), mods = guardMods(s, r.target ? mine(s, "shared_shield") : true);
  return battle(r.force, def, seed, pushed(raidMods(s), l.theirs), pushed(mods, l.mine * studied(s, r.general)));
}
function holdFacts(s: FSave, r: Raid, res: BattleResult, at: number, coord?: string): Pick<Report, "moment" | "cast" | "offer"> {
  spend(s, r.general);
  if (!res.rounds.length || !total(res.defender.start)) return {};
  return { moment: momentOf(s, r.seed, { ground: coord, general: r.general }), cast: { where: "hold", general: r.general }, offer: lessonFrom(r.force, res.attacker.lost, at, r.general) };
}

/** A raid on a colony: hold it, or see it occupied until you free it. Your base is never at risk of that. */
function resolveColonyRaid(s: FSave, r: Raid, coord: string) {
  const at = r.arrivesAt;
  const c = s.colonies[coord];
  const name = worldAt(s, coord)!.name;
  if (!c || c.occupier) { log(s, "raid", `The raid on ${name} found nothing of yours and turned back.`, at); return; }
  const res = holdBattle(s, r, defenceAgainst(s, r), r.seed), facts = holdFacts(s, r, res, at, coord);
  for (const k of SHIP_IDS) c.guard[k] = res.defender.end[k] ?? 0;
  const lostShips = SHIP_IDS.reduce((a, k) => a + (res.defender.lost[k] ?? 0), 0);
  s.stats.shipsLost += lostShips;
  s.stats.raidsSurvived++;
  // After three rounds the stronger side keeps the planet. Guards that lose it break off and fly home.
  const fallen = total(res.attacker.end) > 0 && power(res.attacker.end) > power(res.defender.end);
  const repelled = total(res.attacker.end) === 0;
  if (repelled) s.stats.raidsRepelled++;
  generalMet(s, r.general, repelled, at);
  coolTo(s, at);
  if (!fallen) react(s, repelled ? "raidBroken" : "raidHeld");
  const salvage = { metals: wreckValue(s) * total(res.attacker.lost) };
  s.stock = add(s.stock, salvage);
  if (fallen) {
    coolTo(s, at);
    const hold = theirs(s, "resistance") ? 2 : 1;
    c.occupier = { drone: ((res.attacker.end.drone ?? 0) + 2) * hold, turret: 2 * hold };
    c.fellAt = at;
    s.stats.fallen = (s.stats.fallen ?? 0) + 1;
    if (!mine(s, "deep_bunkers")) {
      c.level = Math.max(1, c.level - 1);
      c.bulwark = Math.max(0, c.bulwark - 1);
    }
    c.queue = [];
    friendsSend(s, coord, at);
    if (shipCount(c.guard) > 0) retreat(s, c, at);
  }
  releaseHelpers(s, c, at);
  const title = fallen ? `${name} is occupied` : `${name} held`;
  const body = fallen
    ? `${foeOf(r)} broke through at ${coord} and took the planet. ${mine(s, "deep_bunkers") ? "Its levels are safe, but it" : "It lost one level and"} sends nothing home. Beat the ${c.occupier!.drone} drones and ${c.occupier!.turret} turrets there to get it back.`
    : `The raid on ${coord} was beaten off. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"} and salvaged ${salvage.metals} Metals.`;
  report(s, { ...facts, at, kind: "raid", coord, title, body, won: !fallen, lost: res.defender.lost, killed: res.attacker.lost, rounds: res.rounds, sides: sides(res, "defender") });
  log(s, "raid", `${title}. ${body}`, at);
}

const foeOf = (r: Raid) => (r.rival ? rivalDef(r.rival).name : "The Remnant");
function resolveRaid(s: FSave, r: Raid) {
  s.incoming = null;
  // Even they don't fly into that.
  if (underIt(s, r.target ?? HOME_COORD)) { log(s, "raid", `The raid saw what lies over ${r.target ? worldAt(s, r.target)!.name : s.homeName}, and turned around.`, r.arrivesAt); return; }
  if (r.target) return resolveColonyRaid(s, r, r.target);
  const at = r.arrivesAt;
  const def = defenceAgainst(s, r);
  const res = holdBattle(s, r, def, r.seed), facts = holdFacts(s, r, res, at);
  for (const k of SHIP_IDS) s.ships[k] = res.defender.end[k] ?? 0;
  const lostShips = SHIP_IDS.reduce((a, k) => a + (res.defender.lost[k] ?? 0), 0);
  s.stats.shipsLost += lostShips;
  const raiders = res.attacker.end.raider ?? 0;
  let stolen: Required<Cost> = noCargo();
  if (raiders > 0) {
    const room = raiders * (UNITS.raider.cargo ?? 0) * (theirs(s, "folded_holds") ? 2 : 1);
    const cap = (k: Stock) => s.stock[k] * raidShare(s);
    const want = cap("metals") + cap("minerals") + cap("data");
    const f = want > 0 ? Math.min(1, room / want) : 0;
    stolen = { metals: Math.round(cap("metals") * f), minerals: Math.round(cap("minerals") * f), data: Math.round(cap("data") * f) };
    s.stock = add(s.stock, { metals: -stolen.metals, minerals: -stolen.minerals, data: -stolen.data });
  }
  const refund: Required<Cost> = isAlly(s, "combine") ? { metals: Math.round(stolen.metals / 2), minerals: Math.round(stolen.minerals / 2), data: Math.round(stolen.data / 2) } : noCargo();
  s.stock = add(s.stock, refund);
  const paid = refund.metals + refund.minerals + refund.data > 0 ? " The Tessari Combine paid back half of it." : "";
  const repelled = total(res.attacker.end) === 0;
  const salvage = { metals: wreckValue(s) * ((res.attacker.lost.drone ?? 0) + (res.attacker.lost.raider ?? 0)) };
  s.stock = add(s.stock, salvage);
  s.stats.raidsSurvived++;
  if (repelled) s.stats.raidsRepelled++;
  generalMet(s, r.general, repelled, at);
  coolTo(s, at);
  react(s, repelled ? "raidBroken" : "raidHeld");
  const took = stolen.metals + stolen.minerals + stolen.data;
  const title = repelled ? "Raid repelled" : took > 0 ? "Raid: stock taken" : "Raid driven off";
  const body = repelled
    ? `Every ship ${r.rival ? `of ${rivalDef(r.rival).name} ` : "of the Remnant "}that came for ${s.homeName} was destroyed. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"} and salvaged ${salvage.metals} Metals from the wrecks.`
    : took > 0
      ? `${raiders} raider${raiders === 1 ? "" : "s"} got through and left with ${stolen.metals} Metals, ${stolen.minerals} Minerals and ${stolen.data} Data.${paid} You lost ${lostShips} ship${lostShips === 1 ? "" : "s"}. Your buildings are untouched.`
      : `The raiders broke off before they could land. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"}.`;
  report(s, { ...facts, at, kind: "raid", title, body, won: repelled, lost: res.defender.lost, killed: res.attacker.lost, loot: stolen, rounds: res.rounds, sides: sides(res, "defender") });
  log(s, "raid", `${title}. ${body}`, at);
}

// ---------- scans (1.2, 1.3) ----------

/** What a surface scan shows: loot measured, defences estimated. */
function surfaceIntel(s: FSave, coord: string, at: number, seed: number): Intel["surface"] {
  const { owner } = worldAt(s, coord)!, g = garrisonNow(s, coord, at);
  const spread = (n: number, k: number): [number, number] => {
    if (n === 0) return [0, owner === "remnant" ? 2 : 0];
    const a = 0.2 + 0.4 * rand(seed + k);
    return [Math.max(0, Math.floor(n * (1 - a))), Math.ceil(n * (1 + (0.8 - a)))];
  };
  return { at, owner, loot: lootNow(s, coord, at), drones: spread(g.drones, 1), turrets: spread(g.turrets, 2) };
}

/** You see for yourself who is there now. */
export const reveal = (s: FSave, coord: string, at: number) => { s.intel[coord] = { surface: surfaceIntel(s, coord, at, s.seed + Math.round(at / H)) }; };

/** Everything about one planet, exactly, and who told you. */
export function fullIntel(s: FSave, coord: string, at: number, from: string): Intel {
  const g = garrisonNow(s, coord, at);
  return {
    surface: { at, owner: worldAt(s, coord)!.owner, loot: lootNow(s, coord, at), drones: [g.drones, g.drones], turrets: [g.turrets, g.turrets] },
    defence: { at, ...g, from },
    activity: { at, alert: alertNow(s, coord, at), reinforce: reinforceChance(s, coord, at) },
  };
}

/** Your ally passes on a scan: the nearest planet you know nothing about, or else the one you saw longest ago. */
function shareScan(s: FSave, at: number) {
  const ally = s.factions?.ally;
  if (!ally) return;
  const open = worlds(s).filter((p) => p.system > 1 && !s.colonies[p.coord] && !factionAt(s, p.coord));
  const seen = (p: PlanetDef) => s.intel[p.coord]?.surface?.at ?? -1;
  const p = [...open].sort((a, b) => seen(a) - seen(b) || a.system - b.system)[0];
  if (!p) return;
  if (ally.id === "drift") s.intel[p.coord] = fullIntel(s, p.coord, at, "your allies, the Drift");
  else s.intel[p.coord] = { ...s.intel[p.coord], surface: surfaceIntel(s, p.coord, at, s.seed + s.factions!.tick * 613) };
  log(s, "faction", `Your allies shared a scan of ${p.name} (${p.coord}).`, at);
}

/** Promises about a planet keep themselves once you did what you said. */
function honour(s: FSave, what: "scan" | "win", coord: string, at: number) {
  for (const id of fulfilledBy(s, what, coord)) { coolTo(s, at); log(s, "faction", keepPromise(s, id), at); }
}

function finishScan(s: FSave, j: ScanJob) {
  s.scans = s.scans.filter((x) => x.id !== j.id);
  const def = worldAt(s, j.coord)!;
  const at = j.finishesAt;
  const intel = (s.intel[j.coord] ??= {});
  const g = garrisonNow(s, j.coord, at);
  s.stats.scans++;
  let text = "";
  const deep = j.kind === "surface" && mine(s, "deep_scan");
  if (j.kind === "surface") {
    intel.surface = surfaceIntel(s, j.coord, at, j.seed);
    text = def.owner === "remnant" ? `${rivalAt(s, j.coord) ? `Held by ${rivalDef(rivalAt(s, j.coord)!).name}.` : "Remnant-held."} Defences estimated, loot measured.` : "Unclaimed. Nothing guards it.";
    text = `${madeFor(s, j.coord)}. ${kindOf(s, j.coord).text} ${text}${featureHinted(s, j.coord) ? " There is something here your instruments can't name. An activity scan might." : ""}`;
    if (spec(s, "wide_net")) {
      const more = worlds(s).filter((p) => p.system === def.system && p.coord !== j.coord && p.owner !== "home" && !s.colonies[p.coord] && !factionAt(s, p.coord));
      for (const [i, p] of more.entries()) s.intel[p.coord] = { ...s.intel[p.coord], surface: surfaceIntel(s, p.coord, at, j.seed + 17 * (i + 1)) };
      if (more.length) text += ` The net also caught ${more.map((p) => p.name).join(", ")}.`;
    }
  }
  if (j.kind === "defence" || deep) {
    s.stats.defenceScans++;
    intel.defence = { at, ...g };
    honour(s, "scan", j.coord, at);
    text += ` ${g.drones} drones and ${g.turrets} turrets.${total({ drone: g.drones, turret: g.turrets }) ? ` They stand as ${{ wall: "a wall", swarm: "a swarm", open: "an open ring" }[formationAt(s, j.coord, at)]}.` : ""} ${TERRAIN[terrainOf(s, j.coord)].name}: ${lower(TERRAIN[terrainOf(s, j.coord)].text)}`;
  }
  if (j.kind === "activity" || deep) {
    intel.activity = { at, alert: alertNow(s, j.coord, at), reinforce: reinforceChance(s, j.coord, at) };
    text += ` Alert ${intel.activity.alert} of ${MAX_ALERT}, ${Math.round(intel.activity.reinforce * 100)}% chance they call for help. ${kindOf(s, j.coord).life}`;
    const rare = featureAt(s, j.coord);
    if (rare) text += ` Rare find: ${lower(FEATURES[rare].name)}. ${FEATURES[rare].gives} for whoever holds this planet.`;
    if (def.owner === "remnant" && !rivalAt(s, j.coord)) learnPlan(s, at, "The scan caught their orders");
    const who = s.world!.plans.find((x) => x.staging === j.coord), general = who ? planGeneral(who.kind) : s.incoming?.home === j.coord ? s.incoming.general : undefined;
    if (general) { meetGeneral(s, general, at); learnGeneral(s, general, at); }
  }
  let noticed = false;
  if (def.owner === "remnant" && rand(j.seed ^ 0x2545f491) < noticeChance(s, j.kind, j.coord)) {
    noticed = true;
    setAlert(s, j.coord, at, alertNow(s, j.coord, at) + (theirs(s, "ghost_signals") ? 2 : 1));
    if (intel.activity) intel.activity = { ...intel.activity, at, alert: alertNow(s, j.coord, at), reinforce: reinforceChance(s, j.coord, at) };
  }
  report(s, { at, kind: "scan", coord: j.coord, title: `${scanName(j.kind)} of ${j.coord}`, body: `${text.trim()}${noticed ? " They noticed the scan: alert raised." : ""}`, won: !noticed });
}
const lower = (x: string) => x[0].toLowerCase() + x.slice(1);
const scanName = (k: ScanKind) => scanDef(k).name;

// ---------- fleets (2.2, 3.1, 3.2, 3.3) ----------

/** Take the losses of a landing. With Lifeboats one in three lost ships makes it back. Returns what is really gone. */
export function surviveBattle(s: FSave, f: Fleet, res: BattleResult): Ships {
  const gone = noShips();
  for (const k of SHIP_IDS) {
    const lost = res.attacker.lost[k] ?? 0, saved = mine(s, "lifeboats") ? Math.round(lost / 3) : 0;
    gone[k] = lost - saved;
    f.ships[k] = (res.attacker.end[k] ?? 0) + saved;
  }
  return gone;
}

/** A fleet reaches one of your own colonies: it stands guard, after freeing the planet if it was occupied. */
function arriveColony(s: FSave, f: Fleet, c: Colony) {
  const at = f.arrivesAt;
  const name = worldAt(s, f.coord)!.name;
  if (c.occupier) {
    const before = shipCount(f.ships), form = f.form ?? formationAt(s, f.coord, at);
    const l = luck(f.seed), res = battle({ ...f.ships }, c.occupier, f.seed, pushed(ledMods(s, f, form, landingMods(s), false, f.coord), l.mine), pushed(stands(groundMods(s, 0, f.coord), f.approach, form), l.theirs), breakOff(f));
    const gone = surviveBattle(s, f, res);
    const lost = shipCount(gone);
    afterFight(s, f.captain, { won: res.won, share: lost / before, wiped: shipCount(f.ships) === 0, where: f.coord, seed: f.seed }, at);
    s.stats.shipsLost += lost;
    const freed = res.won && shipCount(f.ships) > 0;
    const facts = { at, coord: f.coord, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: sides(res, "attacker"), moment: momentOf(s, f.seed, { ground: f.coord, captain: f.captain }), cast: { where: "land" as const, approach: f.approach, captain: captainOf(s, f.captain)?.name, form } };
    if (!freed) {
      s.stats.losses++;
      if (total(res.defender.end) > 0) c.occupier = res.defender.end;
      report(s, { ...facts, kind: "battle", title: `${name} is still occupied`, body: `The occupiers held on.${res.fled ? " Your fleet broke off, as you ordered." : ""} You lost ${lost} ship${lost === 1 ? "" : "s"}; the rest are flying home.${planLine(f.approach, form)}`, won: false });
      log(s, "battle", `Your attempt to free ${name} failed.`, at);
      goHome(s, f, at);
      return;
    }
    coolTo(s, at);
    c.occupier = null;
    c.since = at;
    s.stats.liberated = (s.stats.liberated ?? 0) + 1;
    const was = c.level;
    if (f.approach === "storm") c.level = Math.max(1, c.level - 1);
    if (f.approach === "precision") c.level = Math.min(MAX_ROLE_LEVEL, c.level + 1);
    const state = c.level < was ? " The storm cost the planet a level." : c.level > was ? " Nothing of value was hit: the planet gains a level." : "";
    report(s, { ...facts, kind: "battle", title: `${name} is free`, body: `You took ${name} back and lost ${lost} ship${lost === 1 ? "" : "s"}.${state} The fleet stays there as its guard.${planLine(f.approach, form)}`, won: true });
    log(s, "colony", `${name} is yours again.`, at);
  } else log(s, "colony", `Your ships now guard ${name}.`, at);
  for (const k of SHIP_IDS) c.guard[k] += f.ships[k];
  if (f.helper && s.incoming?.target === f.coord) { c.loan ??= noShips(); for (const k of SHIP_IDS) c.loan[k] += f.ships[k]; }
  f.phase = "home";
}

function arrive(s: FSave, f: Fleet) {
  if (f.siege) return arriveSiege(s, f);
  if (f.hunt) return meetRaid(s, f);
  if (f.find) return arriveFind(s, f);
  if (s.colonies[f.coord]) return arriveColony(s, f, s.colonies[f.coord]);
  const at = f.arrivesAt;
  const def = worldAt(s, f.coord)!;
  let g = garrisonNow(s, f.coord, at), gave = "";
  const lord = lordOn(s, f.coord);
  const them: Force = { drone: g.drones, turret: g.turrets }, chief = lord ?? (rivalAt(s, f.coord) ? undefined : commanderOf(s, f.coord)), helped = !!f.reinforce && f.reinforce.answer !== "retreat" && f.reinforce.drones > 0;
  // Somebody much stronger in the sky: they may leave, give up, or ask for time (fights.ts).
  const rival = rivalAt(s, f.coord);
  const doubt = def.owner !== "remnant" || rival || helped || lord ? null : f.plea ? (f.plea.fight || f.plea.trap ? null : "gone") : yields(s, f, them);
  if (doubt === "time") {
    f.plea = { until: at + TIME_H * H, trap: rand(f.seed + 60_101) < trapChance(s) };
    f.arrivesAt += TIME_H * H;
    f.wait = (f.wait ?? 0) + TIME_H * H;
    log(s, "battle", `The garrison of ${def.name} asks for ${TIME_H} hours to leave. Your fleet waits above the planet. You can refuse on the Fleets screen.`, at);
    return;
  }
  const caught = f.plea?.trap && !f.plea.fight ? Math.max(2, Math.round(g.drones * 0.4)) : 0;
  if (doubt) {
    const p = pstate(s, f.coord), left = Math.max(0, 1 - (at - p.lostAt) / rebuildMs(s)), to = doubt === "surrender" ? null : flee(s, f.coord, g.drones, at);
    p.lostDrones = Math.round(p.lostDrones * left) + g.drones;
    p.lostTurrets = Math.round(p.lostTurrets * left) + g.turrets;
    p.lostAt = at;
    gave = doubt === "surrender" ? `They saw your fleet and laid down their guns: ${g.drones} drone${g.drones === 1 ? "" : "s"} and ${g.turrets} turret${g.turrets === 1 ? "" : "s"}.` : `${doubt === "gone" ? "They kept their word and left" : "They didn't wait for you"}${to ? `: their drones went to ${worldAt(s, to)!.name} (${to}), and stand guard there now` : ""}.`;
    g = { drones: 0, turrets: 0 };
  }
  const shadow = unseen(f.ships) && !f.partner && !f.wait;
  if (f.partner) f.partner.cut = cutOf(f.partner.id, f.ships, f.partner.ships);
  const extra = (f.reinforce && f.reinforce.answer !== "retreat" ? f.reinforce.drones : 0) + caught;
  const defender: Force = { drone: g.drones + extra, turret: g.turrets }, form = f.form ?? formationAt(s, f.coord, at);
  const p = pstate(s, f.coord);
  const res: BattleResult = total(defender) === 0
    ? { won: true, rounds: [], attacker: { start: allShips(f), end: allShips(f), lost: {} }, defender: { start: {}, end: {}, lost: {} } }
    : battle(allShips(f), defender, f.seed, pushed(ledMods(s, f, form, landingMods(s), false, f.coord), luck(f.seed).mine * studied(s, chief)), pushed(stands(groundMods(s, p.adapted, f.coord), f.approach, form), luck(f.seed).theirs), breakOff(f));
  const facts: Partial<Report> = total(defender) === 0 ? (doubt === "surrender" ? { offer: { kind: "mercy", until: at + LANDING_WAIT_H * H, data: 0, force: them } } : {})
    : { moment: momentOf(s, f.seed, { ground: f.coord, captain: f.captain, general: chief }), cast: { where: "land", approach: f.approach, captain: captainOf(s, f.captain)?.name, general: chief, form }, offer: lessonFrom(defender, res.defender.lost, at, chief) };
  if (total(defender) > 0) { f.fought = true; f.form = form; spend(s, chief); }
  const before = shipCount(f.ships), landers = f.ships.lander, gone = surviveBattle(s, f, splitBattle(f, res));
  const lost = shipCount(gone);
  if (total(defender) > 0) afterFight(s, f.captain, { won: res.won, share: lost / before, wiped: shipCount(f.ships) === 0, where: f.coord, seed: f.seed }, at);
  s.stats.shipsLost += lost;
  // Garrison losses (reinforcements leave again afterwards).
  const killedD = Math.min(g.drones, res.defender.lost.drone ?? 0), killedT = res.defender.lost.turret ?? 0;
  if (killedD || killedT) {
    const left = Math.max(0, 1 - (at - p.lostAt) / rebuildMs(s));
    p.lostDrones = Math.round(p.lostDrones * left) + killedD;
    p.lostTurrets = Math.round(p.lostTurrets * left) + killedT;
    p.lostAt = at;
  }
  f.killed = res.defender.lost;
  if (lord && total(defender) > 0) { if (res.won && shipCount(f.ships) > 0) lordBeaten(s, lord, f.coord, at); else { meetGeneral(s, lord, at); generalMet(s, lord, false, at); } }
  if (def.owner === "remnant" && !rival && !shadow) {
    setAlert(s, f.coord, at, alertNow(s, f.coord, at) + 1);
    addHeat(s, at, f.fought && f.approach ? approachFor(s, f).heat + FORMATIONS[form].heat : 1);
  }
  const lostTxt = `${res.fled ? "Your fleet broke off, as you ordered. " : ""}${lost ? `You lost ${lost} ship${lost === 1 ? "" : "s"}.` : "No ships lost."}${f.partner ? ` The ${partnerName(f.partner).replace(/^The /, "")} fought beside you.` : ""}`;
  if (f.partner && total(defender) > 0) {
    const won = res.won && shipCount(f.ships) > 0;
    coolTo(s, at);
    shiftTrust(s, f.partner.id, won ? JOINT_WON : -JOINT_LOST);
    if (won) s.stats.joint = (s.stats.joint ?? 0) + 1;
  }
  if (res.won && shipCount(f.ships) > 0) {
    if (def.owner === "remnant") { coolTo(s, at); if (rival) rivalBeaten(s, rival, f.coord, at); else react(s, "win"); honour(s, "win", f.coord, at); wonAt(s, f.coord, at); homeLost(s, f.coord, at); s.stats.wins++; s.stats.farthestWin = Math.max(s.stats.farthestWin, def.system); p.adapted = Math.min(5, p.adapted + (theirs(s, "second_crew") ? 2 : 1)); }
    f.phase = "landed";
    f.landedAt = at;
    p.landed = true;
    const boarded = mine(s, "boarding_crews") ? Math.floor((res.defender.lost.drone ?? 0) / 4) : 0;
    f.ships.escort += boarded;
    // Without a lander nobody can claim the planet, whatever the order was.
    const noLander = landers > 0 && f.ships.lander === 0, follows = f.order && !(noLander && f.order.choice === "claim");
    const body = total(defender) === 0 ? `${gave ? `${gave} ` : ""}Your fleet touched down on ${def.name} unopposed.${f.order ? "" : " Decide what to do there."}` : `${caught ? "They had used the hours you gave them to call for help. " : ""}The defenders of ${def.name} are down. ${lostTxt}${planLine(f.approach, form)}${boarded ? ` Your crews took over ${boarded} drone${boarded === 1 ? "" : "s"}: they fly as escorts now.` : ""} ${noLander ? ` ${landers === 1 ? "Your lander was" : `All ${landers} landers were`} shot down, so this fleet can't claim the planet.` : ""} Your fleet is on the surface${follows ? " and follows its order." : ": decide what to do there."}`;
    if (gave) log(s, "battle", `${def.name}: ${gave}`, at);
    report(s, { ...facts, at, kind: "battle", coord: f.coord, title: gave ? `${def.name} without a fight` : `Victory at ${f.coord}`, body, won: true, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: sides(res, "attacker") });
    pushBack(s, f.coord, at);
    freeCaptains(s, f.coord, at);
    if (total(defender) > 0) log(s, "battle", `Victory at ${f.coord} (${def.name}). ${lostTxt}`, at);
    if (f.order) followOrder(s, f, at);
  } else {
    if (def.owner === "remnant") { s.stats.losses++; coolTo(s, at); if (!rival) react(s, "loss"); }
    const left = shipCount(f.ships);
    if (def.owner === "remnant" && !rival && theirs(s, "boarding_crews") && lost > 1) {
      const keep = Math.max(0, 1 - (at - p.lostAt) / rebuildMs(s));
      p.lostDrones = Math.round(p.lostDrones * keep) - Math.floor(lost / 2);
      p.lostTurrets = Math.round(p.lostTurrets * keep);
      p.lostAt = at;
    }
    goHome(s, f, at);
    const body = left
      ? `${def.name} held. ${lostTxt} ${left} ship${left === 1 ? " is" : "s are"} limping home.${extra ? ` ${extra} ${caught ? "drones had used the hours you gave them to get here" : "reinforcement drones joined the defence"}.` : ""}${planLine(f.approach, form)}`
      : `${def.name} held, and none of your ships made it out.${extra ? ` ${extra} reinforcement drones joined the defence.` : ""}${planLine(f.approach, form)}`;
    report(s, { ...facts, at, kind: "battle", coord: f.coord, title: `Defeat at ${f.coord}`, body, won: false, lost: gone, killed: res.defender.lost, rounds: res.rounds, sides: sides(res, "attacker") });
    log(s, "battle", `Defeat at ${f.coord} (${def.name}). ${lostTxt}`, at);
  }
}

export function goHome(s: FSave, f: Fleet, at: number) {
  const back = Math.round((Math.max(0, f.arrivesAt - f.launchedAt - (f.wait ?? 0)) / (f.burn ? BURN_TIME : 1)) * (onPath(s, "privateer") ? 0.5 : 1));
  f.phase = shipCount(f.ships) > 0 ? "back" : "home";
  f.backAt = at;
  f.returnsAt = at + back;
}

export const colonySlotsLeft = (s: FSave) => MAX_COLONIES - Object.keys(s.colonies).length - s.fleets.filter((f) => f.phase === "holding").length - (s.path?.turning && !s.colonies[s.path.turning.coord] ? 1 : 0);
/** What the next outpost costs. Planets you are still holding count too, so two claims at once are not cheaper. With every slot taken it is the price once one is free. */
export const nextClaimCost = (s: FSave) => claimCost(Math.min(MAX_COLONIES - 1, MAX_COLONIES - colonySlotsLeft(s)));
export const SLOTS_FULL = `You can have ${MAX_COLONIES} colonies and all ${MAX_COLONIES} slots are taken. Give one up on the Colonies screen to make room.`;
/** What a fleet that waits to claim is waiting for. A free slot comes first: without one, paying doesn't help. */
export const claimWaitsFor = (s: FSave): "slot" | "money" => (colonySlotsLeft(s) <= 0 ? "slot" : "money");
const strikeAt = (s: FSave, reinforce: number, a: Pick<Aftermath, "strike" | "strikes">) => (a.strikes ?? Math.min(0.9, STRIKE_BASE + (theirs(s, "prefabs") ? 0.25 : 0) + reinforce)) * a.strike;
const CALM = { strike: 1 };
export const strikeChance = (s: FSave, coord: string, at: number, a: Pick<Aftermath, "strike" | "strikes"> = CALM) => (worldAt(s, coord)?.owner === "remnant" ? strikeAt(s, reinforceChance(s, coord, at), a) : 0);
/** The same before you leave, from what you know: the alert you scanned (calm if you never did), and one more for the fight. */
export const strikeGuess = (s: FSave, coord: string, a: Pick<Aftermath, "strike" | "strikes"> = CALM) => strikeAt(s, reinforceAt(s, Math.min(MAX_ALERT, (s.intel[coord]?.activity?.alert ?? 0) + 1)), a);
/** The chance that they call for help while you are on your way, from what you know. */
export const helpGuess = (s: FSave, coord: string, help = 1) => Math.min(MAX_HELP, reinforceAt(s, s.intel[coord]?.activity?.alert ?? 0) * help);
const MAX_HELP = 0.95;
/** Drones in a counterattack on a planet with this garrison. */
export const strikeDrones = (garrison: number, roll: number, size = 1) => Math.round((2 + Math.ceil(garrison * (0.4 + 0.4 * roll))) * size);

/** The Remnant strikes back while you hold a planet. */
function counterattack(s: FSave, f: Fleet) {
  const { at, drones } = f.claim!.strike!;
  f.claim!.strike = undefined;
  const name = worldAt(s, f.coord)!.name;
  const res = battle({ drone: drones }, { ...f.ships }, f.seed + 13, raidMods(s), myMods(s));
  for (const k of SHIP_IDS) f.ships[k] = res.defender.end[k] ?? 0;
  const lost = shipCount(res.defender.lost as Ships);
  s.stats.shipsLost += lost;
  const held = f.ships.lander > 0;
  const body = held
    ? `${drones} drones tried to throw you off ${name}. You lost ${lost} ship${lost === 1 ? "" : "s"} and still hold the planet.`
    : `${drones} drones hit your fleet on ${name}. Without a lander the outpost can't be finished, so the claim is lost.`;
  report(s, { at, kind: "battle", coord: f.coord, title: held ? `Counterattack beaten at ${f.coord}` : `Claim lost at ${f.coord}`, body, won: held, lost: res.defender.lost, killed: res.attacker.lost, rounds: res.rounds, sides: sides(res, "defender") });
  log(s, "battle", body, at);
  if (!held) { f.claim = undefined; goHome(s, f, at); }
}

function settleColony(s: FSave, coord: string, role: RoleId, at: number, level = 1) {
  coolTo(s, at);
  react(s, "claim");
  honour(s, "win", coord, at);
  wonAt(s, coord, at);
  homeLost(s, coord, at);
  pushBack(s, coord, at);
  freeCaptains(s, coord, at);
  s.colonies[coord] = { coord, role, level, bulwark: 0, since: at, guard: noShips(), queue: [], occupier: null };
  s.stats.claimed = (s.stats.claimed ?? 0) + 1;
}
function celebrateSystem(s: FSave, system: number, at: number) {
  if (ownsSystem(s, system)) log(s, "colony", `All of ${nameOfSystem(s, system)} is yours. You earned its bonus and may give it a name.`, at);
}

/** Shade: the planet comes over, unless something alarmed it. */
function finishTurning(s: FSave) {
  const { coord, role, until: at } = s.path!.turning!;
  s.path!.turning = undefined;
  const def = worldAt(s, coord)!;
  const held = s.colonies[coord];
  if (held) {
    if (!held.occupier) return;
    coolTo(s, at);
    held.occupier = null;
    held.since = at;
    s.stats.liberated = (s.stats.liberated ?? 0) + 1;
    const body = `Your agents talked the occupiers off ${def.name}. The planet is yours again.`;
    report(s, { at, kind: "colony", coord, title: `${def.name} is free`, body, won: true });
    log(s, "colony", body, at);
    return;
  }
  const ok = !s.colonies[coord] && alertNow(s, coord, at) === 0;
  if (ok) {
    settleColony(s, coord, role, at);
    addHeat(s, at, 2);
    celebrateSystem(s, def.system, at);
  }
  const body = ok ? `${def.name} opened its gates without a shot. It starts as a ${roleDef(role).name.toLowerCase()}.` : `${def.name} was alarmed and shut your agents out. What you paid them is gone.`;
  report(s, { at, kind: "colony", coord, title: ok ? `${def.name} is yours` : `${def.name} stayed loyal`, body, won: ok });
  log(s, "colony", body, at);
}

function foundColony(s: FSave, f: Fleet) {
  const { role, until: at } = f.claim!;
  const def = worldAt(s, f.coord)!;
  const { level } = aftermath(s, f);
  settleColony(s, f.coord, role, at, level);
  if (!mine(s, "prefabs")) f.ships.lander--;
  f.claim = undefined;
  goHome(s, f, at);
  report(s, { at, kind: "colony", coord: f.coord, title: `${def.name} is yours`, body: `The outpost stands. ${def.name} is your colony now and starts as a ${roleDef(role).name.toLowerCase()}${level > 1 ? ` at level ${level}, because nothing of value was hit` : ""}. Your fleet is on its way home.`, won: true });
  log(s, "colony", `${def.name} (${f.coord}) is your colony now, a ${roleDef(role).name.toLowerCase()}.`, at);
  celebrateSystem(s, def.system, at);
  if (def.owner === "remnant") addHeat(s, at, 2);
}

/** Hours a fleet must hold a planet before the outpost stands. */
export const holdHours = (s: FSave, coord: string, hold = 1) => hold * (worldAt(s, coord)?.owner === "remnant" ? HOLD_REMNANT_H : HOLD_WILD_H) * (mine(s, "prefabs") ? 0.5 : 1);
const archiveData = (loot: Required<Cost>) => Math.round(loot.data * 1.5 + 40);

/** What can be done on a planet after a won landing (3.3). Unavailable options carry the reason. */
/** What is there to take after this fight: a storm breaks things, precision finds more, and some of it may have fled. */
export const spoils = (s: FSave, f: Fleet, at: number): Required<Cost> => { const l = lootNow(s, f.coord, at), k = aftermath(s, f).loot; return { metals: Math.round(l.metals * k), minerals: Math.round(l.minerals * k), data: Math.round(l.data * k) }; };
/** The outpost for this fleet: what a storm broke has to be built again. */
export function claimPrice(s: FSave, f: Fleet): Cost { const c = nextClaimCost(s), k = aftermath(s, f).outpost; return { metals: Math.round((c.metals ?? 0) * k), minerals: Math.round((c.minerals ?? 0) * k) }; }
/** Loot and wrecks that are yours, after your partner's part. Archives can be copied by both. */
const yourLoot = (s: FSave, f: Fleet, at: number): Required<Cost> => {
  const all = spoils(s, f, at), keep = 1 - (f.partner?.cut ?? 0);
  return { metals: Math.round(all.metals * keep), minerals: Math.round(all.minerals * keep), data: Math.round(all.data * keep) };
};
const yourWrecks = (s: FSave, f: Fleet) => Math.round(((f.killed?.drone ?? 0) + (f.killed?.turret ?? 0)) * (1 - (f.partner?.cut ?? 0)) * aftermath(s, f).loot);
/** Broken goods fill a hold too, and well sorted ones take less room: the approach counts even when your landers are the limit. */
const roomFor = (s: FSave, f: Fleet) => Math.round(fleetRoom(s, f) * aftermath(s, f).loot);

export function landingOptions(s: FSave, f: Fleet, at: number): { id: LandingOption; label: string; text: string; ok: boolean; why?: string; /** only the price is in the way, so the fleet can wait for it */ later?: boolean }[] {
  const def = worldAt(s, f.coord)!;
  const intel = s.intel[f.coord] ?? {};
  const remnant = def.owner === "remnant";
  const room = roomFor(s, f);
  const loot = yourLoot(s, f, at);
  const lootSum = loot.metals + loot.minerals + loot.data;
  const killed = yourWrecks(s, f);
  const archives = archiveData(spoils(s, f, at)), after = aftermath(s, f);
  const slots = colonySlotsLeft(s);
  const price = claimPrice(s, f);
  const ready = !!s.path && at >= s.path.readyAt;
  return [
    {
      id: "claim", label: "Claim this planet",
      text: `Make it your colony. Hold it for ${holdHours(s, f.coord, after.hold)} h while an outpost goes up.${mine(s, "prefabs") ? "" : " One lander stays behind."}${remnant ? ` ${Math.round(strikeChance(s, f.coord, at, after) * 100)}% chance of a counterattack. Heat +2 when it is yours.` : ""}`,
      ok: slots > 0 && f.ships.lander > 0 && canPay(s.stock, price),
      later: slots > 0 && f.ships.lander > 0 && !canPay(s.stock, price),
      why: slots <= 0 ? SLOTS_FULL : f.ships.lander === 0 ? "Needs a lander to build the outpost from, and there is none left in this fleet." : `Needs ${price.metals} Metals and ${price.minerals} Minerals.`,
    },
    { id: "plunder", label: "Plunder", text: `Load up to ${room.toLocaleString("en-US")} of the ${lootSum.toLocaleString("en-US")} resources here${mine(s, "double_orders") ? `, and copy ${archives} Data from the archives` : ""}.${remnant ? ` Heat +${plunderHeat(s)}.` : ""}`, ok: room > 0 && lootSum > 0, why: room === 0 ? "No ship that can carry anything survived." : "Nothing left to take. It grows back over two days." },
    ...(onPath(s, "privateer") ? [{ id: "ransack" as const, label: "Ransack", text: `Take all ${lootSum.toLocaleString("en-US")} resources, whatever your cargo room.${remnant ? ` Heat +${RANSACK_HEAT}.` : ""}`, ok: ready && lootSum > 0, why: ready ? "Nothing left to take." : `Your crews need ${Math.ceil((s.path!.readyAt - at) / H)} h before they can do this again.` }] : []),
    { id: "salvage", label: "Salvage the wrecks", text: `Strip what you shot down: about ${(killed * wreckValue(s)).toLocaleString("en-US")} Metals and half that in Minerals. Heat +1.`, ok: killed > 0 && !!intel.defence, why: killed === 0 ? "Nothing was shot down." : "Needs a defence scan of this planet, so you know where the wrecks are." },
    { id: "archives", label: "Copy their archives", text: `Download the planet's records: about ${archives} Data.${remnant ? " Heat +1." : ""}`, ok: !!intel.surface, why: "Needs a surface scan of this planet." },
    { id: "sabotage", label: "Sabotage their relay", text: "Take nothing, but cut their link to the Remnant: alert back to 0 and Heat −2.", ok: remnant && !!intel.activity, why: remnant ? "Needs an activity scan of this planet." : "There is no relay here." },
    { id: "leave", label: "Leave quietly", text: "Take nothing and fly home.", ok: true },
  ];
}

function land(s: FSave, f: Fleet, choice: LandingOption, at: number, /** told first in the report */ note = "") {
  const def = worldAt(s, f.coord)!;
  const remnant = def.owner === "remnant";
  const p = pstate(s, f.coord);
  const all = spoils(s, f, at), loot = yourLoot(s, f, at);
  let text = "";
  if (choice === "plunder" || choice === "ransack") {
    const ransack = choice === "ransack";
    const room = roomFor(s, f);
    const sum = loot.metals + loot.minerals + loot.data;
    const k = sum > 0 ? (ransack ? 1 : Math.min(1, room / sum)) : 0;
    f.cargo = { metals: Math.floor(loot.metals * k), minerals: Math.floor(loot.minerals * k), data: Math.floor(loot.data * k) };
    const carried = f.cargo.metals + f.cargo.minerals + f.cargo.data;
    if (mine(s, "double_orders")) f.cargo.data += archiveData(all);
    // Whatever share of the spoils you carry off, that share of the planet is empty, broken goods included.
    const full = (def.loot.metals + def.loot.minerals + def.loot.data) * lootShare(s, def.owner) * aftermath(s, f).loot || 1;
    const takenNow = p.taken * Math.max(0, 1 - (at - p.takenAt) / regrowMs(s));
    p.taken = Math.min(1, takenNow + (carried + sumOf(all) - sum) / full);
    p.takenAt = at;
    if (remnant) addHeat(s, at, ransack ? RANSACK_HEAT : plunderHeat(s));
    if (ransack) s.path!.readyAt = at + pathDef("privateer").cooldownH * H;
    text = `${ransack ? "Ransacked" : "Plundered"} ${f.cargo.metals} Metals, ${f.cargo.minerals} Minerals and ${f.cargo.data} Data.${f.partner ? ` ${partnerName(f.partner)} took ${sumOf(all) - sum} for their part.` : ""}`;
  } else if (choice === "salvage") {
    const killed = yourWrecks(s, f);
    f.cargo = { metals: killed * wreckValue(s), minerals: Math.round((killed * wreckValue(s)) / 2), data: 0 };
    if (remnant) addHeat(s, at, 1);
    text = `Salvaged ${f.cargo.metals} Metals and ${f.cargo.minerals} Minerals from the wrecks.`;
  } else if (choice === "archives") {
    f.cargo = { metals: 0, minerals: 0, data: archiveData(all) };
    if (remnant) addHeat(s, at, 1);
    text = `Copied ${f.cargo.data} Data from their archives.`;
  } else if (choice === "sabotage") {
    setAlert(s, f.coord, at, 0);
    addHeat(s, at, -2);
    text = "Their relay is cut. This planet is calm again and the Remnant is a little less angry.";
  } else {
    text = "Your fleet left without touching anything.";
  }
  f.landing = choice;
  f.waitClaim = undefined;
  s.stats.landings = { ...s.stats.landings, [choice]: (s.stats.landings?.[choice] ?? 0) + 1 };
  if (remnant && (choice === "plunder" || choice === "ransack" || choice === "archives" || choice === "sabotage" || choice === "leave")) { coolTo(s, at); react(s, choice); }
  goHome(s, f, at);
  report(s, { at, kind: "landing", coord: f.coord, title: `${def.name}: ${choice === "leave" ? "left quietly" : choice}`, body: note + text, won: true, loot: f.cargo });
}

function dock(s: FSave, f: Fleet) {
  for (const k of SHIP_IDS) s.ships[k] += f.ships[k];
  s.stock = add(s.stock, f.cargo);
  const got = f.cargo.metals + f.cargo.minerals + f.cargo.data;
  didDeed(s, f.captain, "flight", f.returnsAt ?? f.arrivesAt);
  if (got > 0) didDeed(s, f.captain, "haul", f.returnsAt ?? f.arrivesAt);
  if (f.landing === "plunder" || f.landing === "ransack" || f.landing === "salvage" || f.landing === "archives") s.stats.plundered += got;
  f.phase = "home";
  if (got > 0) log(s, "event", `Fleet back from ${f.coord} with ${f.cargo.metals} Metals, ${f.cargo.minerals} Minerals and ${f.cargo.data} Data.`, f.returnsAt ?? f.arrivesAt);
}

// ---------- objectives ----------

export interface FObjective { id: string; text: string; reward: Cost; done: (s: FSave) => boolean }
export const F_OBJECTIVES: FObjective[] = [
  { id: "f-scan", text: "Scan a planet", reward: { data: 60 }, done: (s) => s.stats.scans >= 1 },
  { id: "f-mine", text: "Raise the Metal Extractor to level 3", reward: { metals: 250, minerals: 100 }, done: (s) => (s.levels.metal_extractor ?? 0) >= 3 },
  { id: "f-claim", text: "Claim your first planet: send a lander to an unclaimed world in your home system", reward: { metals: 500, minerals: 400 }, done: (s) => (s.stats.claimed ?? 0) >= 1 },
  { id: "f-dscan", text: "Run a defence scan", reward: { data: 80 }, done: (s) => s.stats.defenceScans >= 1 },
  { id: "f-break", text: "Make your first breakthrough", reward: { metals: 400, data: 60 }, done: (s) => s.lab.mine.length >= 1 },
  { id: "f-yard", text: "Raise the Shipyard to level 2", reward: { metals: 300, minerals: 200 }, done: (s) => (s.levels.shipyard ?? 0) >= 2 },
  { id: "f-lab", text: "Raise the Research Lab to level 2", reward: { minerals: 300, data: 80 }, done: (s) => (s.levels.research_lab ?? 0) >= 2 },
  { id: "f-ships", text: "Build 5 ships", reward: { metals: 300, minerals: 200 }, done: (s) => s.stats.shipsBuilt >= 5 },
  { id: "f-win", text: "Win a landing on a Remnant planet", reward: { metals: 500 }, done: (s) => s.stats.wins >= 1 },
  { id: "f-plunder", text: "Bring home 3,000 resources", reward: { minerals: 600 }, done: (s) => s.stats.plundered >= 3000 },
  { id: "f-path", text: "Choose your commander path", reward: { metals: 300, minerals: 300 }, done: (s) => !!s.path },
  { id: "f-realm", text: "Hold 3 colonies at once", reward: { metals: 800, minerals: 500 }, done: (s) => activeColonies(s).length >= 3 },
  { id: "f-friend", text: "Win the trust of a faction (30 or more)", reward: { data: 200 }, done: (s) => !!s.factions && Object.values(s.factions.of).some((f) => f.trust >= 30) },
  { id: "f-promise", text: "Keep a promise to a faction", reward: { metals: 400 }, done: (s) => !!s.factions && Object.values(s.factions.of).some((f) => (f.kept ?? 0) > 0) },
  { id: "f-ally", text: "Seal an alliance with a faction", reward: { data: 250 }, done: (s) => !!s.factions?.ally },
  { id: "f-joint", text: "Win a battle together with a faction", reward: { metals: 600, minerals: 400 }, done: (s) => (s.stats.joint ?? 0) >= 1 },
  { id: "f-system", text: "Own every planet in one system", reward: { data: 300 }, done: (s) => Object.keys(s.colonies).some((c) => ownsSystem(s, systemOf(c))) },
  { id: "f-spec", text: "Specialise a level 5 building", reward: { metals: 800, data: 150 }, done: (s) => Object.keys(s.specs).length >= 1 },
  { id: "f-guns", text: "Raise the Gun Platform to level 3", reward: { metals: 600 }, done: (s) => (s.levels.gun_platform ?? 0) >= 3 },
  { id: "f-raid", text: "Survive a Remnant raid", reward: { data: 200 }, done: (s) => s.stats.raidsSurvived >= 1 },
  { id: "f-repel", text: "Destroy every ship in a raid", reward: { metals: 1000, minerals: 600 }, done: (s) => s.stats.raidsRepelled >= 1 },
  { id: "f-deep", text: "Win a landing in system 5 or further", reward: { data: 400 }, done: (s) => s.stats.farthestWin >= 5 },
  { id: "f-bastion", text: "Win a landing in The Bastion (system 9)", reward: { metals: 3000, minerals: 2000, data: 600 }, done: (s) => s.stats.farthestWin >= 9 },
  { id: "f-project", text: "Finish a grand project", reward: { minerals: 3000 }, done: (s) => !!s.war?.projects.some((p) => p.done >= 3) },
  { id: "f-ring", text: "Break the first ring of The Bastion, in the last act", reward: { metals: 5000, minerals: 5000 }, done: (s) => (s.war?.siege.ring ?? 0) >= 1 },
];

function checkObjectives(s: FSave, at: number) {
  for (const o of F_OBJECTIVES) {
    if (s.objectivesDone.includes(o.id) || !o.done(s)) continue;
    s.objectivesDone.push(o.id);
    s.stock = add(s.stock, o.reward);
    log(s, "objective", `Side goal complete: ${o.text}.`, at);
  }
  tellStory(s, at);
}

/** Close the chapters of the main mission that are done, pay for them and say what you learned. */
function tellStory(s: FSave, at: number) {
  for (const m of closeMissions(s, at)) {
    s.stock = add(s.stock, m.reward);
    log(s, "objective", `Mission complete: ${m.title}. ${m.after}`, at);
  }
}

// ---------- the clock ----------

/** With Resistance, an occupied colony frees itself after this long. */
const RESIST_H = 24;

type Ev = { at: number; run: () => void };

function nextEvent(s: FSave): Ev | null {
  const evs: Ev[] = [];
  for (const q of s.queues) if (q.kind === "ship") evs.push({ at: q.finishesAt, run: () => {
    s.queues = s.queues.filter((x) => x.id !== q.id);
    s.ships[q.target as ShipId] += q.count ?? 1;
    s.stats.shipsBuilt += q.count ?? 1;
    log(s, "system", `${q.count ?? 1} ${UNITS[q.target as ShipId].name}${(q.count ?? 1) === 1 ? "" : "s"} left the Shipyard.`, q.finishesAt);
  } });
  for (const c of Object.values(s.colonies)) {
    const j = c.queue[0];
    if (j) evs.push({ at: j.finishesAt, run: () => {
      c.queue.shift();
      if (j.work === "role") c.level = j.targetLevel; else c.bulwark = j.targetLevel;
      log(s, "colony", `${worldAt(s, c.coord)!.name}: ${j.work === "role" ? roleDef(c.role).name : "Bulwark"} reached level ${j.targetLevel}.`, j.finishesAt);
    } });
  }
  if (s.lab.study) { const at = s.lab.study.finishesAt; evs.push({ at, run: () => {
    s.lab.study = null;
    s.lab.offer = s.lab.next ?? makeOffer(s);
    s.lab.next = undefined;
    s.lab.seen = s.lab.offer.map((id) => breakDef(id).area);
    log(s, "system", `Your lab has ${s.lab.offer.length === 2 ? "two" : "three"} breakthroughs in reach. Pick one before the Remnant hears of it.`, at);
  } }); }
  if (s.season.act < ACTS.length) {
    const act = ACTS[s.season.act], at = actStart(s, act.id);
    evs.push({ at, run: () => { coolTo(s, at); s.season.act = act.id; log(s, "season", `Act ${act.id}: ${act.name}. ${act.they}`, at); } });
  }
  if (mine(s, "resistance")) for (const c of Object.values(s.colonies)) if (c.occupier) {
    const at = (c.fellAt ?? s.stockAt) + RESIST_H * H;
    evs.push({ at, run: () => {
      coolTo(s, at);
      c.occupier = null;
      c.since = at;
      s.stats.liberated = (s.stats.liberated ?? 0) + 1;
      log(s, "colony", `The people of ${worldAt(s, c.coord)!.name} drove the Remnant out. The planet is yours again.`, at);
    } });
  }
  if (s.factions) { const at = s.factions.nextTick; evs.push({ at, run: () => { coolTo(s, at); for (const text of factionTick(s)) log(s, "faction", text, at); lifeTick(s, at); shareScan(s, at); for (const text of askTick(s, at)) log(s, "faction", text, at); } }); }
  for (const [id, a] of Object.entries(s.factions?.asks ?? {})) {
    const at = a.due ?? a.until;
    evs.push({ at, run: () => { coolTo(s, at); const text = endAsk(s, id as FactionId); if (text) log(s, "faction", text, at); } });
  }
  const w = s.world!;
  const war = s.war!;
  for (const p of war.projects) if (p.until) { const at = p.until; evs.push({ at, run: () => finishPhase(s, p, at) }); }
  if (!s.ending) {
    const end = seasonEnd(s), last = Math.max(end - LAST_RAID_H * H, s.incoming && !s.incoming.rival ? s.incoming.arrivesAt : 0);
    if (war.talks) { const at = war.talks.until; evs.push({ at, run: () => endSeason(s, "peace", at) }); }
    else if (!war.last && last < end) evs.push({ at: last, run: () => { coolTo(s, last); lastRaid(s, last); } });
    evs.push({ at: end, run: () => endSeason(s, "held", end) });
  }
  if (s.ending) { /* nothing new begins after the end */ }
  else {
    if (!w.plans.length) { const at = w.nextPlanAt; evs.push({ at, run: () => { coolTo(s, at); makePlans(s, at); } }); }
    for (const p of w.plans) { const at = p.until; evs.push({ at, run: () => { coolTo(s, at); carryOutPlan(s, p, at); } }); }
    const step = w.front.next?.at ?? w.front.lookAt;
    evs.push({ at: step, run: () => { coolTo(s, step); frontStep(s, step); } });
  }
  if (w.blockade) { const at = w.blockade.until, name = nameOfSystem(s, w.blockade.system); evs.push({ at, run: () => { w.blockade = null; log(s, "season", `The Remnant left the lanes to ${name}. Your convoys fly again.`, at); } }); }
  if (s.ending) { /* the same */ }
  else if (w.event) { const at = w.event.until; evs.push({ at, run: () => letItPass(s, at) }); }
  else { const at = w.nextEventAt; evs.push({ at, run: () => { coolTo(s, at); raiseEvent(s, at); } }); }
  const story = s.story!;
  if (story.scoutAt && !s.ending && !w.event) { const at = Math.max(story.scoutAt, s.stockAt); evs.push({ at, run: () => raiseScout(s, at) }); }
  // They come looking for the scout you shot down, once no other raid is in the way.
  if (story.huntAt && !s.ending && !s.incoming) { const at = Math.max(story.huntAt, s.stockAt); evs.push({ at, run: () => {
    story.huntAt = undefined;
    coolTo(s, at);
    log(s, "season", "The Remnant misses its scout. A search party is on its way to where it was last heard.", at);
    sendRaid(s, at, { heat: 2, home: true });
  } }); }
  if (!s.ending) { const at = nextShiftAt(s); evs.push({ at, run: () => stir(s, at) }); }
  for (const x of w.shifts ?? []) { const at = x.on ? x.until : x.from; evs.push({ at, run: () => turnShift(s, x, at) }); }
  evs.push(...flightEvents(s), ...secretEvents(s));
  if (!s.ending) evs.push(leviathanEvent(s), ...rivalEvents(s));
  if (!s.ending) { const at = nextTalkAt(s); evs.push({ at, run: () => chatter(s, at) }); }
  if (!s.ending) for (const e of lordEvents(s)) evs.push({ at: e.at, run: () => lordMove(s, e.id, e.at) });
  if (w.quarrel) { const at = w.quarrel.until; evs.push({ at, run: () => { coolTo(s, at); endQuarrel(s, at); } }); }
  if (s.path?.turning) evs.push({ at: s.path.turning.until, run: () => finishTurning(s) });
  for (const j of s.scans) evs.push({ at: j.finishesAt, run: () => finishScan(s, j) });
  for (const f of s.fleets) {
    if (f.phase === "out") {
      if (f.reinforce && !f.reinforce.seen) evs.push({ at: f.reinforce.noticeAt, run: () => {
        f.reinforce!.seen = true;
        log(s, "battle", `${f.reinforce!.drones} Remnant drones are on their way to reinforce ${f.coord}. They will be there before your fleet lands.`, f.reinforce!.noticeAt);
        const strong = power({ drone: f.reinforce!.drones }) > CAREFUL_SHARE * power(allShips(f));
        if (s.orders.reinforce === "retreat" || (s.orders.reinforce === "careful" && strong)) turnBack(s, f, f.reinforce!.noticeAt, "Standing order: ");
      } });
      else evs.push({ at: f.arrivesAt, run: () => arrive(s, f) });
    }
    if (f.phase === "landed" && f.waitClaim) {
      // No deadline: it stays until you can pay, or until you give it another order.
      const from = f.landedAt ?? f.arrivesAt, step = CLAIM_LOOK_MIN * 60_000, at = from + (Math.floor(Math.max(0, s.stockAt - from) / step) + 1) * step;
      evs.push({ at, run: () => { if (canClaim(s, f, at, f.waitClaim!)) carryOut(s, f, "claim", at, f.waitClaim); } });
    } else if (f.phase === "landed") evs.push({ at: (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H, run: () => {
      const t = (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H;
      land(s, f, cargoRoom(s, f.ships) > 0 && sumOf(lootNow(s, f.coord, t)) > 0 ? "plunder" : "leave", t, `No orders came for ${LANDING_WAIT_H} h, so your commander decided. `);
    } });
    if (f.phase === "exploring") { const at = findUntil(f); evs.push({ at, run: () => settleFind(s, f, findOptions(s, f, at).at(-1)!, at) }); }
    if (f.phase === "holding" && f.claim) {
      const strike = f.claim.strike;
      evs.push(strike ? { at: strike.at, run: () => counterattack(s, f) } : { at: f.claim.until, run: () => foundColony(s, f) });
    }
    if (f.phase === "back") evs.push({ at: f.returnsAt!, run: () => dock(s, f) });
  }
  for (const c of s.captains ?? []) if (c.held) { const at = c.held.until; evs.push({ at, run: () => { c.held = undefined; log(s, "event", `The Remnant let ${c.name} go, with a receipt.`, at); } }); }
  if (s.incoming) { const r = s.incoming; evs.push({ at: r.arrivesAt, run: () => resolveRaid(s, r) }); }
  if (!evs.length) return null;
  return evs.reduce((a, b) => (b.at < a.at ? b : a));
}
const sumOf = (c: Cost) => (c.metals ?? 0) + (c.minerals ?? 0) + (c.data ?? 0);

/** When the next thing happens (for the UI clock). */
export function nextEventAt(s: FSave): number {
  const e = nextEvent(s);
  const q = s.queues.filter((x) => x.kind === "building").map((x) => x.finishesAt);
  return Math.min(e?.at ?? Infinity, ...q);
}

function settleTo(s: FSave, at: number) {
  if (at < s.stockAt) return;
  const jobs: Job[] = s.queues.filter((q) => q.kind === "building").map((q) => ({ id: q.id, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const { state, completed } = settle({ stock: s.stock, at: s.stockAt, levels: s.levels as never }, jobs, at, economyExtra(s));
  s.stock = state.stock; s.stockAt = state.at; s.levels = state.levels;
  for (const c of completed) {
    const name = ALL_FBUILDINGS.find((x) => x.id === c.target)?.name;
    log(s, "system", `${name} reached level ${c.targetLevel}.${isSpecBuilding(c.target) && c.targetLevel === SPEC_AT ? " Choose what it becomes on the Base screen." : ""}`, c.finishesAt);
  }
  const done = new Set(completed.map((c) => c.id));
  s.queues = s.queues.filter((q) => !done.has(q.id));
}

export function advance(save: FSave, now: number): FSave {
  const s = clone(save);
  for (let guard = 0; guard < 5000; guard++) {
    const ev = nextEvent(s);
    if (!ev || ev.at > now) break;
    settleTo(s, ev.at);
    ev.run();
    tellStory(s, ev.at);
    musterCaptains(s, ev.at);
    hearLeaders(s, ev.at);
    checkObjectives(s, ev.at);
    s.fleets = s.fleets.filter((f) => f.phase !== "home");
  }
  settleTo(s, now);
  checkObjectives(s, now);
  if (!s.factions && (s.stats.wins >= 1 || (s.stats.claimed ?? 0) >= 1)) {
    s.factions = meetFactions(s, now);
    log(s, "faction", "Three voices answer on the open channel: the Tessari Combine, the Korr Clans and the Drift. You are not alone in Sector 7.", now);
  }
  hearLeaders(s, now);
  return s;
}

// ---------- player actions (each advances first, returns a new save or throws GameError) ----------

const queued = (s: FSave, kind: FQueue["kind"]) => s.queues.filter((q) => q.kind === kind);
/** Orders in a queue run one after the other; this is when the next one can start. */
const freeAt = (jobs: { finishesAt: number }[], now: number) => Math.max(now, ...jobs.map((j) => j.finishesAt));
const needs = (s: FSave, list: Need[]) => { const why = missing(s, list); if (why) throw new GameError(why); };
const full = (s: FSave) => `The queue is full. ${queueLength(s)} orders at a time.`;

/** What a level costs you, with a Foundry's discount. */
export function buildCost(s: FSave, def: (typeof ALL_FBUILDINGS)[number], target: number): Cost {
  const c = baseCost(def, target);
  return spec(s, "foundry") ? { ...c, metals: Math.round((c.metals ?? 0) * 0.8) } : c;
}
/** When a new building order can start: once a crew is free, and after earlier levels of the same building. */
function buildStart(s: FSave, id: string, now: number) {
  const jobs = queued(s, "building"), ends = jobs.map((q) => q.finishesAt).sort((a, b) => b - a);
  return Math.max(now, ends[buildLanes(s) - 1] ?? now, ...jobs.filter((q) => q.target === id).map((q) => q.finishesAt));
}

export function upgrade(save: FSave, id: string, now: number): FSave {
  const s = advance(save, now);
  const def = ALL_FBUILDINGS.find((b) => b.id === id);
  if (!def) throw new GameError("Unknown building.");
  const queue = queued(s, "building");
  const target = (s.levels[id] ?? 0) + queue.filter((q) => q.target === id).length + 1;
  if (target > maxLevel(def as never)) throw new GameError("Already at maximum level.");
  if (queue.length >= queueLength(s)) throw new GameError(full(s));
  needs(s, buildingNeeds(s, id, target));
  const cost = buildCost(s, def, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  const start = buildStart(s, id, now);
  s.queues.push({ id: uid(s, "q"), kind: "building", target: id, targetLevel: target, startedAt: start, finishesAt: start + baseSeconds(def, target) * 1000 });
  return s;
}

/** Take back the last building order. You get everything back. */
export function cancelBuilding(save: FSave, now: number): FSave {
  const s = advance(save, now);
  const last = queued(s, "building").at(-1);
  if (!last) throw new GameError("Nothing is queued.");
  s.stock = add(s.stock, buildCost(s, ALL_FBUILDINGS.find((b) => b.id === last.target)!, last.targetLevel));
  s.queues = s.queues.filter((q) => q.id !== last.id);
  return s;
}

/** Decide what a level 5 building becomes. There is no way back this season. */
export function specialise(save: FSave, building: string, id: SpecId, now: number): FSave {
  const s = advance(save, now);
  if (!isSpecBuilding(building)) throw new GameError("This building can't specialise.");
  const d = SPECS[building].find((x) => x.id === id);
  if (!d) throw new GameError("Unknown choice.");
  if (s.specs[building]) throw new GameError("This building already made its choice.");
  if ((s.levels[building] ?? 0) < SPEC_AT) throw new GameError(`Needs level ${SPEC_AT}.`);
  coolTo(s, now);
  s.specs[building] = id;
  log(s, "system", `${ALL_FBUILDINGS.find((b) => b.id === building)!.name} became a ${d.name}. ${d.good}`, now);
  checkObjectives(s, now);
  return s;
}

/** What the next study costs and how long it takes you. */
export function nextStudy(s: FSave): { cost: Cost; seconds: number } {
  const n = s.lab.mine.length, c = studyCost(n), f = spec(s, "black_lab") ? 1.5 : 1;
  return {
    cost: { metals: Math.round((c.metals ?? 0) * f), minerals: Math.round((c.minerals ?? 0) * f), data: Math.round((c.data ?? 0) * f) },
    seconds: Math.round(studySeconds(n) * (1 - LAB_SPEED * Math.max(0, (s.levels.research_lab ?? 1) - 1)) * (spec(s, "open_institute") ? 0.6 : 1)),
  };
}
/** Ixen: what the running or the next study will bring. */
export const foresight = (s: FSave): BreakId[] | null => (!ofRace(s, "ixen") || s.lab.offer || s.lab.mine.length >= MAX_BREAKTHROUGHS ? null : s.lab.next ?? makeOffer(s));
export const skipCost = (s: FSave): Cost => ({ data: Math.round((studyCost(s.lab.mine.length).data ?? 0) / 2) });
/** Ixen: leave these ideas alone and listen for others, before the study starts. */
export function lookFurther(save: FSave, now: number): FSave {
  const s = advance(save, now);
  if (!ofRace(s, "ixen")) throw new GameError("Only the Ixen can hear what a study will bring.");
  if (s.lab.study || s.lab.offer) throw new GameError("Your lab is already on it.");
  if (!canPay(s.stock, skipCost(s))) throw new GameError("Not enough Data.");
  s.stock = pay(s.stock, skipCost(s));
  s.lab.skips++;
  return s;
}

/** Start the study that leads to your next choice of three (2.1). */
export function startStudy(save: FSave, now: number): FSave {
  const s = advance(save, now);
  if (s.lab.offer) throw new GameError("Choose a breakthrough first.");
  if (s.lab.study) throw new GameError("The lab is busy.");
  if (s.lab.mine.length >= MAX_BREAKTHROUGHS) throw new GameError("Your lab has done all it can.");
  needs(s, studyNeeds(s.lab.mine.length));
  const { cost, seconds } = nextStudy(s);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.lab.study = { startedAt: now, finishesAt: now + seconds * 1000 };
  s.lab.next = makeOffer(s);
  return s;
}

/** Keep one of the three. The Remnant takes the one it wants most of the other two. */
export function chooseBreakthrough(save: FSave, id: BreakId, now: number): FSave {
  const s = advance(save, now);
  const offer = s.lab.offer;
  if (!offer?.includes(id)) throw new GameError("That breakthrough isn't on offer.");
  // A Black Lab lets something slip only every second time.
  const taken = spec(s, "black_lab") && s.lab.mine.length % 2 === 1 ? null : remnantTakes(offer, id);
  // Fix what cools, rebuilds and grows back at the old pace before a new one applies.
  coolTo(s, now);
  for (const [coord, p] of Object.entries(s.planets)) {
    const alert = alertNow(s, coord, now), left = Math.max(0, 1 - (now - p.lostAt) / rebuildMs(s)), gone = Math.max(0, 1 - (now - p.takenAt) / regrowMs(s));
    Object.assign(p, { alert, alertAt: now, lostDrones: Math.round(p.lostDrones * left), lostTurrets: Math.round(p.lostTurrets * left), lostAt: now, taken: p.taken * gone, takenAt: now });
  }
  s.lab.offer = null;
  s.lab.mine.push(id);
  if (taken) s.lab.theirs.push(taken);
  if (id === "resistance") for (const c of Object.values(s.colonies)) if (c.occupier) c.fellAt = now;
  log(s, "system", `Breakthrough: ${breakDef(id).name}. ${taken ? `The Remnant got hold of ${breakDef(taken).name}.` : "Nothing leaked out."}`, now);
  checkObjectives(s, now);
  return s;
}

export const EXCHANGE_RATE = 3;
/** Matter Exchange: hand in three of one resource for one of another. */
export function exchange(save: FSave, from: Stock, to: Stock, amount: number, now: number): FSave {
  const s = advance(save, now);
  if (!mine(s, "matter_exchange")) throw new GameError("You need the Matter Exchange for this.");
  const get = Math.floor(amount / EXCHANGE_RATE);
  if (from === to || get < 1) throw new GameError("Pick two resources and at least 3 to swap.");
  if (s.stock[from] < get * EXCHANGE_RATE) throw new GameError("Not enough resources.");
  s.stock = add(s.stock, { [from]: -get * EXCHANGE_RATE, [to]: get });
  return s;
}

/** Ship types your yard can build: the common three and the one of your path. */
export const yardShips = (s: FSave): ShipId[] => [...COMMON_SHIPS, ...(s.path ? [pathDef(s.path.id).ship] : [])];

export function buildShips(save: FSave, id: ShipId, count: number, now: number): FSave {
  const s = advance(save, now);
  const n = Math.floor(count);
  if (!SHIP_IDS.includes(id)) throw new GameError("Unknown ship.");
  if (!yardShips(s).includes(id)) throw new GameError("That ship belongs to another commander path.");
  if (n < 1 || n > MAX_SHIP_BATCH) throw new GameError(`Build 1 to ${MAX_SHIP_BATCH} at a time.`);
  needs(s, shipNeeds(id));
  const queue = queued(s, "ship");
  if (queue.length >= queueLength(s)) throw new GameError(full(s));
  const cost = shipsCost(s, id, n);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "ship", target: id, targetLevel: 0, count: n * perOrder(s, id), startedAt: freeAt(queue, now), finishesAt: freeAt(queue, now) + shipsSeconds(s, id, n) * 1000 });
  return s;
}

const inSight = (s: FSave, coord: string) => { if (sightAt(s, coord) === "dark") throw new GameError("Only fog there. Land in a system next to it, or scan all of its planets, to find the way."); };
const notTheirs = (s: FSave, coord: string, ships = false) => {
  const f = factionAt(s, coord);
  if (f) throw new GameError(`This planet belongs to ${theName(f)}.`);
  const r = rivalAt(s, coord);
  if (r && ships && hasPact(s, r, s.stockAt)) throw new GameError(`You have a pact with ${rivalDef(r).name}. End it first, on the Factions screen.`);
};
export const theName = (id: FactionId) => { const n = factionDef(id).name; return n.startsWith("The ") ? n : `the ${n}`; };

export function scan(save: FSave, kind: ScanKind, coord: string, now: number, seed = Math.floor(Math.random() * 2 ** 31)): FSave {
  const s = advance(save, now);
  const def = worldAt(s, coord);
  if (!def || def.owner === "home" || s.colonies[coord]) throw new GameError("Pick another planet.");
  notTheirs(s, coord);
  inSight(s, coord);
  const slots = s.levels.scanner_array ?? 0;
  if (slots < 1) throw new GameError("Build a Scanner Array first.");
  if (s.scans.length >= slots) throw new GameError(`Your Scanner Array runs ${slots} scan${slots === 1 ? "" : "s"} at a time. Upgrade it for more.`);
  if (s.scans.some((j) => j.coord === coord && j.kind === kind)) throw new GameError("That scan is already running.");
  const cost = scanCost(s, kind, coord);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough Data.");
  s.stock = pay(s.stock, cost);
  s.scans.push({ id: uid(s, "s"), kind, coord, startedAt: now, finishesAt: now + scanMinutes(s, kind, coord) * 60_000, seed });
  return s;
}

const gritHere = (s: FSave, coord: string, at: number) => { const c = s.colonies[coord], g = garrisonNow(s, coord, at); return gritOf(c ? c.occupier ?? {} : { drone: g.drones, turret: g.turrets }); };

export function launch(save: FSave, coord: string, ships: Partial<Ships>, now: number, seed = Math.floor(Math.random() * 2 ** 31), order?: LandingOrder, partner?: FactionId, burn = false, lead: Lead = {}): FSave {
  const s = advance(save, now);
  const def = worldAt(s, coord);
  if (order?.choice === "claim" && !isRole(order.role)) throw new GameError("Pick a role for the planet.");
  if (!def || def.owner === "home") throw new GameError("Pick another planet.");
  notTheirs(s, coord, true);
  inSight(s, coord);
  needs(s, flightNeeds(s, coord));
  const send = { ...noShips(), ...Object.fromEntries(SHIP_IDS.map((k) => [k, Math.max(0, Math.floor(ships[k] ?? 0))])) } as Ships;
  if (shipCount(send) === 0) throw new GameError("Pick at least one ship.");
  checkCaptain(s, lead.captain, now);
  for (const k of SHIP_IDS) if (send[k] > s.ships[k]) throw new GameError(`Only ${s.ships[k]} ${k}${s.ships[k] === 1 ? "" : "s"} at home.`);
  if (s.fleets.some((f) => !f.hunt && !f.find && f.coord === coord && (f.phase === "out" || f.phase === "landed" || f.phase === "holding"))) throw new GameError("A fleet is already on its way there.");
  if (partner) {
    if (s.colonies[coord]) throw new GameError("This one is yours to solve. Partners only join attacks.");
    const why = jointBlocked(s, partner, now);
    if (why) throw new GameError(`${factionDef(partner).name}: ${why}.`);
    if (shipCount(partnerShips(s, partner, send)) === 0) throw new GameError("Send a larger fleet, or they won't bother to join.");
  }
  const fuel = flightFuel(s, coord, send, burn);
  if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for fuel.");
  s.stock = pay(s.stock, fuel);
  for (const k of SHIP_IDS) s.ships[k] -= send[k];
  const minutes = flightMinutes(s, coord, send, burn, lead.captain);
  const f: Fleet = { id: uid(s, "f"), coord, ships: send, seed, launchedAt: now, arrivesAt: now + minutes * 60_000, phase: "out", cargo: noCargo(), order: s.colonies[coord] ? undefined : order, ...(burn ? { burn } : {}), ...(lead.approach ? { approach: lead.approach, form: formationAt(s, coord, now), grit: gritHere(s, coord, now) } : {}), ...(lead.retreat ? { retreat: true } : {}), ...(lead.captain ? { captain: lead.captain } : {}) };
  const plan = approachFor(s, f, coord);
  if (plan.wait) { f.wait = plan.wait * H; f.arrivesAt += f.wait; }
  const shut = closedUntil(s, coord, f.arrivesAt);
  if (shut) throw new GameError(`${itShuts(s, coord, f.arrivesAt) ? `The Leviathan lies over ${def.name}` : `The crust of ${def.name} is open`} when you would arrive. Nobody can land until ${Math.ceil((shut - now) / H)} h from now.`);
  if (partner) {
    f.partner = { id: partner, ships: partnerShips(s, partner, send) };
    s.factions!.of[partner].jointAt = now + JOINT_EVERY_H * H;
  }
  if (!s.colonies[coord] && (!unseen(send) || partner || f.wait) && rand(seed ^ 0x1b873593) < Math.min(MAX_HELP, reinforceChance(s, coord, now) * plan.help) * jointHush(f.partner)) {
    const g = garrisonNow(s, coord, now);
    f.reinforce = { noticeAt: now + Math.round(minutes * 0.5) * 60_000, drones: 1 + Math.ceil(Math.max(2, g.drones) * (0.4 + 0.4 * rand(seed + 77))) + (theirs(s, "long_tanks") ? 3 : 0), seen: false };
  }
  s.fleets.push(f);
  return s;
}

const fleetOf = (s: FSave, id: string) => {
  const f = s.fleets.find((x) => x.id === id);
  if (!f) throw new GameError("That fleet is gone.");
  return f;
};

/** Turn a fleet around before it arrives (also the answer "retreat" to reinforcements). */
export function recall(save: FSave, id: string, now: number): FSave {
  const s = advance(save, now);
  const f = fleetOf(s, id);
  if (f.phase === "holding") {
    f.claim = undefined;
    goHome(s, f, now);
    log(s, "system", `You gave up the claim on ${f.coord}. The outpost materials are lost.`, now);
    return s;
  }
  if (f.phase !== "out") throw new GameError("Only fleets on their way out can turn back.");
  turnBack(s, f, now);
  return s;
}

function turnBack(s: FSave, f: Fleet, at: number, by = "") {
  if (f.reinforce) f.reinforce.answer = "retreat";
  f.phase = "back";
  f.backAt = at;
  f.returnsAt = at + Math.max(0, Math.min(at, f.arrivesAt - (f.wait ?? 0)) - f.launchedAt);
  if (f.partner) { coolTo(s, at); shiftTrust(s, f.partner.id, -JOINT_LEFT); }
  log(s, "system", f.hunt ? "Your ambush was called off." : f.find ? "The fleet that went to look at a signal turned back." : `${by}${by ? "fleet" : "Fleet"} to ${f.coord} turned back.`, at);
}

export function setOrders(save: FSave, orders: Partial<Orders>, now: number): FSave {
  const s = advance(save, now);
  s.orders = { ...s.orders, ...orders };
  return s;
}

/** Answer reinforcements (3.2): press on, or send more ships from home that catch up and arrive together. */
export function answerReinforcements(save: FSave, id: string, answer: "press" | "retreat" | "boost", now: number, extra: Partial<Ships> = {}): FSave {
  if (answer === "retreat") return recall(save, id, now);
  const s = advance(save, now);
  const f = fleetOf(s, id);
  if (f.phase !== "out" || !f.reinforce?.seen) throw new GameError("Nothing to answer.");
  if (answer === "boost") {
    const send = Object.fromEntries(SHIP_IDS.map((k) => [k, Math.max(0, Math.floor(extra[k] ?? 0))])) as Ships;
    if (shipCount(send) === 0) throw new GameError("Pick at least one ship to send.");
    for (const k of SHIP_IDS) if (send[k] > s.ships[k]) throw new GameError(`Only ${s.ships[k]} ${k}s at home.`);
    const fuel = { minerals: (fleetFuel(s, f.coord, send).minerals ?? 0) * 2 };
    if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for the afterburners.");
    s.stock = pay(s.stock, fuel);
    for (const k of SHIP_IDS) { s.ships[k] -= send[k]; f.ships[k] += send[k]; }
  }
  f.reinforce.answer = answer;
  return s;
}

export function chooseLanding(save: FSave, id: string, choice: LandingOption, now: number, role?: RoleId): FSave {
  const s = advance(save, now);
  const f = fleetOf(s, id);
  if (f.phase !== "landed") throw new GameError("That fleet is not on a planet.");
  const opt = landingOptions(s, f, now).find((o) => o.id === choice);
  if (!opt) throw new GameError("Unknown order.");
  if (!opt.ok && !opt.later) throw new GameError(opt.why ?? "Not possible.");
  if (choice === "claim") { if (!isRole(role)) throw new GameError("Pick a role for the planet."); needs(s, roleNeeds(role)); }
  if (opt.ok) carryOut(s, f, choice, now, role); else waitToClaim(s, f, role!, now);
  checkObjectives(s, now);
  return s;
}

const canClaim = (s: FSave, f: Fleet, at: number, role: RoleId) => landingOptions(s, f, at).find((o) => o.id === "claim")!.ok && !missing(s, roleNeeds(role));
function waitToClaim(s: FSave, f: Fleet, role: RoleId, at: number) {
  const price = claimPrice(s, f);
  f.waitClaim = role;
  log(s, "colony", `Your fleet stays on ${f.coord} and claims it as soon as you have ${price.metals} Metals and ${price.minerals} Minerals.`, at);
}

/** The order given at launch. A claim you can't pay for yet waits for the money; anything else that isn't possible waits for you. */
function followOrder(s: FSave, f: Fleet, at: number) {
  const { choice, role } = f.order!;
  f.order = undefined;
  const opt = landingOptions(s, f, at).find((o) => o.id === choice);
  const why = choice === "claim" && role ? missing(s, roleNeeds(role)) : null;
  if (opt?.ok && !why) carryOut(s, f, choice, at, role);
  else if (opt?.later && role && !why) waitToClaim(s, f, role, at);
  else log(s, "system", `Your fleet on ${f.coord} couldn't follow its order and waits. ${why ?? opt?.why ?? ""}`.trim(), at);
}

/** Carry out a landing order that was checked. */
function carryOut(s: FSave, f: Fleet, choice: LandingOption, now: number, role?: RoleId) {
  if (choice === "claim") {
    const after = aftermath(s, f), hold = holdHours(s, f.coord, after.hold) * H;
    s.stock = pay(s.stock, claimPrice(s, f));
    const strikes = rand(f.seed ^ 0x51ed270b) < strikeChance(s, f.coord, now, after);
    f.phase = "holding";
    f.landing = "claim";
    f.waitClaim = undefined;
    f.landedAt = now;
    f.claim = { role: role!, until: now + hold };
    if (strikes) f.claim.strike = { at: now + hold * 0.6, drones: strikeDrones(worldAt(s, f.coord)!.drones * actAt(s, now).garrison, rand(f.seed + 5), after.strikeSize) };
    log(s, "colony", `Your fleet holds ${f.coord} while the outpost goes up.`, now);
    return;
  }
  land(s, f, choice, now);
}

// ---------- commander path (2.2) ----------

/** The choice opens once you have won or claimed something, so you know what suits you. */
export const pathOpen = (s: FSave) => !s.path && (s.stats.wins >= 1 || (s.stats.claimed ?? 0) >= 1);

export function choosePath(save: FSave, id: PathId, now: number): FSave {
  const s = advance(save, now);
  if (s.path) throw new GameError("You already chose your path.");
  if (!pathOpen(s)) throw new GameError("Win a landing or claim a planet first.");
  if (!PATHS.some((p) => p.id === id)) throw new GameError("Unknown path.");
  s.path = { id, readyAt: now };
  log(s, "system", `${s.alias} is a ${pathDef(id).name} now. The yard can build ${UNITS[pathDef(id).ship].name}s.`, now);
  checkObjectives(s, now);
  return s;
}

const needReady = (s: FSave, id: PathId, now: number) => {
  if (!onPath(s, id)) throw new GameError(`Only a ${pathDef(id).name} can do this.`);
  if (now < s.path!.readyAt) throw new GameError(`${pathDef(id).action} is ready again in ${Math.ceil((s.path!.readyAt - now) / H)} h.`);
};

/** Warden: double the turrets at the target of the raid that is on its way. */
export function callToArms(save: FSave, now: number): FSave {
  const s = advance(save, now);
  needReady(s, "warden", now);
  if (!s.incoming) throw new GameError("No raid is on its way.");
  rally(s, now);
  return s;
}
function rally(s: FSave, at: number) {
  s.incoming!.rally = true;
  s.path!.readyAt = at + pathDef("warden").cooldownH * H;
  log(s, "raid", "Call to Arms: every gun at the target is manned twice over.", at);
}

/** Shade: what it costs to turn a planet, and why it may not be possible. */
export function turnOption(s: FSave, coord: string, now: number): { cost: Cost; ok: boolean; why?: string } {
  const def = worldAt(s, coord), scan = s.intel[coord]?.activity, held = s.colonies[coord];
  const cost: Cost = { data: TURN_DATA * (def?.system ?? 1) };
  const why = !onPath(s, "shade") ? "Only a Shade can do this."
    : (held ? !held.occupier : def?.owner !== "remnant" || !!factionAt(s, coord) || !!rivalAt(s, coord)) ? "Only planets the Remnant holds can be turned."
    : s.path!.turning ? "Your agents are already at work on another planet."
    : now < s.path!.readyAt ? `Your agents need ${Math.ceil((s.path!.readyAt - now) / H)} h before the next planet.`
    : s.fleets.some((f) => f.coord === coord && f.phase !== "back") ? "Your fleet is there. Agents need quiet."
    : held ? (canPay(s.stock, cost) ? undefined : "Not enough Data.")
    : !scan || now - scan.at > TURN_SCAN_H * H ? "Needs an activity scan from the last 24 h."
    : scan.alert > 0 ? "Your scan shows they are on alert. Wait until they calm down and scan again."
    : colonySlotsLeft(s) <= 0 ? SLOTS_FULL
    : !canPay(s.stock, cost) ? "Not enough Data." : undefined;
  return { cost, ok: !why, why };
}

export function turnWorld(save: FSave, coord: string, role: RoleId, now: number): FSave {
  const s = advance(save, now);
  if (!isRole(role)) throw new GameError("Pick a role for the planet.");
  if (!s.colonies[coord]) needs(s, roleNeeds(role));
  const { cost, why } = turnOption(s, coord, now);
  if (why) throw new GameError(why);
  s.stock = pay(s.stock, cost);
  s.path!.turning = { coord, role, startedAt: now, until: now + TURN_H * H };
  s.path!.readyAt = now + pathDef("shade").cooldownH * H;
  log(s, "colony", `Your agents are talking to the people of ${worldAt(s, coord)!.name}.`, now);
  return s;
}

// ---------- colonies ----------

const colonyOf = (s: FSave, coord: string) => {
  const c = s.colonies[coord];
  if (!c) throw new GameError("That planet isn't yours.");
  return c;
};
export const workTarget = (c: Colony, work: ColonyWork) => (work === "role" ? c.level : c.bulwark) + c.queue.filter((q) => q.work === work).length + 1;
export const workMax = (work: ColonyWork) => (work === "role" ? MAX_ROLE_LEVEL : MAX_BULWARK);

export function developColony(save: FSave, coord: string, work: ColonyWork, now: number): FSave {
  const s = advance(save, now);
  const c = colonyOf(s, coord);
  if (c.occupier) throw new GameError("The Remnant holds this planet. Free it first.");
  if (c.queue.length >= queueLength(s)) throw new GameError(full(s));
  const target = workTarget(c, work);
  if (target > workMax(work)) throw new GameError("Already at maximum level.");
  const cost = workCost(work, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  const start = freeAt(c.queue, now);
  c.queue.push({ id: uid(s, "c"), work, targetLevel: target, startedAt: start, finishesAt: start + Math.round(workSeconds(work, target) * secretMod(s, "work")) * 1000 });
  return s;
}

export function cancelColonyWork(save: FSave, coord: string, now: number): FSave {
  const s = advance(save, now);
  const last = colonyOf(s, coord).queue.pop();
  if (!last) throw new GameError("Nothing is queued.");
  s.stock = add(s.stock, workCost(last.work, last.targetLevel));
  return s;
}

/** Give a colony another role. What you built up for the old role is lost; the Bulwark stays. */
export function changeRole(save: FSave, coord: string, role: RoleId, now: number): FSave {
  const s = advance(save, now);
  const c = colonyOf(s, coord);
  if (!isRole(role) || role === c.role) throw new GameError("Pick another role.");
  if (c.occupier) throw new GameError("The Remnant holds this planet. Free it first.");
  if (c.queue.length) throw new GameError("Finish or cancel the work here first.");
  needs(s, roleNeeds(role));
  c.role = role;
  c.level = 1;
  log(s, "colony", `${worldAt(s, coord)!.name} is now a ${roleDef(role).name.toLowerCase()}.`, now);
  return s;
}

/** Ships that guard a colony fly back to base. */
export function guardHome(save: FSave, coord: string, now: number): FSave {
  const s = advance(save, now);
  const c = colonyOf(s, coord);
  if (shipCount(c.guard) === 0) throw new GameError("No ships are guarding this planet.");
  retreat(s, c, now);
  return s;
}

/** Give up a colony to free its slot. Its guard flies home. */
export function abandonColony(save: FSave, coord: string, now: number): FSave {
  let s = advance(save, now);
  if (shipCount(colonyOf(s, coord).guard) > 0) s = guardHome(s, coord, now);
  coolTo(s, now);
  delete s.colonies[coord];
  log(s, "colony", `You gave up ${worldAt(s, coord)!.name}.`, now);
  return s;
}

const NAME = /^[\p{L}\p{N} '\-]{2,24}$/u;
export function nameSystem(save: FSave, system: number, name: string, now: number): FSave {
  const s = advance(save, now);
  if (!ownsSystem(s, system)) throw new GameError("Own every planet in the system first.");
  const n = name.trim();
  if (!NAME.test(n)) throw new GameError("2–24 letters, numbers, spaces or dashes.");
  s.systemNames[system] = n;
  return s;
}

export function readMessages(save: FSave): FSave { const s = clone(save); if (s.world) s.world.unread = 0; return s; }
export function markRead(save: FSave): FSave {
  return { ...save, unread: [] };
}

export function renameHome(save: FSave, name: string, now: number): FSave {
  const s = advance(save, now);
  const n = name.trim();
  if (!/^[\p{L}\p{N} '\-]{2,24}$/u.test(n)) throw new GameError("2–24 letters, numbers, spaces or dashes.");
  s.homeName = n;
  return s;
}

// ---------- view helpers ----------

/** Who holds a planet, as far as your scans tell. Only a surface scan says so, but defenders or a call for help give the Remnant away. */
export function knownOwner(s: FSave, coord: string): Owner | null {
  const i = s.intel[coord] ?? {};
  if (rivalAt(s, coord) && sightAt(s, coord) === "open") return "remnant";
  if (i.surface) return i.surface.owner;
  if ((i.defence && i.defence.drones + i.defence.turrets > 0) || (i.activity && i.activity.reinforce > 0)) return "remnant";
  return systemOf(coord) === 1 ? "wild" : null;
}

export interface PlanetView extends PlanetDef {
  /** The owner you know of; `owner` is the truth. */
  known: Owner | null;
  intel: Intel;
  /** Scans of this planet that are running, the first to finish first. */
  scanning: ScanJob[];
  fleet: Fleet | undefined;
  colony: Colony | undefined;
  /** The faction that lives here, if any. */
  faction: FactionId | null;
  /** The rival commander who holds it, when you can see that. */
  rival: RivalId | null;
  /** What you believe about the defences: exact (from a defence scan), a range, or unknown. */
  defence: { drones: [number, number]; turrets: [number, number]; exact: boolean; at: number; /** where you know it from */ from: string } | null;
}

/** Where exact numbers come from. Saves from before this was kept: a full report has every part from the same moment. */
const toldBy = (i: Intel) => i.defence!.from ?? (i.surface?.at === i.defence!.at && i.activity?.at === i.defence!.at ? "a full report" : "defence scan");

export function planets(s: FSave): PlanetView[] {
  return worlds(s).map((p) => {
    const intel = s.intel[p.coord] ?? {}, raid = s.incoming;
    const d0 = intel.defence && (!intel.surface || intel.defence.at >= intel.surface.at)
      ? { drones: [intel.defence.drones, intel.defence.drones] as [number, number], turrets: [intel.defence.turrets, intel.defence.turrets] as [number, number], exact: true, at: intel.defence.at, from: toldBy(intel) }
      : intel.surface ? { drones: intel.surface.drones, turrets: intel.surface.turrets, exact: false, at: intel.surface.at, from: "surface scan" } : null;
    // A raid left from here after you looked: most of its ships are gone, and you can tell.
    const thin = (r: [number, number]): [number, number] => [Math.round(r[0] * EMPTY_HOME), Math.round(r[1] * EMPTY_HOME)];
    const d = d0 && raid?.home === p.coord && d0.at < raid.launchedAt ? { ...d0, drones: thin(d0.drones), turrets: thin(d0.turrets) } : d0;
    return {
      ...p, known: knownOwner(s, p.coord), intel, defence: d, colony: s.colonies[p.coord], faction: factionAt(s, p.coord), rival: sightAt(s, p.coord) === "open" ? rivalAt(s, p.coord) : null,
      scanning: s.scans.filter((j) => j.coord === p.coord).sort((a, b) => a.finishesAt - b.finishesAt),
      fleet: s.fleets.find((f) => !f.hunt && !f.find && f.coord === p.coord && f.phase !== "home"),
    };
  });
}

/** A rough fighting value, to compare fleets with defences at a glance. */
export function power(f: Force) {
  return Math.round((Object.keys(f) as (keyof typeof UNITS)[]).reduce((a, k) => a + (f[k] ?? 0) * (UNITS[k].attack * 2 + UNITS[k].hull / 2), 0));
}

