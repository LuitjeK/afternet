// Singleplayer engine. The whole universe is one JSON save; every function is pure:
// (save, game time) → new save. Storage and the clock live elsewhere (src/game/storage.ts).

import {
  ALL_TECHS, BUILDINGS, MAX_BUILDING_LEVEL, ORIGINS, SPECS, SPEC_UNLOCK_LEVELS, START_STOCK, buildingCost, buildingSeconds, missionFactor,
  originById, probeCost, probeSeconds, probeSlots, techCost, techSeconds, totalLevels,
  type Cost, type Levels, type OriginId, type ProbeType, type Risk, type SpecId, type Stock,
} from "./config";
import { canPay, pay, settle, type Amounts, type Job } from "./economy";
import { checkLaunch, jumps, kkey, missionMinutes, neighbours, rand, resolve, signalActive, stormActive, type Knowledge, type KnowledgeMap, type MissionKind } from "./missions";
import { DISCOVERIES, FRAGMENTS_TO_REVEAL, HOME_SLOTS, LANES, PLANETS, SIGNALS, SYSTEMS, TRACES, WORLD_EVENTS, discoveryById, planetById, signalById, systemById, traceForSystem } from "./content";
import {
  ALL_OBJECTIVES, CHAPTERS, CHOICE_EVENTS, EVENT_EXPIRE_HOURS, EVENT_FIRST_HOURS, EVENT_MIN_HOURS, EVENT_SPREAD_HOURS, JOURNEY_TITLES,
  PRESERVE_ECHOES, PRESERVE_HOURS, type Choice, type Effect, type Facts,
} from "./story";

export const SAVE_VERSION = 2;
const H = 3_600_000;
const DAY = 86_400_000;
const RANK: Record<Knowledge, number> = { detected: 1, scanned: 2, surveyed: 3 };

export interface QueueItem { id: string; kind: "building" | "research" | "probe"; target: string; targetLevel: number; startedAt: number; finishesAt: number; probeType?: ProbeType }
export interface Probe { id: string; name: string; status: "docked" | "in_flight" | "lost"; type?: ProbeType }
export interface Mission {
  id: string; kind: MissionKind; targetId: string; systemId: string; probeId: string; seed: number;
  launchedAt: number; arrivesAt: number; resolved: boolean; probeType?: ProbeType; risk?: Risk;
  result?: {
    title: string; body: string; decoded?: string; reward: Cost; probeLost: boolean; isFirst: boolean;
    discoveryId?: string; failed?: boolean; choice?: Choice | "auto";
  };
}
export interface LogEntry { id: number; kind: "event" | "first" | "system" | "trace" | "objective"; text: string; at: number }
export interface PendingChoice { discoveryId: string; missionId: string; reward: Cost }
export interface Preserved { discoveryId: string; reward: Cost; returnsAt: number; done: boolean }
export interface PendingEvent { n: number; defId: string; at: number; expiresAt: number }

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
  // v2
  seed: number;
  origin: OriginId | null;
  choices: Record<string, Choice | "auto">;
  pendingChoices: PendingChoice[];
  preserved: Preserved[];
  objectivesDone: string[];
  chapter: number;
  reveal: string[];
  event: { n: number; pending: PendingEvent | null; seen: { defId: string; option: number; at: number }[] };
  traces: string[];
  completedAt: number | null;
}

export class GameError extends Error {}

const uid = (s: Save, prefix: string) => `${prefix}${s.nextId++}`;
const log = (s: Save, kind: LogEntry["kind"], text: string, at: number) => { s.log.unshift({ id: s.nextId++, kind, text, at }); s.log = s.log.slice(0, 250); };
const clone = (s: Save): Save => structuredClone(s);
const add = (stock: Amounts, c: Cost): Amounts => ({
  metals: Math.max(0, stock.metals + (c.metals ?? 0)),
  minerals: Math.max(0, stock.minerals + (c.minerals ?? 0)),
  data: Math.max(0, stock.data + (c.data ?? 0)),
});

function learn(s: Save, type: "system" | "planet" | "signal", id: string, state: Knowledge) {
  const cur = s.knowledge[kkey(type, id)];
  if (cur && RANK[cur] >= RANK[state]) return;
  s.knowledge[kkey(type, id)] = state;
}

const probeName = (s: Save, type: ProbeType, n: number) => `${type === "scout" ? "Scout" : type === "lander" ? "Lander" : "Probe"} ${s.alias.slice(0, 2).toUpperCase()}-${n}`;

export function newGame(alias: string, planetName: string, now: number, originId: OriginId | null = null, seed = Math.floor(Math.random() * 2 ** 31)): Save {
  const home = HOME_SLOTS[0];
  const origin = originById(originId);
  const levels = Object.fromEntries(BUILDINGS.map((b) => [b.id, b.id === "probe_bay" || b.id === "solar_array" ? 1 : 0])) as Levels;
  const s: Save = {
    version: SAVE_VERSION, alias, createdAt: now,
    planet: { name: planetName || `${systemById(home.systemId)?.name} ${home.slot}`, systemId: home.systemId, slot: home.slot, renamed: false },
    stock: { ...(origin?.stock ?? START_STOCK) }, stockAt: now,
    levels: { ...levels, ...(origin?.levels ?? {}) },
    tech: { ...(origin?.tech ?? {}) }, queues: [], probes: [], missions: [], knowledge: {}, discoveries: [], firstScans: [], log: [],
    firedEvents: [], meridianAt: null, reputation: 0, bio: "", lastVisit: now, nextId: 1,
    seed, origin: origin?.id ?? null, choices: {}, pendingChoices: [], preserved: [], objectivesDone: [], chapter: 0, reveal: [],
    event: { n: 0, pending: null, seen: [] }, traces: [], completedAt: null,
  };
  (origin?.probes ?? ["surveyor"]).forEach((type, i) => s.probes.push({ id: uid(s, "p"), name: probeName(s, type, i + 1), status: "docked", type }));
  learn(s, "system", home.systemId, "scanned");
  for (const p of PLANETS.filter((p) => p.systemId === home.systemId)) learn(s, "planet", p.id, "scanned");
  for (const n of neighbours(home.systemId)) if (systemById(n)?.region !== "hidden") learn(s, "system", n, "detected");
  log(s, "system", `${alias} arrived at ${systemById(home.systemId)?.name}. The universe is listening.`, now);
  if (origin) log(s, "event", origin.intro, now);
  findTrace(s, home.systemId, now);
  log(s, "objective", `${CHAPTERS[0].title}. ${CHAPTERS[0].intro}`, now);
  return s;
}

/** Bring an older save up to the current format. Nothing the player earned is lost. */
export function migrate(save: Save): Save {
  if (save.version >= SAVE_VERSION) return save;
  const s = save as Save;
  s.seed = s.seed ?? ((s.createdAt % 2 ** 31) ^ [...s.alias].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) >>> 0;
  s.origin = s.origin ?? null;
  s.choices = s.choices ?? Object.fromEntries(s.discoveries.map((d) => [d.id, "auto" as const]));
  s.pendingChoices = s.pendingChoices ?? [];
  s.preserved = s.preserved ?? [];
  s.objectivesDone = s.objectivesDone ?? [];
  s.chapter = s.chapter ?? 0;
  s.reveal = s.reveal ?? [];
  // Don't replay random events from before this version existed.
  s.event = s.event ?? { n: eventTimes(s, s.stockAt).length, pending: null, seen: [] };
  // Traces from systems already scanned are in the Archive, without filling the log.
  s.traces = s.traces ?? [s.planet.systemId, ...s.firstScans].map((id) => traceForSystem(id)?.id).filter((x): x is string => !!x);
  s.completedAt = s.completedAt ?? (s.discoveries.some((d) => d.id === "d-relay") ? s.stockAt : null);
  s.probes.forEach((p) => { p.type = p.type ?? "surveyor"; });
  s.version = SAVE_VERSION;
  return s;
}

// ---------- random events (4.2): fixed schedule from the save's seed ----------

function eventTimes(s: Pick<Save, "createdAt" | "seed">, until: number): number[] {
  const out: number[] = [];
  let t = s.createdAt + EVENT_FIRST_HOURS * H;
  for (let k = 0; t <= until && k < 5000; k++) {
    out.push(t);
    t += (EVENT_MIN_HOURS + EVENT_SPREAD_HOURS * rand(s.seed + (k + 1) * 7919)) * H;
  }
  return out;
}

function nextEventTime(s: Save) {
  let t = s.createdAt + EVENT_FIRST_HOURS * H;
  for (let k = 0; k < s.event.n; k++) t += (EVENT_MIN_HOURS + EVENT_SPREAD_HOURS * rand(s.seed + (k + 1) * 7919)) * H;
  return t;
}

function pickEvent(s: Save, k: number) {
  let i = Math.floor(rand(s.seed + k * 104729) * CHOICE_EVENTS.length);
  if (CHOICE_EVENTS[i].id === s.event.seen[0]?.defId) i = (i + 1) % CHOICE_EVENTS.length;
  return CHOICE_EVENTS[i];
}

function applyEffects(s: Save, effects: Effect[], at: number, n: number) {
  for (const e of effects) {
    if (e.kind === "stock") s.stock = add(s.stock, e.delta);
    if (e.kind === "lose") for (const k of Object.keys(e.share) as Stock[]) s.stock[k] = s.stock[k] * (1 - (e.share[k] ?? 0));
    if (e.kind === "gamble") s.stock = add(s.stock, rand(s.seed + n * 31) < 0.5 ? e.win : e.lose);
    if (e.kind === "probe") {
      const alive = s.probes.filter((p) => p.status !== "lost").length + s.queues.filter((q) => q.kind === "probe").length;
      if (alive < probeSlots(s.levels, s.tech)) s.probes.push({ id: uid(s, "p"), name: `Stray ${n + 1}`, status: "docked", type: "surveyor" });
      else s.stock = add(s.stock, { metals: 250 });
    }
    if (e.kind === "research") for (const q of s.queues) if (q.kind === "research" && q.finishesAt > at) q.finishesAt = Math.max(at, q.finishesAt - e.hours * H);
    if (e.kind === "missions") for (const m of s.missions) if (!m.resolved && m.arrivesAt > at) m.arrivesAt = Math.round(at + (m.arrivesAt - at) * (1 - e.share));
  }
}

function resolveEvent(s: Save, option: number, at: number) {
  const p = s.event.pending;
  if (!p) return;
  const def = CHOICE_EVENTS.find((d) => d.id === p.defId)!;
  const opt = def.options[option];
  if (opt.cost) s.stock = pay(s.stock, opt.cost);
  applyEffects(s, opt.effects, at, p.n);
  s.event.pending = null;
  s.event.seen.unshift({ defId: def.id, option, at });
  s.event.seen = s.event.seen.slice(0, 30);
  log(s, "event", `${def.title}: ${opt.label.toLowerCase()}.`, at);
}

/** Bring the save up to `now`: production, finished queues, returned probes, world events. Returns a new save. */
export function advance(save: Save, now: number): Save {
  const s = migrate(clone(save));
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
  for (const p of s.preserved) if (!p.done && p.returnsAt <= now) events.push({ at: p.returnsAt, run: () => siteAnswers(s, p) });
  const times = eventTimes(s, now);
  for (let k = s.event.n; k < times.length; k++) {
    const at = times[k];
    events.push({ at, run: () => {
      s.event.n = k + 1;
      if (s.event.pending && s.event.pending.expiresAt <= at) resolveEvent(s, 1, at);
      if (s.event.pending) return; // still waiting on the last one: this one passes by
      const def = pickEvent(s, k);
      s.event.pending = { n: k, defId: def.id, at, expiresAt: at + EVENT_EXPIRE_HOURS * H };
    } });
  }
  events.sort((a, b) => a.at - b.at);

  for (const ev of events) {
    settleTo(s, ev.at);
    ev.run();
  }
  if (s.event.pending && s.event.pending.expiresAt <= now) {
    settleTo(s, s.event.pending.expiresAt);
    resolveEvent(s, 1, s.event.pending.expiresAt);
  }
  settleTo(s, now);
  checkObjectives(s, now);
  return s;
}

function settleTo(s: Save, at: number) {
  if (at < s.stockAt) return;
  const jobs: Job[] = s.queues.map((q) => ({ id: q.id, kind: q.kind, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const { state, completed } = settle({ stock: s.stock, at: s.stockAt, levels: s.levels, tech: s.tech }, jobs, at);
  s.stock = state.stock; s.stockAt = state.at; s.levels = state.levels; s.tech = state.tech;
  for (const job of completed) {
    if (job.kind === "probe") s.probes.push({ id: uid(s, "p"), name: job.target, status: "docked", type: s.queues.find((q) => q.id === job.id)?.probeType ?? "surveyor" });
  }
  const done = new Set(completed.map((c) => c.id));
  s.queues = s.queues.filter((q) => !done.has(q.id));
}

function findTrace(s: Save, systemId: string, at: number) {
  const t = traceForSystem(systemId);
  if (!t || s.traces.includes(t.id)) return;
  s.traces.push(t.id);
  log(s, "trace", `A trace left by ${t.author} (${t.ago}): “${t.text}”`, at);
}

function resolveMission(s: Save, m: Mission) {
  if (m.resolved) return;
  m.resolved = true;
  const out = resolve({ kind: m.kind, targetId: m.targetId, systemId: m.systemId, seed: m.seed, arrivesAt: m.arrivesAt }, {
    tech: s.tech, knowledge: s.knowledge, universeStart: s.createdAt, meridianRevealed: !!s.meridianAt,
    probeType: m.probeType, risk: m.risk, rewardMult: s.tech.patient_orbit ? 1.25 : 1,
  });
  for (const k of out.knowledge) learn(s, k.type, k.id, k.state);
  const probe = s.probes.find((p) => p.id === m.probeId);
  if (probe) probe.status = out.probeLost ? "lost" : "docked";

  let isFirst = false;
  let choice: Choice | "auto" | undefined;
  if (m.kind === "scan" && !out.failed && !s.firstScans.includes(m.targetId)) {
    s.firstScans.push(m.targetId);
    isFirst = true;
    findTrace(s, m.targetId, m.arrivesAt);
  }
  const d = out.discoveryId ? discoveryById(out.discoveryId) : undefined;
  if (d && !s.discoveries.some((x) => x.id === d.id)) {
    s.discoveries.push({ id: d.id, at: m.arrivesAt });
    isFirst = true;
    log(s, "first", out.probeLost ? `Probe lost at ${d.title}. Its last transmission was saved.` : `Discovered: ${d.title}.`, m.arrivesAt);
    if (d.kind === "hazard" || d.id === "d-relay") {
      s.stock = add(s.stock, out.reward);
      s.choices[d.id] = choice = "auto";
    } else {
      s.pendingChoices.push({ discoveryId: d.id, missionId: m.id, reward: out.reward });
    }
    if (d.fragment) checkMeridian(s, m.arrivesAt);
    if (d.id === "d-relay" && !s.completedAt) {
      s.completedAt = m.arrivesAt;
      log(s, "event", "The Relay has heard you. Your journey report is ready in the Codex.", m.arrivesAt);
    }
  } else {
    s.stock = add(s.stock, out.reward);
  }
  if (m.kind !== "scan" || out.failed) s.reveal.push(m.id);
  m.result = { ...out.report, isFirst, discoveryId: d?.id, failed: out.failed, choice };
}

function siteAnswers(s: Save, p: Preserved) {
  p.done = true;
  const d = discoveryById(p.discoveryId);
  s.stock = add(s.stock, p.reward);
  const i = Math.floor(rand(s.seed + p.discoveryId.length * 131 + p.returnsAt % 997) * PRESERVE_ECHOES.length);
  log(s, "first", `${d?.title ?? "A site"} answered. ${PRESERVE_ECHOES[i]}`, p.returnsAt);
}

function checkMeridian(s: Save, at: number) {
  if (s.meridianAt) return;
  const found = s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length;
  if (found < FRAGMENTS_TO_REVEAL) return;
  s.meridianAt = at;
  learn(s, "system", "meridian", "detected");
  log(s, "event", "The fragments fit together. A new lane opens beyond Corva and the Sorrow: Null Meridian.", at);
}

// ---------- chapters and objectives (1.1, 3.2) ----------

export function facts(s: Save): Facts {
  const kinds = s.discoveries.map((d) => discoveryById(d.id)?.kind);
  const meridian = s.knowledge[kkey("system", "meridian")];
  return {
    levels: s.levels, tech: s.tech, scans: s.firstScans.length,
    discoveries: s.discoveries.length,
    choices: Object.values(s.choices).filter((c) => c !== "auto").length,
    signals: kinds.filter((k) => k === "signal").length,
    probes: s.probes.filter((p) => p.status !== "lost").length,
    fragments: s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length,
    spec: Object.keys(s.tech).some((k) => k.startsWith("spec_")),
    meridianScanned: meridian === "scanned" || meridian === "surveyed",
    relayFound: s.discoveries.some((d) => d.id === "d-relay"),
  };
}

function checkObjectives(s: Save, at: number) {
  for (let guard = 0; guard < 20 && s.chapter < CHAPTERS.length; guard++) {
    const ch = CHAPTERS[s.chapter];
    const f = facts(s);
    for (const o of ch.objectives) {
      if (s.objectivesDone.includes(o.id) || !o.done(f)) continue;
      s.objectivesDone.push(o.id);
      s.stock = add(s.stock, o.reward);
      log(s, "objective", `Objective complete: ${o.text}.`, at);
    }
    if (!ch.objectives.every((o) => s.objectivesDone.includes(o.id))) return;
    s.chapter++;
    const next = CHAPTERS[s.chapter];
    if (next) log(s, "objective", `${next.title}. ${next.intro}`, at);
  }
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
  const def = ALL_TECHS.find((x) => x.id === id);
  if (!def) throw new GameError("Unknown research.");
  const target = (s.tech[id] ?? 0) + 1;
  if (target > def.max) throw new GameError("Already fully researched.");
  if (busy(s, "research")) throw new GameError("The lab is busy. One project at a time.");
  if (def.excludes && ((s.tech[def.excludes] ?? 0) > 0)) throw new GameError(`You chose ${ALL_TECHS.find((x) => x.id === def.excludes)?.name}. This path is closed.`);
  const cost = techCost(def, target);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.queues.push({ id: uid(s, "q"), kind: "research", target: id, targetLevel: target, startedAt: now, finishesAt: now + techSeconds(def, target) * 1000 });
  return s;
}

export function buildProbe(save: Save, now: number, type: ProbeType = "surveyor"): Save {
  const s = advance(save, now);
  const alive = s.probes.filter((p) => p.status !== "lost").length;
  if (alive >= probeSlots(s.levels, s.tech)) throw new GameError("No free probe slot. Upgrade the Probe Bay.");
  if (busy(s, "probe")) throw new GameError("A probe is already being built.");
  const cost = probeCost(type, s.tech);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  const n = s.probes.length + 1;
  s.queues.push({ id: uid(s, "q"), kind: "probe", target: probeName(s, type, n), targetLevel: 1, startedAt: now, finishesAt: now + probeSeconds(type, s.tech) * 1000, probeType: type });
  return s;
}

/** The docked probe a quick launch uses: a Surveyor if there is one. */
export function defaultProbe(probes: Probe[]) {
  const docked = probes.filter((p) => p.status === "docked");
  return docked.find((p) => (p.type ?? "surveyor") === "surveyor") ?? docked[0];
}

export function launchMission(
  save: Save, kind: MissionKind, targetId: string, now: number,
  seed = Math.floor(Math.random() * 2 ** 31), opts: { probeId?: string; risk?: Risk } = {},
): Save {
  const s = advance(save, now);
  const check = checkLaunch(kind, targetId, s.knowledge, s.tech, s.createdAt, now);
  if ("error" in check) throw new GameError(check.error);
  if (s.missions.some((m) => !m.resolved && m.targetId === targetId)) throw new GameError("A probe is already on its way there.");
  const probe = opts.probeId ? s.probes.find((p) => p.id === opts.probeId && p.status === "docked") : defaultProbe(s.probes);
  if (!probe) throw new GameError("No probe is docked. Wait for one to return or build another.");
  const risk = opts.risk ?? "normal";
  const minutes = missionMinutes(kind, jumps(s.planet.systemId, check.systemId), {
    optics: s.tech.survey_optics ?? 0, strength: check.strength, storm: stormActive(check.systemId, s.createdAt, now),
    factor: missionFactor(probe.type, risk, s.tech),
  });
  probe.status = "in_flight";
  s.missions.unshift({ id: uid(s, "m"), kind, targetId, systemId: check.systemId, probeId: probe.id, seed, launchedAt: now, arrivesAt: now + minutes * 60_000, resolved: false, probeType: probe.type ?? "surveyor", risk });
  s.missions = s.missions.slice(0, 80);
  return s;
}

/** What a choice yields for a discovery's base reward (2.1). */
export function choiceReward(reward: Cost, choice: Choice, tech: Record<string, number>): Cost {
  const m = reward.metals ?? 0, n = reward.minerals ?? 0, d = reward.data ?? 0;
  if (choice === "study") return { data: Math.round(d * 1.5 + (m + n) / 5) };
  if (choice === "harvest") {
    const f = tech.extraction_protocols ? 1.3 : 1;
    return { metals: Math.round((m * 1.6 + d * 1.5) * f), minerals: Math.round((n * 1.6 + d * 1.5) * f) };
  }
  const f = tech.resonance ? 1.5 : 1;
  return { metals: Math.round(m * f), minerals: Math.round(n * f), data: Math.round((d + 60) * f) };
}

export function chooseDiscovery(save: Save, discoveryId: string, choice: Choice, now: number): Save {
  const s = advance(save, now);
  const i = s.pendingChoices.findIndex((p) => p.discoveryId === discoveryId);
  if (i < 0) throw new GameError("That decision has already been made.");
  const p = s.pendingChoices[i];
  s.pendingChoices.splice(i, 1);
  s.choices[discoveryId] = choice;
  const got = choiceReward(p.reward, choice, s.tech);
  const d = discoveryById(discoveryId);
  if (choice === "preserve") {
    s.preserved.push({ discoveryId, reward: got, returnsAt: now + PRESERVE_HOURS * (s.tech.resonance ? 0.5 : 1) * H, done: false });
    log(s, "system", `You left ${d?.title ?? "the site"} untouched.`, now);
  } else {
    s.stock = add(s.stock, got);
    log(s, "system", `${d?.title ?? "The site"}: ${choice === "study" ? "studied" : "harvested"}.`, now);
  }
  const m = s.missions.find((x) => x.id === p.missionId);
  if (m?.result) { m.result.choice = choice; m.result.reward = choice === "preserve" ? {} : got; }
  checkObjectives(s, now);
  return s;
}

/** Mark discovery reports as seen (the discovery moment, 1.2). */
export function ackReveal(save: Save, missionId: string, now: number): Save {
  const s = advance(save, now);
  s.reveal = s.reveal.filter((id) => id !== missionId);
  return s;
}

export function answerEvent(save: Save, option: number, now: number): Save {
  const s = advance(save, now);
  const p = s.event.pending;
  if (!p) throw new GameError("That moment has passed.");
  const def = CHOICE_EVENTS.find((d) => d.id === p.defId)!;
  const opt = def.options[option];
  if (!opt) throw new GameError("Unknown option.");
  if (opt.cost && !canPay(s.stock, opt.cost)) throw new GameError("Not enough resources.");
  if (opt.effects.some((e) => e.kind === "research") && !s.queues.some((q) => q.kind === "research" && q.finishesAt > now)) throw new GameError("No research is running.");
  if (opt.effects.some((e) => e.kind === "missions") && !s.missions.some((m) => !m.resolved)) throw new GameError("No probes are in flight.");
  resolveEvent(s, option, now);
  checkObjectives(s, now);
  return s;
}

export function chooseSpec(save: Save, spec: SpecId, now: number): Save {
  const s = advance(save, now);
  if (!SPECS.some((x) => x.id === spec)) throw new GameError("Unknown specialisation.");
  if (Object.keys(s.tech).some((k) => k.startsWith("spec_"))) throw new GameError("Your planet already has a specialisation.");
  if (totalLevels(s.levels) < SPEC_UNLOCK_LEVELS) throw new GameError(`Needs ${SPEC_UNLOCK_LEVELS} building levels in total.`);
  s.tech = { ...s.tech, [`spec_${spec}`]: 1 };
  log(s, "system", `${s.planet.name} is now a${spec === "observatory" ? "n" : ""} ${SPECS.find((x) => x.id === spec)!.name}.`, now);
  checkObjectives(s, now);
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

const TIERS: [string, number][] = [["Archivist", 0.8], ["Cartographer", 0.5], ["Surveyor", 0.25], ["Drifter", 0]];
export const titleFor = (share: number) => TIERS.find(([, at]) => share >= at)![0];

function locationOf(kind: string, targetId: string) {
  if (kind === "scan") return systemById(targetId)?.name ?? targetId;
  if (kind === "survey") { const p = planetById(targetId); return p ? `${systemById(p.systemId)?.name} · ${p.name}` : targetId; }
  const sg = signalById(targetId); return sg ? `${systemById(sg.systemId)?.name} · signal` : targetId;
}

/** Where a discovery is, and what kind of body (for drawing it). */
function siteOf(discoveryId: string) {
  const p = PLANETS.find((x) => x.discovery === discoveryId);
  if (p) return { systemId: p.systemId, location: `${systemById(p.systemId)?.name} · ${p.name}`, art: p.kind, artId: p.id };
  const sg = SIGNALS.find((x) => x.discovery === discoveryId);
  if (sg) return { systemId: sg.systemId, location: `${systemById(sg.systemId)?.name} · signal`, art: "signal", artId: sg.id };
  return { systemId: "", location: "", art: "signal", artId: discoveryId };
}

function journey(s: Save) {
  const counts = { study: 0, harvest: 0, preserve: 0 };
  for (const c of Object.values(s.choices)) if (c !== "auto") counts[c]++;
  const total = counts.study + counts.harvest + counts.preserve;
  const top = (Object.entries(counts) as [Choice, number][]).sort((a, b) => b[1] - a[1]);
  const key: Choice | "balanced" = total === 0 || top[0][1] === top[1][1] ? "balanced" : top[0][0];
  return {
    ...JOURNEY_TITLES[key], counts,
    days: Math.max(1, Math.ceil(((s.completedAt ?? s.stockAt) - s.createdAt) / DAY)),
    discoveries: s.discoveries.length, total: DISCOVERIES.length,
    fragments: s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length,
    systems: s.firstScans.length + 1,
    probesLost: s.probes.filter((p) => p.status === "lost").length,
    traces: s.traces.length, events: s.event.seen.length,
  };
}

/** Everything a screen needs, derived from the save. Only what the player knows is included. */
export function view(s: Save, now: number) {
  const st = (type: "system" | "planet" | "signal", id: string) => s.knowledge[kkey(type, id)];
  const share = s.discoveries.length / DISCOVERIES.length;
  const ch = CHAPTERS[s.chapter];
  const ev = s.event.pending && CHOICE_EVENTS.find((d) => d.id === s.event.pending!.defId);
  const discoveryView = (id: string) => {
    const def = discoveryById(id)!;
    const site = siteOf(id);
    return { id, title: def.title, body: def.body, kind: def.kind, fragment: def.fragment, decoded: def.decoded && (s.tech.xenolinguistics ?? 0) >= 1 ? def.decoded : undefined, ...site };
  };
  return {
    now,
    me: { alias: s.alias, bio: s.bio, title: titleFor(share), joined: s.createdAt, origin: originById(s.origin) ?? null },
    planet: { ...s.planet, systemName: systemById(s.planet.systemId)?.name ?? "" },
    stock: s.stock, stockAt: s.stockAt, levels: s.levels, tech: s.tech,
    spec: SPECS.find((x) => s.tech[`spec_${x.id}`]) ?? null,
    queues: s.queues,
    probes: s.probes.filter((p) => p.status !== "lost").map((p) => ({ ...p, type: p.type ?? "surveyor" })),
    probesLost: s.probes.filter((p) => p.status === "lost").length,
    missions: s.missions.filter((m) => !m.resolved).map((m) => ({
      id: m.id, kind: m.kind, targetId: m.targetId, label: locationOf(m.kind, m.targetId), systemId: m.systemId,
      probe: s.probes.find((p) => p.id === m.probeId)?.name ?? "probe", launchedAt: m.launchedAt, arrivesAt: m.arrivesAt, risk: m.risk ?? "normal",
    })),
    reports: s.missions.filter((m) => m.resolved && m.result).map((m) => ({
      id: m.id, kind: m.kind, ...m.result!, at: m.arrivesAt, location: locationOf(m.kind, m.targetId),
      pending: !!m.result!.discoveryId && s.pendingChoices.some((p) => p.missionId === m.id),
    })),
    map: {
      systems: SYSTEMS.filter((x) => x.region !== "hidden" || st("system", x.id)).map((x) => ({
        id: x.id, name: x.name, x: x.x, y: x.y, star: x.star, region: x.region, state: (st("system", x.id) ?? "unknown") as Knowledge | "unknown",
        storm: stormActive(x.id, s.createdAt, now),
      })),
      lanes: LANES.filter(([a, b]) => (systemById(a)?.region !== "hidden" || st("system", a)) && (systemById(b)?.region !== "hidden" || st("system", b))),
      planets: [
        ...PLANETS.filter((p) => st("planet", p.id)).map((p) => ({ id: p.id, systemId: p.systemId, name: p.name, kind: p.kind, state: st("planet", p.id)!, home: false, choice: s.choices[p.discovery] })),
        { id: "home", systemId: s.planet.systemId, name: s.planet.name, kind: "Your home world", state: "surveyed" as Knowledge, home: true, choice: undefined },
      ],
      signals: SIGNALS.filter((x) => st("signal", x.id) && (st("signal", x.id) === "surveyed" || signalActive(x, s.createdAt, now))).map((x) => ({
        id: x.id, systemId: x.systemId, label: x.label, strength: x.strength, state: st("signal", x.id)!,
        fading: x.untilDay !== undefined && (now - s.createdAt) / DAY > x.untilDay - 2,
        endsAt: x.untilDay !== undefined ? s.createdAt + x.untilDay * DAY : null,
      })),
    },
    homeSystem: s.planet.systemId,
    universeDay: Math.floor((now - s.createdAt) / DAY) + 1,
    log: s.log,
    journal: s.discoveries.map((d) => {
      const def = discoveryById(d.id);
      return { discoveryId: d.id, title: def?.title ?? d.id, at: d.at, location: siteOf(d.id).location, fragment: def?.fragment, choice: s.choices[d.id] };
    }).reverse(),
    fragmentsFound: s.discoveries.filter((d) => discoveryById(d.id)?.fragment).length,
    totalDiscoveries: DISCOVERIES.length,
    codexShare: share,
    lastVisit: s.lastVisit,
    // v2
    chapter: ch ? {
      index: s.chapter, title: ch.title, intro: ch.intro,
      objectives: ch.objectives.map((o) => ({ id: o.id, text: o.text, hint: o.hint, reward: o.reward, done: s.objectivesDone.includes(o.id) })),
    } : null,
    chapters: CHAPTERS.length,
    objectivesDone: s.objectivesDone.length,
    objectivesTotal: ALL_OBJECTIVES.length,
    pendingChoices: s.pendingChoices.map((p) => ({ ...discoveryView(p.discoveryId), missionId: p.missionId, reward: p.reward })),
    reveal: s.reveal.map((id) => s.missions.find((m) => m.id === id)).filter((m): m is Mission => !!m?.result).map((m) => ({
      missionId: m.id, title: m.result!.title, body: m.result!.body, decoded: m.result!.decoded, failed: !!m.result!.failed, probeLost: m.result!.probeLost,
      reward: m.result!.reward, location: locationOf(m.kind, m.targetId),
      discovery: m.result!.discoveryId ? discoveryView(m.result!.discoveryId) : null,
      pending: s.pendingChoices.find((p) => p.missionId === m.id) ?? null,
    })),
    preserved: s.preserved.filter((p) => !p.done).map((p) => ({ ...p, title: discoveryById(p.discoveryId)?.title ?? p.discoveryId })),
    pendingEvent: ev && s.event.pending ? { ...ev, at: s.event.pending.at, expiresAt: s.event.pending.expiresAt } : null,
    codex: DISCOVERIES.map((d) => {
      const found = s.discoveries.find((x) => x.id === d.id);
      const site = siteOf(d.id);
      const knownSite = site.systemId && (st("system", site.systemId) === "scanned" || st("system", site.systemId) === "surveyed");
      return found
        ? { ...discoveryView(d.id), found: true as const, at: found.at, choice: s.choices[d.id] }
        : { id: d.id, kind: d.kind, fragment: d.fragment, found: false as const, location: knownSite ? site.location : "", art: site.art, artId: site.artId };
    }),
    traces: TRACES.filter((t) => s.traces.includes(t.id)),
    tracesTotal: TRACES.length,
    completed: s.completedAt,
    journey: journey(s),
  };
}

export type View = ReturnType<typeof view>;

/** Next moment something happens (for the UI clock to refresh at). */
export function nextEventAt(s: Save) {
  const times = [...s.queues.map((q) => q.finishesAt), ...s.missions.filter((m) => !m.resolved).map((m) => m.arrivesAt),
    ...WORLD_EVENTS.filter((e) => !s.firedEvents.includes(e.id)).map((e) => s.createdAt + e.day * DAY),
    ...(s.preserved ?? []).filter((p) => !p.done).map((p) => p.returnsAt)];
  if (s.event) times.push(nextEventTime(s));
  if (s.event?.pending) times.push(s.event.pending.expiresAt);
  return times.length ? Math.min(...times) : Infinity;
}

export function isSave(x: unknown): x is Save {
  const s = x as Save;
  return !!s && typeof s === "object" && (s.version === 1 || s.version === SAVE_VERSION) && typeof s.alias === "string" && !!s.stock && !!s.levels && Array.isArray(s.missions);
}

export { ORIGINS };
