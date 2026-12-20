// Singleplayer engine. The whole universe is one JSON save; every function is pure:
// (save, game time) → new save. Storage and the clock live elsewhere (src/game/storage.ts).

import { BUILDINGS, MAX_BUILDING_LEVEL, PROBE_COST, PROBE_SECONDS, START_STOCK, TECHS, buildingCost, buildingSeconds, techCost, techSeconds, type Cost, type Levels } from "./config";
import { canPay, pay, settle, type Amounts, type Job } from "./economy";
import { checkLaunch, jumps, kkey, missionMinutes, neighbours, resolve, signalActive, stormActive, type Knowledge, type KnowledgeMap, type MissionKind } from "./missions";
import { DISCOVERIES, FRAGMENTS_TO_REVEAL, HOME_SLOTS, LANES, PLANETS, SIGNALS, SYSTEMS, WORLD_EVENTS, discoveryById, planetById, signalById, systemById } from "./content";

export const SAVE_VERSION = 1;
const DAY = 86_400_000;
const RANK: Record<Knowledge, number> = { detected: 1, scanned: 2, surveyed: 3 };

export interface QueueItem { id: string; kind: "building" | "research" | "probe"; target: string; targetLevel: number; startedAt: number; finishesAt: number }
export interface Probe { id: string; name: string; status: "docked" | "in_flight" | "lost" }
export interface Mission {
  id: string; kind: MissionKind; targetId: string; systemId: string; probeId: string; seed: number;
  launchedAt: number; arrivesAt: number; resolved: boolean;
  result?: { title: string; body: string; decoded?: string; reward: Cost; probeLost: boolean; isFirst: boolean };
}
export interface LogEntry { id: number; kind: "event" | "first" | "system"; text: string; at: number }

export interface Save {
  version: number;
  alias: string;
  createdAt: number; // game time
  planet: { name: string; systemId: string; slot: number; renamed: boolean };
  stock: Amounts;
  stockAt: number;
  levels: Levels;
  tech: Record<string, number>;
  queues: QueueItem[];
  probes: Probe[];
  missions: Mission[];
  knowledge: KnowledgeMap;
  discoveries: { id: string; at: number }[];
  firstScans: string[];
  log: LogEntry[];
  firedEvents: string[];
  meridianAt: number | null;
  reputation: number;
  bio: string;
  lastVisit: number;
  nextId: number;
}

export class GameError extends Error {}

const uid = (s: Save, prefix: string) => `${prefix}${s.nextId++}`;
const log = (s: Save, kind: LogEntry["kind"], text: string, at: number) => { s.log.unshift({ id: s.nextId++, kind, text, at }); s.log = s.log.slice(0, 200); };
const clone = (s: Save): Save => structuredClone(s);

function learn(s: Save, type: "system" | "planet" | "signal", id: string, state: Knowledge) {
  const cur = s.knowledge[kkey(type, id)];
  if (cur && RANK[cur] >= RANK[state]) return;
  s.knowledge[kkey(type, id)] = state;
}

export function newGame(alias: string, planetName: string, now: number): Save {
  const home = HOME_SLOTS[0];
  const s: Save = {
    version: SAVE_VERSION, alias, createdAt: now,
    planet: { name: planetName || `${systemById(home.systemId)?.name} ${home.slot}`, systemId: home.systemId, slot: home.slot, renamed: false },
    stock: { ...START_STOCK }, stockAt: now,
    levels: Object.fromEntries(BUILDINGS.map((b) => [b.id, b.id === "probe_bay" || b.id === "solar_array" ? 1 : 0])) as Levels,
    tech: {}, queues: [], probes: [], missions: [], knowledge: {}, discoveries: [], firstScans: [], log: [],
    firedEvents: [], meridianAt: null, reputation: 0, bio: "", lastVisit: now, nextId: 1,
  };
  s.probes.push({ id: uid(s, "p"), name: `Probe ${alias.slice(0, 2).toUpperCase()}-1`, status: "docked" });
  learn(s, "system", home.systemId, "scanned");
  for (const p of PLANETS.filter((p) => p.systemId === home.systemId)) learn(s, "planet", p.id, "scanned");
  for (const n of neighbours(home.systemId)) if (systemById(n)?.region !== "hidden") learn(s, "system", n, "detected");
  log(s, "system", `${alias} arrived at ${systemById(home.systemId)?.name}. The universe is listening.`, now);
  return s;
}

/** Bring the save up to `now`: production, finished queues, returned probes, world events. Returns a new save. */
export function advance(save: Save, now: number): Save {
  const s = clone(save);
  const start = s.createdAt;

  // Events, missions and queue completions are applied in time order, so a long absence replays correctly.
  type Ev = { at: number; run: () => void };
  const events: Ev[] = [];
  for (const e of WORLD_EVENTS) {
    const at = start + e.day * DAY;
    if (at <= now && !s.firedEvents.includes(e.id)) events.push({ at, run: () => {
      s.firedEvents.push(e.id);
      log(s, "event", e.text, at);
      if (e.revealsSignal) {
        const sig = SIGNALS.find((x) => x.id === e.revealsSignal)!;
        const sys = s.knowledge[kkey("system", sig.systemId)];
        if (sys === "scanned" || sys === "surveyed") learn(s, "signal", sig.id, "detected");
      }
    } });
  }
  for (const m of s.missions) if (!m.resolved && m.arrivesAt <= now) events.push({ at: m.arrivesAt, run: () => resolveMission(s, m) });
  events.sort((a, b) => a.at - b.at);

  for (const ev of events) {
    settleTo(s, ev.at);
    ev.run();
  }
  settleTo(s, now);
  return s;
}

function settleTo(s: Save, at: number) {
  if (at < s.stockAt) return;
  const jobs: Job[] = s.queues.map((q) => ({ id: q.id, kind: q.kind, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const { state, completed } = settle({ stock: s.stock, at: s.stockAt, levels: s.levels, tech: s.tech }, jobs, at);
  s.stock = state.stock; s.stockAt = state.at; s.levels = state.levels; s.tech = state.tech;
  for (const job of completed) {
    if (job.kind === "probe") s.probes.push({ id: uid(s, "p"), name: job.target, status: "docked" });
  }
  const done = new Set(completed.map((c) => c.id));
  s.queues = s.queues.filter((q) => !done.has(q.id));
}

function resolveMission(s: Save, m: Mission) {
  if (m.resolved) return;
  m.resolved = true;
  const out = resolve({ kind: m.kind, targetId: m.targetId, systemId: m.systemId, seed: m.seed, arrivesAt: m.arrivesAt },
    { tech: s.tech, knowledge: s.knowledge, universeStart: s.createdAt, meridianRevealed: !!s.meridianAt });
  for (const k of out.knowledge) learn(s, k.type, k.id, k.state);
  s.stock = { metals: s.stock.metals + (out.reward.metals ?? 0), minerals: s.stock.minerals + (out.reward.minerals ?? 0), data: s.stock.data + (out.reward.data ?? 0) };
  const probe = s.probes.find((p) => p.id === m.probeId);
  if (probe) probe.status = out.probeLost ? "lost" : "docked";

  let isFirst = false;
  if (m.kind === "scan" && !s.firstScans.includes(m.targetId)) {
    s.firstScans.push(m.targetId);
    isFirst = true;
    s.reputation += 1;
  }
  if (out.discoveryId && !s.discoveries.some((d) => d.id === out.discoveryId)) {
    const d = discoveryById(out.discoveryId)!;
    s.discoveries.push({ id: d.id, at: m.arrivesAt });
    isFirst = true;
    s.reputation += 10 + (d.fragment ? 5 : 0);
    log(s, "first", out.probeLost ? `Probe lost at ${d.title}. Its last transmission was saved.` : `Discovered: ${d.title}.`, m.arrivesAt);
    if (d.fragment) checkMeridian(s, m.arrivesAt);
  }
  m.result = { ...out.report, isFirst };
}

function checkMeridian(s: Save, at: number) {
  if (s.meridianAt) return;
  const found = s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length;
  if (found < FRAGMENTS_TO_REVEAL) return;
  s.meridianAt = at;
  learn(s, "system", "meridian", "detected");
  log(s, "event", "The fragments fit together. A new lane opens beyond Corva and the Sorrow: Null Meridian.", at);
}

// ---------- player actions (call advance() first; each returns a new save or throws GameError) ----------

const busy = (s: Save, kind: QueueItem["kind"]) => s.queues.some((q) => q.kind === kind);

export function upgradeBuilding(save: Save, id: string, now: number): Save {
  const s = advance(save, now);
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new GameError("Unknown building.");
  const target = (s.levels[def.id] ?? 0) + 1;
  if (target > MAX_BUILDING_LEVEL) throw new GameError("Already at maximum level.");
  if (busy(s, "building")) throw new GameError("Construction is busy. One building at a time.");
  const cost = buildingCost(def, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "building", target: def.id, targetLevel: target, startedAt: now, finishesAt: now + buildingSeconds(def, target) * 1000 });
  return s;
}

export function startResearch(save: Save, id: string, now: number): Save {
  const s = advance(save, now);
  const def = TECHS.find((x) => x.id === id);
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

export function buildProbe(save: Save, now: number): Save {
  const s = advance(save, now);
  const alive = s.probes.filter((p) => p.status !== "lost").length;
  if (alive >= (s.levels.probe_bay ?? 0)) throw new GameError("No free probe slot. Upgrade the Probe Bay.");
  if (busy(s, "probe")) throw new GameError("A probe is already being built.");
  if (!canPay(s.stock, PROBE_COST)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, PROBE_COST);
  const n = s.probes.length + 1;
  s.queues.push({ id: uid(s, "q"), kind: "probe", target: `Probe ${s.alias.slice(0, 2).toUpperCase()}-${n}`, targetLevel: 1, startedAt: now, finishesAt: now + PROBE_SECONDS * 1000 });
  return s;
}

export function launchMission(save: Save, kind: MissionKind, targetId: string, now: number, seed = Math.floor(Math.random() * 2 ** 31)): Save {
  const s = advance(save, now);
  const check = checkLaunch(kind, targetId, s.knowledge, s.tech, s.createdAt, now);
  if ("error" in check) throw new GameError(check.error);
  if (s.missions.some((m) => !m.resolved && m.targetId === targetId)) throw new GameError("A probe is already on its way there.");
  const probe = s.probes.find((p) => p.status === "docked");
  if (!probe) throw new GameError("No probe is docked. Wait for one to return or build another.");
  const minutes = missionMinutes(kind, jumps(s.planet.systemId, check.systemId), {
    optics: s.tech.survey_optics ?? 0, strength: check.strength, storm: stormActive(check.systemId, s.createdAt, now),
  });
  probe.status = "in_flight";
  s.missions.unshift({ id: uid(s, "m"), kind, targetId, systemId: check.systemId, probeId: probe.id, seed, launchedAt: now, arrivesAt: now + minutes * 60_000, resolved: false });
  s.missions = s.missions.slice(0, 80);
  return s;
}

export function rename(save: Save, name: string, now: number): Save {
  const s = advance(save, now);
  const n = name.trim();
  if (s.planet.renamed) throw new GameError("You can rename your planet only once.");
  if (!/^[\p{L}\p{N} '\-]{2,24}$/u.test(n)) throw new GameError("2–24 letters, numbers, spaces or dashes.");
  s.planet = { ...s.planet, name: n, renamed: true };
  return s;
}

export function setBio(save: Save, bio: string, now: number): Save {
  const s = advance(save, now);
  s.bio = bio.trim().slice(0, 280);
  return s;
}

// ---------- view model ----------

const TIERS: [string, number][] = [["Archivist", 150], ["Cartographer", 75], ["Surveyor", 25], ["Drifter", 0]];
export const titleFor = (rep: number) => TIERS.find(([, at]) => rep >= at)![0];

function locationOf(kind: string, targetId: string) {
  if (kind === "scan") return systemById(targetId)?.name ?? targetId;
  if (kind === "survey") { const p = planetById(targetId); return p ? `${systemById(p.systemId)?.name} · ${p.name}` : targetId; }
  const sg = signalById(targetId); return sg ? `${systemById(sg.systemId)?.name} · signal` : targetId;
}

/** Everything a screen needs, derived from the save. Only what the player knows is included. */
export function view(s: Save, now: number) {
  const st = (type: "system" | "planet" | "signal", id: string) => s.knowledge[kkey(type, id)];
  return {
    now,
    me: { alias: s.alias, bio: s.bio, reputation: s.reputation, title: titleFor(s.reputation), joined: s.createdAt },
    planet: { ...s.planet, systemName: systemById(s.planet.systemId)?.name ?? "" },
    stock: s.stock, stockAt: s.stockAt, levels: s.levels, tech: s.tech,
    queues: s.queues,
    probes: s.probes.filter((p) => p.status !== "lost"),
    probesLost: s.probes.filter((p) => p.status === "lost").length,
    missions: s.missions.filter((m) => !m.resolved).map((m) => ({
      id: m.id, kind: m.kind, targetId: m.targetId, label: locationOf(m.kind, m.targetId), systemId: m.systemId,
      probe: s.probes.find((p) => p.id === m.probeId)?.name ?? "probe", launchedAt: m.launchedAt, arrivesAt: m.arrivesAt,
    })),
    reports: s.missions.filter((m) => m.resolved && m.result).map((m) => ({ id: m.id, kind: m.kind, ...m.result!, at: m.arrivesAt, location: locationOf(m.kind, m.targetId) })),
    map: {
      systems: SYSTEMS.filter((x) => x.region !== "hidden" || st("system", x.id)).map((x) => ({
        id: x.id, name: x.name, x: x.x, y: x.y, star: x.star, region: x.region, state: (st("system", x.id) ?? "unknown") as Knowledge | "unknown",
        storm: stormActive(x.id, s.createdAt, now),
      })),
      lanes: LANES.filter(([a, b]) => (systemById(a)?.region !== "hidden" || st("system", a)) && (systemById(b)?.region !== "hidden" || st("system", b))),
      planets: [
        ...PLANETS.filter((p) => st("planet", p.id)).map((p) => ({ id: p.id, systemId: p.systemId, name: p.name, kind: p.kind, state: st("planet", p.id)!, home: false })),
        { id: "home", systemId: s.planet.systemId, name: s.planet.name, kind: "Your home world", state: "surveyed" as Knowledge, home: true },
      ],
      signals: SIGNALS.filter((x) => st("signal", x.id) && (st("signal", x.id) === "surveyed" || signalActive(x, s.createdAt, now))).map((x) => ({
        id: x.id, systemId: x.systemId, label: x.label, strength: x.strength, state: st("signal", x.id)!,
        fading: x.untilDay !== undefined && (now - s.createdAt) / DAY > x.untilDay - 2,
      })),
    },
    homeSystem: s.planet.systemId,
    universeDay: Math.floor((now - s.createdAt) / DAY) + 1,
    log: s.log,
    journal: s.discoveries.map((d) => {
      const def = discoveryById(d.id);
      const where = PLANETS.find((p) => p.discovery === d.id) ?? SIGNALS.find((x) => x.discovery === d.id);
      return { discoveryId: d.id, title: def?.title ?? d.id, at: d.at, location: where ? systemById(where.systemId)?.name ?? "" : "", fragment: def?.fragment };
    }).reverse(),
    fragmentsFound: s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length,
    totalDiscoveries: DISCOVERIES.length,
    lastVisit: s.lastVisit,
  };
}

export type View = ReturnType<typeof view>;

/** Next moment something happens (for the UI clock to refresh at). */
export function nextEventAt(s: Save) {
  const times = [...s.queues.map((q) => q.finishesAt), ...s.missions.filter((m) => !m.resolved).map((m) => m.arrivesAt),
    ...WORLD_EVENTS.filter((e) => !s.firedEvents.includes(e.id)).map((e) => s.createdAt + e.day * DAY)];
  return times.length ? Math.min(...times) : Infinity;
}

export function isSave(x: unknown): x is Save {
  const s = x as Save;
  return !!s && typeof s === "object" && s.version === SAVE_VERSION && typeof s.alias === "string" && !!s.stock && !!s.levels && Array.isArray(s.missions);
}
