// Frontier engine. Like First Contact, the whole run is one JSON save and every function is pure:
// (save, game time) → new save. Events (ships done, scans back, fleets arriving, raids landing) are
// applied one at a time in time order, so a long absence replays correctly.

import { buildingCost, buildingSeconds, maxLevel, techCost, techSeconds, type Cost, type Stock } from "../config";
import { canPay, pay, settle, type Amounts, type Job } from "../economy";
import { rand } from "../missions";
import { battle, total, type BattleResult, type Force, type RoundLog } from "./combat";
import {
  ALERT_DECAY_H, ALERT_DEFENCE, ALL_FBUILDINGS, BASE_MIN, F_START_LEVELS, F_START_SHIPS, F_START_STOCK, FRONTIER_TECHS, FUEL_PER_SHIP_JUMP,
  HEAT_ATTACK_AT, HEAT_DECAY_PER_DAY, JUMP_MIN, LANDING_WAIT_H, MAX_ALERT, MAX_HEAT, MAX_SHIP_BATCH, RAID_ETA_MIN_H, RAID_ETA_PER_TECH_H,
  RAID_ETA_START_H, RAID_MAX_SHARE, REBUILD_H, REGROW_H, REINFORCE_BASE, REINFORCE_PER_ALERT, SALVAGE_PER_DRONE, SCAN_DATA_PER_JUMP,
  SCAN_MIN_PER_JUMP, SHIP_IDS, UNITS, scanDef, shipDef, type ScanKind, type ShipId,
} from "./config";
import { HOME_COORD, jumpsTo, planetAt, sector, type Owner, type PlanetDef } from "./sector";

export const F_SAVE_VERSION = 1;
const H = 3_600_000;
const DAY = 24 * H;

export type Ships = Record<ShipId, number>;
export type LandingOption = "plunder" | "salvage" | "archives" | "sabotage" | "leave";

export interface FQueue { id: string; kind: "building" | "research" | "ship"; target: string; targetLevel: number; count?: number; startedAt: number; finishesAt: number }
export interface PlanetState { alert: number; alertAt: number; lostDrones: number; lostTurrets: number; lostAt: number; taken: number; takenAt: number; adapted: number }
export interface Intel {
  surface?: { at: number; owner: Owner; loot: Required<Cost>; drones: [number, number]; turrets: [number, number] };
  defence?: { at: number; drones: number; turrets: number };
  activity?: { at: number; alert: number; reinforce: number };
}
export interface ScanJob { id: string; kind: ScanKind; coord: string; startedAt: number; finishesAt: number; seed: number }
export interface Fleet {
  id: string; coord: string; ships: Ships; seed: number; launchedAt: number; arrivesAt: number;
  phase: "out" | "landed" | "back" | "home";
  returnsAt?: number;
  /** When the fleet turned for home. */
  backAt?: number;
  reinforce?: { noticeAt: number; drones: number; seen: boolean; answer?: "press" | "retreat" | "boost" };
  landedAt?: number;
  killed?: Force;
  landing?: LandingOption;
  cargo: Required<Cost>;
}
export interface Raid { id: string; launchedAt: number; arrivesAt: number; force: Force; seed: number }
export interface Report {
  id: string; at: number; kind: "battle" | "raid" | "scan" | "landing"; title: string; body: string;
  won?: boolean; coord?: string; lost?: Force; killed?: Force; loot?: Cost; rounds?: RoundLog[];
}
export interface LogEntry { id: number; kind: "event" | "battle" | "raid" | "system" | "objective"; text: string; at: number }
export interface Stats { scans: number; defenceScans: number; shipsBuilt: number; wins: number; losses: number; plundered: number; raidsSurvived: number; raidsRepelled: number; farthestWin: number; shipsLost: number }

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
  tech: Record<string, number>;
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
}

export class GameError extends Error {}

const uid = (s: FSave, p: string) => `${p}${s.nextId++}`;
const clone = (s: FSave): FSave => structuredClone(s);
const log = (s: FSave, kind: LogEntry["kind"], text: string, at: number) => { s.log.unshift({ id: s.nextId++, kind, text, at }); s.log = s.log.slice(0, 200); };
const report = (s: FSave, r: Omit<Report, "id">) => { const id = uid(s, "r"); s.reports.unshift({ id, ...r }); s.reports = s.reports.slice(0, 60); s.unread.push(id); };
const add = (stock: Amounts, c: Cost): Amounts => ({
  metals: Math.max(0, stock.metals + (c.metals ?? 0)),
  minerals: Math.max(0, stock.minerals + (c.minerals ?? 0)),
  data: Math.max(0, stock.data + (c.data ?? 0)),
});
const noShips = (): Ships => ({ escort: 0, striker: 0, lander: 0 });
const noCargo = (): Required<Cost> => ({ metals: 0, minerals: 0, data: 0 });
export const shipCount = (sh: Partial<Ships>) => SHIP_IDS.reduce((a, k) => a + (sh[k] ?? 0), 0);

export function isFSave(x: unknown): x is FSave {
  const s = x as FSave;
  return !!s && typeof s === "object" && s.mode === "frontier" && typeof s.alias === "string" && typeof s.seed === "number" && !!s.stock && !!s.ships;
}

export function newFrontier(alias: string, homeName: string, now: number, seed = Math.floor(Math.random() * 2 ** 31)): FSave {
  const s: FSave = {
    version: F_SAVE_VERSION, mode: "frontier", alias, homeName: homeName || "Hearth I", createdAt: now, seed,
    stock: { ...F_START_STOCK }, stockAt: now, levels: { ...F_START_LEVELS }, tech: {}, queues: [], ships: { ...F_START_SHIPS },
    planets: {}, intel: {}, scans: [], fleets: [], heat: 0, heatAt: now, incoming: null, reports: [], unread: [], log: [], objectivesDone: [],
    stats: { scans: 0, defenceScans: 0, shipsBuilt: 0, wins: 0, losses: 0, plundered: 0, raidsSurvived: 0, raidsRepelled: 0, farthestWin: 0, shipsLost: 0 },
    lastVisit: now, nextId: 1,
  };
  log(s, "system", `${alias} took command at ${HOME_COORD}. The Remnant, the explorers who came before you, hold the rest of Sector 7. They have not noticed you yet.`, now);
  return s;
}

// ---------- derived state ----------

const pstate = (s: FSave, coord: string): PlanetState =>
  (s.planets[coord] ??= { alert: 0, alertAt: s.createdAt, lostDrones: 0, lostTurrets: 0, lostAt: s.createdAt, taken: 0, takenAt: s.createdAt, adapted: 0 });
const peek = (s: FSave, coord: string): PlanetState =>
  s.planets[coord] ?? { alert: 0, alertAt: s.createdAt, lostDrones: 0, lostTurrets: 0, lostAt: s.createdAt, taken: 0, takenAt: s.createdAt, adapted: 0 };

export function alertNow(s: FSave, coord: string, at: number) {
  const p = peek(s, coord);
  return Math.max(0, p.alert - Math.floor(Math.max(0, at - p.alertAt) / (ALERT_DECAY_H * H)));
}

function setAlert(s: FSave, coord: string, at: number, value: number) {
  const p = pstate(s, coord);
  p.alert = Math.max(0, Math.min(MAX_ALERT, value));
  p.alertAt = at;
}

/** The garrison right now: full strength, raised by alert and by what they learnt, minus losses not yet rebuilt. */
export function garrisonNow(s: FSave, coord: string, at: number): { drones: number; turrets: number } {
  const def = planetAt(s.seed, coord);
  if (!def || def.owner !== "remnant") return { drones: 0, turrets: 0 };
  const p = peek(s, coord);
  const mult = (1 + ALERT_DEFENCE * alertNow(s, coord, at)) * (1 + 0.1 * p.adapted);
  const left = Math.max(0, 1 - (at - p.lostAt) / (REBUILD_H * H));
  return {
    drones: Math.max(0, Math.round(def.drones * mult) - Math.round(p.lostDrones * left)),
    turrets: Math.max(0, Math.round(def.turrets * mult) - Math.round(p.lostTurrets * left)),
  };
}

export function lootNow(s: FSave, coord: string, at: number): Required<Cost> {
  const def = planetAt(s.seed, coord);
  if (!def) return noCargo();
  const p = peek(s, coord);
  const taken = p.taken * Math.max(0, 1 - (at - p.takenAt) / (REGROW_H * H));
  const f = Math.max(0, 1 - taken);
  return { metals: Math.round(def.loot.metals * f), minerals: Math.round(def.loot.minerals * f), data: Math.round(def.loot.data * f) };
}

export const reinforceChance = (s: FSave, coord: string, at: number) =>
  planetAt(s.seed, coord)?.owner === "remnant" ? Math.min(0.9, REINFORCE_BASE + REINFORCE_PER_ALERT * alertNow(s, coord, at)) : 0;

export function heatNow(s: Pick<FSave, "heat" | "heatAt">, at: number) {
  return Math.max(0, s.heat - (HEAT_DECAY_PER_DAY * Math.max(0, at - s.heatAt)) / DAY);
}

export const techTotal = (tech: Record<string, number>) => Object.values(tech).reduce((a, b) => a + b, 0);
/** Raids start slow and get faster as your research grows (Kevin: "lange ETA, die naarmate je vordert sneller kan"). */
export const raidEtaHours = (tech: Record<string, number>) => Math.max(RAID_ETA_MIN_H, RAID_ETA_START_H - RAID_ETA_PER_TECH_H * techTotal(tech));

export function travelMinutes(coord: string, ships: Partial<Ships>, tech: Record<string, number>) {
  const slowest = Math.max(...SHIP_IDS.filter((k) => (ships[k] ?? 0) > 0).map((k) => shipDef(k).speed), 1);
  return Math.round((BASE_MIN + JUMP_MIN * jumpsTo(coord)) * slowest * (1 - 0.1 * (tech.drives ?? 0)));
}
export const fuelCost = (coord: string, ships: Partial<Ships>): Cost => ({ minerals: FUEL_PER_SHIP_JUMP * shipCount(ships) * Math.max(1, jumpsTo(coord)) });

export function scanCost(kind: ScanKind, coord: string): Cost { return { data: scanDef(kind).data + SCAN_DATA_PER_JUMP * jumpsTo(coord) }; }
export function scanMinutes(kind: ScanKind, coord: string, levels: Record<string, number>) {
  return Math.round((scanDef(kind).minutes + SCAN_MIN_PER_JUMP * jumpsTo(coord)) * (1 - 0.1 * Math.max(0, (levels.scanner_array ?? 1) - 1)));
}
export const alarmChance = (kind: ScanKind, tech: Record<string, number>) => scanDef(kind).alarm * Math.max(0, 1 - 0.35 * (tech.quiet_scanners ?? 0));

export const shipSeconds = (id: ShipId, levels: Record<string, number>) => Math.round(shipDef(id).seconds * Math.max(0.3, 1 - 0.1 * ((levels.shipyard ?? 1) - 1)));
export const cargoPerLander = (tech: Record<string, number>) => Math.round((UNITS.lander.cargo ?? 0) * (1 + 0.25 * (tech.cargo_holds ?? 0)));
const mods = (tech: Record<string, number>, shield = 0) => ({ attack: 1 + 0.1 * (tech.targeting ?? 0), hull: 1 + 0.1 * (tech.plating ?? 0), shield });

/** Ships at home, as a force. */
export const homeForce = (s: FSave): Force => ({ ...s.ships, turret: 2 * (s.levels.gun_platform ?? 0) });

// ---------- heat and raids (4.1, 4.2) ----------

function addHeat(s: FSave, at: number, n: number) {
  s.heat = Math.max(0, Math.min(MAX_HEAT, heatNow(s, at) + n));
  s.heatAt = at;
  if (s.heat < HEAT_ATTACK_AT || s.incoming) return;
  const k = s.nextId;
  const heat = s.heat;
  const drones = Math.round((2 + heat * 1.2 + s.stats.wins * 0.4) * (0.85 + rand(s.seed + k * 17) * 0.3));
  const raiders = Math.round((2 + heat * 0.6) * (0.85 + rand(s.seed + k * 29) * 0.3));
  const eta = raidEtaHours(s.tech);
  s.incoming = { id: uid(s, "x"), launchedAt: at, arrivesAt: at + eta * H, force: { drone: drones, raider: raiders }, seed: s.seed + k * 101 };
  s.heat = Math.max(0, s.heat - 3);
  log(s, "raid", `The Remnant is coming for you: ${drones} drones and ${raiders} raiders, arriving in ${Math.round(eta)} h. Bring your fleets home or build defences.`, at);
}

function resolveRaid(s: FSave, r: Raid) {
  s.incoming = null;
  const at = r.arrivesAt;
  const shield = 0.1 * (s.levels.shield_generator ?? 0);
  const def = homeForce(s);
  const res = battle(r.force, def, r.seed, { attack: 1, hull: 1, shield: 0 }, mods(s.tech, shield));
  for (const k of SHIP_IDS) s.ships[k] = res.defender.end[k] ?? 0;
  const lostShips = SHIP_IDS.reduce((a, k) => a + (res.defender.lost[k] ?? 0), 0);
  s.stats.shipsLost += lostShips;
  const raiders = res.attacker.end.raider ?? 0;
  let stolen: Required<Cost> = noCargo();
  if (raiders > 0) {
    const room = raiders * (UNITS.raider.cargo ?? 0);
    const cap = (k: Stock) => s.stock[k] * RAID_MAX_SHARE;
    const want = cap("metals") + cap("minerals") + cap("data");
    const f = want > 0 ? Math.min(1, room / want) : 0;
    stolen = { metals: Math.round(cap("metals") * f), minerals: Math.round(cap("minerals") * f), data: Math.round(cap("data") * f) };
    s.stock = add(s.stock, { metals: -stolen.metals, minerals: -stolen.minerals, data: -stolen.data });
  }
  const repelled = total(res.attacker.end) === 0;
  const salvage = { metals: SALVAGE_PER_DRONE * ((res.attacker.lost.drone ?? 0) + (res.attacker.lost.raider ?? 0)) };
  s.stock = add(s.stock, salvage);
  s.stats.raidsSurvived++;
  if (repelled) s.stats.raidsRepelled++;
  const took = stolen.metals + stolen.minerals + stolen.data;
  const title = repelled ? "Raid repelled" : took > 0 ? "Raid: stock taken" : "Raid driven off";
  const body = repelled
    ? `Every Remnant ship that came for ${s.homeName} was destroyed. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"} and salvaged ${salvage.metals} Metals from the wrecks.`
    : took > 0
      ? `${raiders} raider${raiders === 1 ? "" : "s"} got through and left with ${stolen.metals} Metals, ${stolen.minerals} Minerals and ${stolen.data} Data. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"}. Your buildings are untouched.`
      : `The raiders broke off before they could land. You lost ${lostShips} ship${lostShips === 1 ? "" : "s"}.`;
  report(s, { at, kind: "raid", title, body, won: repelled, lost: res.defender.lost, killed: res.attacker.lost, loot: stolen, rounds: res.rounds });
  log(s, "raid", `${title}. ${body}`, at);
}

// ---------- scans (1.2, 1.3) ----------

function finishScan(s: FSave, j: ScanJob) {
  s.scans = s.scans.filter((x) => x.id !== j.id);
  const def = planetAt(s.seed, j.coord)!;
  const at = j.finishesAt;
  const intel = (s.intel[j.coord] ??= {});
  const g = garrisonNow(s, j.coord, at);
  s.stats.scans++;
  let text = "";
  if (j.kind === "surface") {
    const spread = (n: number, k: number): [number, number] => {
      if (n === 0) return [0, def.owner === "remnant" ? 2 : 0];
      const a = 0.2 + 0.4 * rand(j.seed + k);
      return [Math.max(0, Math.floor(n * (1 - a))), Math.ceil(n * (1 + (0.8 - a)))];
    };
    intel.surface = { at, owner: def.owner, loot: lootNow(s, j.coord, at), drones: spread(g.drones, 1), turrets: spread(g.turrets, 2) };
    text = def.owner === "remnant" ? "Remnant-held. Defences estimated, loot measured." : "Unclaimed. Nothing guards it.";
  } else if (j.kind === "defence") {
    s.stats.defenceScans++;
    intel.defence = { at, ...g };
    text = `${g.drones} drones and ${g.turrets} turrets.`;
  } else {
    intel.activity = { at, alert: alertNow(s, j.coord, at), reinforce: reinforceChance(s, j.coord, at) };
    text = `Alert ${intel.activity.alert} of ${MAX_ALERT}, ${Math.round(intel.activity.reinforce * 100)}% chance they call for help.`;
  }
  let noticed = false;
  if (def.owner === "remnant" && rand(j.seed ^ 0x2545f491) < alarmChance(j.kind, s.tech)) {
    noticed = true;
    setAlert(s, j.coord, at, alertNow(s, j.coord, at) + 1);
    if (intel.activity) intel.activity = { ...intel.activity, at, alert: alertNow(s, j.coord, at), reinforce: reinforceChance(s, j.coord, at) };
  }
  report(s, { at, kind: "scan", coord: j.coord, title: `${scanName(j.kind)} of ${j.coord}`, body: `${text}${noticed ? " They noticed the scan: alert raised." : ""}`, won: !noticed });
}
const scanName = (k: ScanKind) => scanDef(k).name;

// ---------- fleets (2.2, 3.1, 3.2, 3.3) ----------

function arrive(s: FSave, f: Fleet) {
  const at = f.arrivesAt;
  const def = planetAt(s.seed, f.coord)!;
  const g = garrisonNow(s, f.coord, at);
  const extra = f.reinforce && f.reinforce.answer !== "retreat" ? f.reinforce.drones : 0;
  const defender: Force = { drone: g.drones + extra, turret: g.turrets };
  const p = pstate(s, f.coord);
  const res: BattleResult = total(defender) === 0
    ? { won: true, rounds: [], attacker: { start: { ...f.ships }, end: { ...f.ships }, lost: {} }, defender: { start: {}, end: {}, lost: {} } }
    : battle({ ...f.ships }, defender, f.seed, mods(s.tech), { attack: 1 + 0.1 * p.adapted, hull: 1, shield: 0 });
  for (const k of SHIP_IDS) f.ships[k] = res.attacker.end[k] ?? 0;
  const lost = shipCount(res.attacker.lost as Ships);
  s.stats.shipsLost += lost;
  // Garrison losses (reinforcements leave again afterwards).
  const killedD = Math.min(g.drones, res.defender.lost.drone ?? 0), killedT = res.defender.lost.turret ?? 0;
  if (killedD || killedT) {
    const left = Math.max(0, 1 - (at - p.lostAt) / (REBUILD_H * H));
    p.lostDrones = Math.round(p.lostDrones * left) + killedD;
    p.lostTurrets = Math.round(p.lostTurrets * left) + killedT;
    p.lostAt = at;
  }
  f.killed = res.defender.lost;
  if (def.owner === "remnant") {
    setAlert(s, f.coord, at, alertNow(s, f.coord, at) + 1);
    addHeat(s, at, 1);
  }
  const lostTxt = lost ? `You lost ${lost} ship${lost === 1 ? "" : "s"}.` : "No ships lost.";
  if (res.won && shipCount(f.ships) > 0) {
    if (def.owner === "remnant") { s.stats.wins++; s.stats.farthestWin = Math.max(s.stats.farthestWin, def.system); p.adapted = Math.min(5, p.adapted + 1); }
    f.phase = "landed";
    f.landedAt = at;
    const body = total(defender) === 0 ? `Your fleet touched down on ${def.name} unopposed. Decide what to do there.` : `The defenders of ${def.name} are down. ${lostTxt} Your fleet is on the surface: decide what to do there.`;
    report(s, { at, kind: "battle", coord: f.coord, title: `Victory at ${f.coord}`, body, won: true, lost: res.attacker.lost, killed: res.defender.lost, rounds: res.rounds });
    if (total(defender) > 0) log(s, "battle", `Victory at ${f.coord} (${def.name}). ${lostTxt}`, at);
  } else {
    if (def.owner === "remnant") s.stats.losses++;
    const left = shipCount(f.ships);
    goHome(f, at);
    const body = left
      ? `${def.name} held. ${lostTxt} ${left} ship${left === 1 ? " is" : "s are"} limping home.${extra ? ` ${extra} reinforcement drones joined the defence.` : ""}`
      : `${def.name} held, and none of your ships made it out.${extra ? ` ${extra} reinforcement drones joined the defence.` : ""}`;
    report(s, { at, kind: "battle", coord: f.coord, title: `Defeat at ${f.coord}`, body, won: false, lost: res.attacker.lost, killed: res.defender.lost, rounds: res.rounds });
    log(s, "battle", `Defeat at ${f.coord} (${def.name}). ${lostTxt}`, at);
  }
}

function goHome(f: Fleet, at: number) {
  const back = Math.max(0, f.arrivesAt - f.launchedAt);
  f.phase = shipCount(f.ships) > 0 ? "back" : "home";
  f.backAt = at;
  f.returnsAt = at + back;
}

/** What can be done on a planet after a won landing (3.3). Unavailable options carry the reason. */
export function landingOptions(s: FSave, f: Fleet, at: number): { id: LandingOption; label: string; text: string; ok: boolean; why?: string }[] {
  const def = planetAt(s.seed, f.coord)!;
  const intel = s.intel[f.coord] ?? {};
  const remnant = def.owner === "remnant";
  const room = f.ships.lander * cargoPerLander(s.tech);
  const loot = lootNow(s, f.coord, at);
  const lootSum = loot.metals + loot.minerals + loot.data;
  const killed = (f.killed?.drone ?? 0) + (f.killed?.turret ?? 0);
  const archives = Math.round(loot.data * 1.5 + 40);
  return [
    { id: "plunder", label: "Plunder", text: `Load up to ${room.toLocaleString("en-US")} of the ${lootSum.toLocaleString("en-US")} resources here.${remnant ? " Heat +2." : ""}`, ok: f.ships.lander > 0 && lootSum > 0, why: f.ships.lander === 0 ? "No landers survived." : "Nothing left to take. It grows back over two days." },
    { id: "salvage", label: "Salvage the wrecks", text: `Strip what you shot down: about ${(killed * SALVAGE_PER_DRONE).toLocaleString("en-US")} Metals and half that in Minerals. Heat +1.`, ok: killed > 0 && !!intel.defence, why: killed === 0 ? "Nothing was shot down." : "Needs a defence scan of this planet, so you know where the wrecks are." },
    { id: "archives", label: "Copy their archives", text: `Download the planet's records: about ${archives} Data.${remnant ? " Heat +1." : ""}`, ok: !!intel.surface, why: "Needs a surface scan of this planet." },
    { id: "sabotage", label: "Sabotage their relay", text: "Take nothing, but cut their link to the Remnant: alert back to 0 and Heat −2.", ok: remnant && !!intel.activity, why: remnant ? "Needs an activity scan of this planet." : "There is no relay here." },
    { id: "leave", label: "Leave quietly", text: "Take nothing and fly home.", ok: true },
  ];
}

function land(s: FSave, f: Fleet, choice: LandingOption, at: number) {
  const def = planetAt(s.seed, f.coord)!;
  const remnant = def.owner === "remnant";
  const p = pstate(s, f.coord);
  const loot = lootNow(s, f.coord, at);
  let text = "";
  if (choice === "plunder") {
    const room = f.ships.lander * cargoPerLander(s.tech);
    const sum = loot.metals + loot.minerals + loot.data;
    const k = sum > 0 ? Math.min(1, room / sum) : 0;
    f.cargo = { metals: Math.floor(loot.metals * k), minerals: Math.floor(loot.minerals * k), data: Math.floor(loot.data * k) };
    const full = def.loot.metals + def.loot.minerals + def.loot.data || 1;
    const takenNow = p.taken * Math.max(0, 1 - (at - p.takenAt) / (REGROW_H * H));
    p.taken = Math.min(1, takenNow + (f.cargo.metals + f.cargo.minerals + f.cargo.data) / full);
    p.takenAt = at;
    if (remnant) addHeat(s, at, 2);
    text = `Plundered ${f.cargo.metals} Metals, ${f.cargo.minerals} Minerals and ${f.cargo.data} Data.`;
  } else if (choice === "salvage") {
    const killed = (f.killed?.drone ?? 0) + (f.killed?.turret ?? 0);
    f.cargo = { metals: killed * SALVAGE_PER_DRONE, minerals: Math.round((killed * SALVAGE_PER_DRONE) / 2), data: 0 };
    if (remnant) addHeat(s, at, 1);
    text = `Salvaged ${f.cargo.metals} Metals and ${f.cargo.minerals} Minerals from the wrecks.`;
  } else if (choice === "archives") {
    f.cargo = { metals: 0, minerals: 0, data: Math.round(loot.data * 1.5 + 40) };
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
  goHome(f, at);
  report(s, { at, kind: "landing", coord: f.coord, title: `${def.name}: ${choice === "leave" ? "left quietly" : choice}`, body: text, won: true, loot: f.cargo });
}

function dock(s: FSave, f: Fleet) {
  for (const k of SHIP_IDS) s.ships[k] += f.ships[k];
  s.stock = add(s.stock, f.cargo);
  const got = f.cargo.metals + f.cargo.minerals + f.cargo.data;
  if (f.landing === "plunder" || f.landing === "salvage" || f.landing === "archives") s.stats.plundered += got;
  f.phase = "home";
  if (got > 0) log(s, "event", `Fleet back from ${f.coord} with ${f.cargo.metals} Metals, ${f.cargo.minerals} Minerals and ${f.cargo.data} Data.`, f.returnsAt ?? f.arrivesAt);
}

// ---------- objectives ----------

export interface FObjective { id: string; text: string; reward: Cost; done: (s: FSave) => boolean }
export const F_OBJECTIVES: FObjective[] = [
  { id: "f-scan", text: "Scan a planet", reward: { data: 60 }, done: (s) => s.stats.scans >= 1 },
  { id: "f-dscan", text: "Run a defence scan", reward: { data: 80 }, done: (s) => s.stats.defenceScans >= 1 },
  { id: "f-ships", text: "Build 5 ships", reward: { metals: 300, minerals: 200 }, done: (s) => s.stats.shipsBuilt >= 5 },
  { id: "f-win", text: "Win a landing on a Remnant planet", reward: { metals: 500 }, done: (s) => s.stats.wins >= 1 },
  { id: "f-plunder", text: "Bring home 3,000 resources", reward: { minerals: 600 }, done: (s) => s.stats.plundered >= 3000 },
  { id: "f-guns", text: "Raise the Gun Platform to level 3", reward: { metals: 600 }, done: (s) => (s.levels.gun_platform ?? 0) >= 3 },
  { id: "f-raid", text: "Survive a Remnant raid", reward: { data: 200 }, done: (s) => s.stats.raidsSurvived >= 1 },
  { id: "f-repel", text: "Destroy every ship in a raid", reward: { metals: 1000, minerals: 600 }, done: (s) => s.stats.raidsRepelled >= 1 },
  { id: "f-deep", text: "Win a landing in system 5 or further", reward: { data: 400 }, done: (s) => s.stats.farthestWin >= 5 },
  { id: "f-bastion", text: "Win a landing in The Bastion (system 9)", reward: { metals: 3000, minerals: 2000, data: 600 }, done: (s) => s.stats.farthestWin >= 9 },
];

function checkObjectives(s: FSave, at: number) {
  for (const o of F_OBJECTIVES) {
    if (s.objectivesDone.includes(o.id) || !o.done(s)) continue;
    s.objectivesDone.push(o.id);
    s.stock = add(s.stock, o.reward);
    log(s, "objective", `Objective complete: ${o.text}.`, at);
  }
}

// ---------- the clock ----------

type Ev = { at: number; run: () => void };

function nextEvent(s: FSave): Ev | null {
  const evs: Ev[] = [];
  for (const q of s.queues) if (q.kind === "ship") evs.push({ at: q.finishesAt, run: () => {
    s.queues = s.queues.filter((x) => x.id !== q.id);
    s.ships[q.target as ShipId] += q.count ?? 1;
    s.stats.shipsBuilt += q.count ?? 1;
  } });
  for (const j of s.scans) evs.push({ at: j.finishesAt, run: () => finishScan(s, j) });
  for (const f of s.fleets) {
    if (f.phase === "out") {
      if (f.reinforce && !f.reinforce.seen) evs.push({ at: f.reinforce.noticeAt, run: () => {
        f.reinforce!.seen = true;
        log(s, "battle", `${f.reinforce!.drones} Remnant drones are on their way to reinforce ${f.coord}. Your fleet arrives first only if you turn back now.`, f.reinforce!.noticeAt);
      } });
      else evs.push({ at: f.arrivesAt, run: () => arrive(s, f) });
    }
    if (f.phase === "landed") evs.push({ at: (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H, run: () => {
      const t = (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H;
      land(s, f, f.ships.lander > 0 && sumOf(lootNow(s, f.coord, t)) > 0 ? "plunder" : "leave", t);
    } });
    if (f.phase === "back") evs.push({ at: f.returnsAt!, run: () => dock(s, f) });
  }
  if (s.incoming) { const r = s.incoming; evs.push({ at: r.arrivesAt, run: () => resolveRaid(s, r) }); }
  if (!evs.length) return null;
  return evs.reduce((a, b) => (b.at < a.at ? b : a));
}
const sumOf = (c: Cost) => (c.metals ?? 0) + (c.minerals ?? 0) + (c.data ?? 0);

/** When the next thing happens (for the UI clock). */
export function nextEventAt(s: FSave): number {
  const e = nextEvent(s);
  const q = s.queues.filter((x) => x.kind !== "ship").map((x) => x.finishesAt);
  return Math.min(e?.at ?? Infinity, ...q);
}

function settleTo(s: FSave, at: number) {
  if (at < s.stockAt) return;
  const jobs: Job[] = s.queues.filter((q) => q.kind !== "ship").map((q) => ({ id: q.id, kind: q.kind as Job["kind"], target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const { state, completed } = settle({ stock: s.stock, at: s.stockAt, levels: s.levels as never, tech: s.tech }, jobs, at);
  s.stock = state.stock; s.stockAt = state.at; s.levels = state.levels; s.tech = state.tech;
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
    s.fleets = s.fleets.filter((f) => f.phase !== "home");
  }
  settleTo(s, now);
  checkObjectives(s, now);
  return s;
}

// ---------- player actions (each advances first, returns a new save or throws GameError) ----------

const busy = (s: FSave, kind: FQueue["kind"]) => s.queues.some((q) => q.kind === kind);

export function upgrade(save: FSave, id: string, now: number): FSave {
  const s = advance(save, now);
  const def = ALL_FBUILDINGS.find((b) => b.id === id);
  if (!def) throw new GameError("Unknown building.");
  const target = (s.levels[id] ?? 0) + 1;
  if (target > maxLevel(def as never)) throw new GameError("Already at maximum level.");
  if (busy(s, "building")) throw new GameError("Construction is busy. One building at a time.");
  const cost = buildingCost(def as never, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "building", target: id, targetLevel: target, startedAt: now, finishesAt: now + buildingSeconds(def as never, target) * 1000 });
  return s;
}

export function research(save: FSave, id: string, now: number): FSave {
  const s = advance(save, now);
  const def = FRONTIER_TECHS.find((t) => t.id === id);
  if (!def) throw new GameError("Unknown research.");
  const target = (s.tech[id] ?? 0) + 1;
  if (target > def.max) throw new GameError("Already fully researched.");
  if (busy(s, "research")) throw new GameError("The lab is busy. One project at a time.");
  const cost = techCost(def, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "research", target: id, targetLevel: target, startedAt: now, finishesAt: now + techSeconds(def, target) * 1000 });
  return s;
}

export function buildShips(save: FSave, id: ShipId, count: number, now: number): FSave {
  const s = advance(save, now);
  const n = Math.floor(count);
  if (!SHIP_IDS.includes(id)) throw new GameError("Unknown ship.");
  if (n < 1 || n > MAX_SHIP_BATCH) throw new GameError(`Build 1 to ${MAX_SHIP_BATCH} at a time.`);
  if ((s.levels.shipyard ?? 0) < 1) throw new GameError("Build a Shipyard first.");
  if (busy(s, "ship")) throw new GameError("The Shipyard is busy.");
  const c = shipDef(id).cost;
  const cost: Cost = { metals: (c.metals ?? 0) * n, minerals: (c.minerals ?? 0) * n, data: (c.data ?? 0) * n };
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "ship", target: id, targetLevel: 0, count: n, startedAt: now, finishesAt: now + shipSeconds(id, s.levels) * n * 1000 });
  return s;
}

export function scan(save: FSave, kind: ScanKind, coord: string, now: number, seed = Math.floor(Math.random() * 2 ** 31)): FSave {
  const s = advance(save, now);
  const def = planetAt(s.seed, coord);
  if (!def || def.owner === "home") throw new GameError("Pick another planet.");
  const slots = s.levels.scanner_array ?? 0;
  if (slots < 1) throw new GameError("Build a Scanner Array first.");
  if (s.scans.length >= slots) throw new GameError(`Your Scanner Array runs ${slots} scan${slots === 1 ? "" : "s"} at a time. Upgrade it for more.`);
  if (s.scans.some((j) => j.coord === coord && j.kind === kind)) throw new GameError("That scan is already running.");
  const cost = scanCost(kind, coord);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough Data.");
  s.stock = pay(s.stock, cost);
  s.scans.push({ id: uid(s, "s"), kind, coord, startedAt: now, finishesAt: now + scanMinutes(kind, coord, s.levels) * 60_000, seed });
  return s;
}

export function launch(save: FSave, coord: string, ships: Partial<Ships>, now: number, seed = Math.floor(Math.random() * 2 ** 31)): FSave {
  const s = advance(save, now);
  const def = planetAt(s.seed, coord);
  if (!def || def.owner === "home") throw new GameError("Pick another planet.");
  const send = { ...noShips(), ...Object.fromEntries(SHIP_IDS.map((k) => [k, Math.max(0, Math.floor(ships[k] ?? 0))])) } as Ships;
  if (shipCount(send) === 0) throw new GameError("Pick at least one ship.");
  for (const k of SHIP_IDS) if (send[k] > s.ships[k]) throw new GameError(`Only ${s.ships[k]} ${k}${s.ships[k] === 1 ? "" : "s"} at home.`);
  if (s.fleets.some((f) => f.coord === coord && (f.phase === "out" || f.phase === "landed"))) throw new GameError("A fleet is already on its way there.");
  const fuel = fuelCost(coord, send);
  if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for fuel.");
  s.stock = pay(s.stock, fuel);
  for (const k of SHIP_IDS) s.ships[k] -= send[k];
  const minutes = travelMinutes(coord, send, s.tech);
  const f: Fleet = { id: uid(s, "f"), coord, ships: send, seed, launchedAt: now, arrivesAt: now + minutes * 60_000, phase: "out", cargo: noCargo() };
  if (rand(seed ^ 0x1b873593) < reinforceChance(s, coord, now)) {
    const g = garrisonNow(s, coord, now);
    f.reinforce = { noticeAt: now + Math.round(minutes * 0.5) * 60_000, drones: 1 + Math.ceil(Math.max(2, g.drones) * (0.4 + 0.4 * rand(seed + 77))), seen: false };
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
  if (f.phase !== "out") throw new GameError("Only fleets on their way out can turn back.");
  if (f.reinforce) f.reinforce.answer = "retreat";
  f.phase = "back";
  f.backAt = now;
  f.returnsAt = now + (now - f.launchedAt);
  log(s, "system", `Fleet to ${f.coord} turned back.`, now);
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
    const fuel = { minerals: (fuelCost(f.coord, send).minerals ?? 0) * 2 };
    if (!canPay(s.stock, fuel)) throw new GameError("Not enough Minerals for the afterburners.");
    s.stock = pay(s.stock, fuel);
    for (const k of SHIP_IDS) { s.ships[k] -= send[k]; f.ships[k] += send[k]; }
  }
  f.reinforce.answer = answer;
  return s;
}

export function chooseLanding(save: FSave, id: string, choice: LandingOption, now: number): FSave {
  const s = advance(save, now);
  const f = fleetOf(s, id);
  if (f.phase !== "landed") throw new GameError("That fleet is not on a planet.");
  const opt = landingOptions(s, f, now).find((o) => o.id === choice);
  if (!opt) throw new GameError("Unknown order.");
  if (!opt.ok) throw new GameError(opt.why ?? "Not possible.");
  land(s, f, choice, now);
  checkObjectives(s, now);
  return s;
}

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

export interface PlanetView extends PlanetDef {
  intel: Intel;
  scanning: ScanKind[];
  fleet: Fleet | undefined;
  /** What you believe about the defences: exact (from a defence scan), a range, or unknown. */
  defence: { drones: [number, number]; turrets: [number, number]; exact: boolean; at: number } | null;
}

export function planets(s: FSave): PlanetView[] {
  return sector(s.seed).map((p) => {
    const intel = s.intel[p.coord] ?? {};
    const d = intel.defence && (!intel.surface || intel.defence.at >= intel.surface.at)
      ? { drones: [intel.defence.drones, intel.defence.drones] as [number, number], turrets: [intel.defence.turrets, intel.defence.turrets] as [number, number], exact: true, at: intel.defence.at }
      : intel.surface ? { drones: intel.surface.drones, turrets: intel.surface.turrets, exact: false, at: intel.surface.at } : null;
    return {
      ...p, intel, defence: d,
      scanning: s.scans.filter((j) => j.coord === p.coord).map((j) => j.kind),
      fleet: s.fleets.find((f) => f.coord === p.coord && f.phase !== "home"),
    };
  });
}

/** A rough fighting value, to compare fleets with defences at a glance. */
export function power(f: Force) {
  return Math.round((Object.keys(f) as (keyof typeof UNITS)[]).reduce((a, k) => a + (f[k] ?? 0) * (UNITS[k].attack * 2 + UNITS[k].hull / 2), 0));
}

