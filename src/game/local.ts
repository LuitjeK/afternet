// Singleplayer engine. The whole universe is one JSON save; every function is pure:
// (save, game time) → new save. Storage and the clock live elsewhere (src/game/storage.ts).

import {
  ALL_TECHS, BUILDINGS, ORIGINS, RANKS, SPECS, SPEC_UNLOCK_LEVELS, START_STOCK, TRADE_MIN, buildingCost, buildingSeconds, hourlyRates, maxLevel, missionFactor,
  originById, probeCost, probeSeconds, probeSlots, rankIndex, techCost, techSeconds, totalLevels, tradeRatio,
  type Cost, type Levels, type OriginId, type ProbeType, type Risk, type SpecId, type Stock,
} from "./config";
import { canPay, pay, settle, type Amounts, type Job } from "./economy";
import { checkLaunch, jumps, kkey, missionMinutes, neighbours, rand, resolve, signalActive, stormActive, type Knowledge, type KnowledgeMap, type MissionKind } from "./missions";
import { DISCOVERIES, FRAGMENTS_TO_REVEAL, HOME_SLOTS, LANES, PLANETS, SIGNALS, SYSTEMS, TRACES, WORLD_EVENTS, discoveryById, isSecret, planetById, signalById, systemById, traceForSystem, type DiscoveryDef } from "./content";
import {
  ALL_OBJECTIVES, CHAPTERS, CHOICE_ECHOES, CHOICE_EVENTS, CONTRACTS, ENDINGS, ENDING_LINES, EPILOGUE, EVENT_EXPIRE_HOURS, EVENT_FIRST_HOURS, EVENT_MIN_HOURS, EVENT_SPREAD_HOURS,
  FRAGMENT_HINTS, JOURNEY_TITLES, PRESERVE_ECHOES, PRESERVE_HOURS, type Choice, type Effect, type Ending, type Facts,
} from "./story";

export const SAVE_VERSION = 3;
/** The Relay is open for 12 hours, then closed for 12, from the moment you listened (D2). */
export const RELAY_OPEN_H = 12;
export const RELAY_CYCLE_H = 24;
export const LISTEN_PROBES = 3;
export const BEACON_STAGE = 3;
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
/** Full-screen moments waiting to be shown: a new chapter (D1), a planet rank (A2) or the ending (D3). */
export interface Moment { kind: "chapter" | "rank" | "ending"; n: number; at: number }
export interface Sample { at: number; metals: number; minerals: number; data: number }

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
  // v3
  moments: Moment[];
  rank: number;
  contractsDone: string[];
  traded: number;
  tuned: number[];
  history: Sample[];
  listenedAt: number | null;
  pendingEnding: boolean;
  ending: Ending | null;
  finishedAt: number | null;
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
    moments: [], rank: 0, contractsDone: [], traded: 0, tuned: [], history: [], listenedAt: null, pendingEnding: false, ending: null, finishedAt: null,
  };
  (origin?.probes ?? ["surveyor"]).forEach((type, i) => s.probes.push({ id: uid(s, "p"), name: probeName(s, type, i + 1), status: "docked", type }));
  learn(s, "system", home.systemId, "scanned");
  for (const p of PLANETS.filter((p) => p.systemId === home.systemId)) learn(s, "planet", p.id, "scanned");
  for (const n of neighbours(home.systemId)) if (!isSecret(systemById(n)?.region)) learn(s, "system", n, "detected");
  s.rank = rankIndex(s.levels);
  sample(s, now);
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
  if (s.version < 2) migrateV2(s);
  if (s.version < 3) migrateV3(s);
  s.version = SAVE_VERSION;
  return s;
}

function migrateV2(s: Save) {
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
}

function migrateV3(s: Save) {
  for (const b of BUILDINGS) s.levels[b.id] = s.levels[b.id] ?? 0;
  s.moments = []; s.rank = rankIndex(s.levels); s.contractsDone = []; s.traded = 0; s.tuned = []; s.history = [];
  s.ending = null; s.finishedAt = null; s.listenedAt = null; s.pendingEnding = false;
  // Landed on the Relay before endings existed: skip the new steps before it and ask the final question.
  if (s.discoveries.some((d) => d.id === "d-relay")) {
    s.listenedAt = s.completedAt ?? s.stockAt;
    s.objectivesDone = [...new Set([...s.objectivesDone, "o-meridian", "o-beacon", "o-listen", "o-relay"])];
    s.chapter = Math.min(s.chapter, 3);
    s.pendingEnding = true;
  }
  s.completedAt = null;
  sample(s, s.stockAt);
}

function sample(s: Save, at: number) {
  const r = hourlyRates(s.levels, s.tech);
  const last = s.history[s.history.length - 1];
  if (last && last.metals === r.metals && last.minerals === r.minerals && last.data === r.data) return;
  s.history.push({ at, metals: r.metals, minerals: r.minerals, data: r.data });
  if (s.history.length > 240) s.history.splice(1, 1);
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
    if (job.kind === "building" && job.target === "relay_beacon") log(s, "event", `The Relay Beacon reached stage ${job.targetLevel}. ${job.targetLevel >= 5 ? "It is finished, and it is the tallest thing you have ever built." : "You can see it from orbit now."}`, job.finishesAt);
  }
  if (completed.length) {
    sample(s, at);
    const r = rankIndex(s.levels);
    if (r > s.rank) {
      s.rank = r;
      s.moments.push({ kind: "rank", n: r, at });
      log(s, "objective", `${s.planet.name} is now a ${RANKS[r].name}. ${RANKS[r].line}`, at);
    }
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

function resolveListen(s: Save, m: Mission) {
  m.resolved = true;
  const probe = s.probes.find((p) => p.id === m.probeId);
  if (probe) probe.status = "docked";
  const left = s.missions.filter((x) => x.kind === "listen" && !x.resolved).length;
  const body = "Three probes, three angles, one moment. For eleven seconds they heard the Relay clearly: a door, opening and closing, once a day. It is open now.";
  m.result = { title: "Listening at Null Meridian", body, reward: {}, probeLost: false, isFirst: left === 0 };
  if (left > 0 || s.listenedAt) return;
  s.listenedAt = m.arrivesAt;
  learn(s, "planet", "meridian-1", "scanned");
  s.reveal.push(m.id);
  log(s, "event", `The Relay has opened. It stays open for ${RELAY_OPEN_H} hours, then closes for ${RELAY_CYCLE_H - RELAY_OPEN_H}. Land while you can.`, m.arrivesAt);
}

/** Text of a discovery, with the epilogue variant for your ending (F2). */
const bodyOf = (d: DiscoveryDef, s: Pick<Save, "ending">) => (s.ending && d.byEnding?.[s.ending]) ?? d.body;

function resolveMission(s: Save, m: Mission) {
  if (m.resolved) return;
  if (m.kind === "listen") return resolveListen(s, m);
  m.resolved = true;
  const deep = s.levels.deep_array ?? 0;
  const out = resolve({ kind: m.kind, targetId: m.targetId, systemId: m.systemId, seed: m.seed, arrivesAt: m.arrivesAt }, {
    tech: s.tech, knowledge: s.knowledge, universeStart: s.createdAt, meridianRevealed: !!s.meridianAt, epilogue: !!s.ending,
    probeType: m.probeType, risk: m.risk, rewardMult: (s.tech.patient_orbit ? 1.25 : 1) * (m.kind === "investigate" ? 1 + 0.1 * deep : 1),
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
  if (d?.byEnding && !out.probeLost) out.report.body = bodyOf(d, s);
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
    if (d.id === "d-relay" && !s.ending) {
      s.pendingEnding = true;
      log(s, "event", "The Relay has heard you. It is waiting for you to say something.", m.arrivesAt);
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
    listened: !!s.listenedAt,
    ending: !!s.ending,
    beyondScans: SYSTEMS.filter((x) => x.region === "beyond" && s.firstScans.includes(x.id)).length,
    beyondDiscoveries: s.discoveries.filter((d) => systemById(siteOf(d.id).systemId)?.region === "beyond").length,
    lastHeard: s.discoveries.some((d) => d.id === "d-last"),
    renamed: s.planet.renamed,
    settledScanned: ["ostra", "pell"].filter((id) => s.firstScans.includes(id)).length,
    coldSurveyed: PLANETS.filter((p) => /frozen|ice|cold/i.test(p.kind) && s.discoveries.some((d) => d.id === p.discovery)).length,
    traded: s.traded ?? 0,
    preserved: Object.values(s.choices).filter((c) => c === "preserve").length,
    hazardsSurvived: s.missions.filter((m) => m.result?.discoveryId && discoveryById(m.result.discoveryId)?.hazard && !m.result.probeLost).length,
    tunedByHand: (s.tuned ?? []).length,
    frontierScanned: SYSTEMS.filter((x) => x.region === "frontier" && s.firstScans.includes(x.id)).length,
    frontierTotal: SYSTEMS.filter((x) => x.region === "frontier").length,
  };
}

function dominantChoice(s: Save): Choice | "balanced" {
  const counts = { study: 0, harvest: 0, preserve: 0 };
  for (const c of Object.values(s.choices)) if (c !== "auto") counts[c]++;
  const total = counts.study + counts.harvest + counts.preserve;
  const top = (Object.entries(counts) as [Choice, number][]).sort((a, b) => b[1] - a[1]);
  return total === 0 || top[0][1] === top[1][1] ? "balanced" : top[0][0];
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
    checkContracts(s, f, at);
    if (!ch.objectives.every((o) => s.objectivesDone.includes(o.id))) return;
    s.chapter++;
    const next = CHAPTERS[s.chapter];
    if (next) {
      s.moments.push({ kind: "chapter", n: s.chapter, at });
      log(s, "objective", `${next.title}. ${next.intro}`, at);
      const dom = dominantChoice(s);
      if (dom !== "balanced" && Object.keys(s.choices).length >= 3) log(s, "event", CHOICE_ECHOES[dom], at);
    } else if (!s.finishedAt) {
      s.finishedAt = at;
      log(s, "event", "The last voice has spoken. Your journey report is ready in the Codex.", at);
    }
  }
}

function checkContracts(s: Save, f: Facts, at: number) {
  for (const k of CONTRACTS) {
    if (k.chapter > s.chapter || s.contractsDone.includes(k.id) || !k.done(f)) continue;
    s.contractsDone.push(k.id);
    s.stock = add(s.stock, k.reward);
    log(s, "objective", `Contract complete: ${k.text}. New badge: ${k.badge}.`, at);
  }
}

// ---------- player actions (call advance() first; each returns a new save or throws GameError) ----------

const busy = (s: Save, kind: QueueItem["kind"]) => s.queues.some((q) => q.kind === kind);

export function upgradeBuilding(save: Save, id: string, now: number): Save {
  const s = advance(save, now);
  const def = BUILDINGS.find((b) => b.id === id);
  if (!def) throw new GameError("Unknown building.");
  const target = (s.levels[def.id] ?? 0) + 1;
  if (target > maxLevel(def)) throw new GameError("Already at maximum level.");
  if ((def.unlockChapter ?? 0) > s.chapter) throw new GameError(`Opens in ${CHAPTERS[def.unlockChapter!].title.split(" · ")[0]}.`);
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
  s.queues.push({ id: uid(s, "q"), kind: "research", target: id, targetLevel: target, startedAt: now, finishesAt: now + techSeconds(def, target, s.levels) * 1000 });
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
  if (targetId === "meridian-1" && !s.discoveries.some((d) => d.id === "d-relay")) {
    const w = relayWindow(s, now);
    if (!w.open) throw new GameError(w.opensAt ? `The Relay is closed. It opens again in ${Math.ceil((w.opensAt - now) / H)} h.` : "The Relay is sealed. Listen with three probes first.");
  }
  const risk = opts.risk ?? "normal";
  const minutes = missionMinutes(kind, jumps(s.planet.systemId, check.systemId), {
    optics: s.tech.survey_optics ?? 0, strength: check.strength, storm: stormActive(check.systemId, s.createdAt, now),
    factor: missionFactor(probe.type, risk, s.tech) * signalFactor(kind, s.levels),
  });
  probe.status = "in_flight";
  s.missions.unshift({ id: uid(s, "m"), kind, targetId, systemId: check.systemId, probeId: probe.id, seed, launchedAt: now, arrivesAt: now + minutes * 60_000, resolved: false, probeType: probe.type ?? "surveyor", risk });
  s.missions = s.missions.slice(0, 80);
  return s;
}

/** Deep Array (A5): signal missions 8% faster per level. */
export const signalFactor = (kind: MissionKind, levels: Partial<Levels>) => (kind === "investigate" ? 1 - 0.08 * (levels.deep_array ?? 0) : 1);

/** Is the Relay open now, and until / from when (D2)? */
export function relayWindow(s: Pick<Save, "listenedAt">, now: number): { open: boolean; closesAt: number | null; opensAt: number | null } {
  if (!s.listenedAt || now < s.listenedAt) return { open: false, closesAt: null, opensAt: null };
  const cycle = RELAY_CYCLE_H * H, open = RELAY_OPEN_H * H;
  const into = (now - s.listenedAt) % cycle;
  const start = now - into;
  return into < open ? { open: true, closesAt: start + open, opensAt: null } : { open: false, closesAt: null, opensAt: start + cycle };
}

/** Send three docked probes to Null Meridian together (D2). */
export function listen(save: Save, now: number): Save {
  const s = advance(save, now);
  if (s.listenedAt) throw new GameError("You have already heard the Relay.");
  const k = s.knowledge[kkey("system", "meridian")];
  if (k !== "scanned" && k !== "surveyed") throw new GameError("Scan Null Meridian first.");
  if ((s.levels.relay_beacon ?? 0) < BEACON_STAGE) throw new GameError(`The Relay Beacon must reach stage ${BEACON_STAGE} to carry your voice.`);
  if (s.missions.some((m) => m.kind === "listen" && !m.resolved)) throw new GameError("Your probes are already listening.");
  const docked = s.probes.filter((p) => p.status === "docked");
  if (docked.length < LISTEN_PROBES) throw new GameError(`You need ${LISTEN_PROBES} docked probes. ${docked.length} are home.`);
  const minutes = missionMinutes("listen", jumps(s.planet.systemId, "meridian"), { optics: s.tech.survey_optics ?? 0, factor: s.tech.spec_observatory ? 0.85 : 1 });
  docked.slice(0, LISTEN_PROBES).forEach((p, i) => {
    p.status = "in_flight";
    s.missions.unshift({ id: uid(s, "m"), kind: "listen", targetId: `listen-${i + 1}`, systemId: "meridian", probeId: p.id, seed: i, launchedAt: now, arrivesAt: now + minutes * 60_000, resolved: false, probeType: p.type ?? "surveyor", risk: "careful" });
  });
  log(s, "system", "Three probes are on their way to Null Meridian, to listen together.", now);
  return s;
}

/** Answer the Relay (D3). Opens the epilogue (F2). */
export function chooseEnding(save: Save, ending: Ending, now: number): Save {
  const s = advance(save, now);
  if (!s.pendingEnding || s.ending) throw new GameError("There is nothing to answer yet.");
  if (!ENDINGS[ending]) throw new GameError("Unknown answer.");
  s.ending = ending;
  s.pendingEnding = false;
  s.completedAt = now;
  s.moments.push({ kind: "ending", n: 0, at: now });
  log(s, "event", `${ENDINGS[ending].title}. ${ENDINGS[ending].text}`, now);
  for (const n of neighbours("meridian")) if (systemById(n)?.region === "beyond") learn(s, "system", n, "detected");
  checkObjectives(s, now);
  return s;
}

/** Trade Metals for Minerals at the Trade Post (E1). */
export function trade(save: Save, metals: number, now: number): Save {
  const s = advance(save, now);
  const lvl = s.levels.trade_post ?? 0;
  if (lvl < 1) throw new GameError("Build a Trade Post first.");
  const m = Math.floor(metals);
  if (m < TRADE_MIN) throw new GameError(`Trade at least ${TRADE_MIN} Metals.`);
  if (s.stock.metals < m) throw new GameError("Not enough Metals.");
  const got = Math.floor(m / tradeRatio(lvl));
  s.stock = add(s.stock, { metals: -m, minerals: got });
  s.traded = (s.traded ?? 0) + m;
  log(s, "system", `Traded ${m} Metals for ${got} Minerals.`, now);
  checkObjectives(s, now);
  return s;
}

/** A fragment tuned by hand (D4): decoded without Xenolinguistics, plus a little Data. */
export const TUNE_REWARD = 120;
export function tuneFragment(save: Save, fragment: number, now: number): Save {
  const s = advance(save, now);
  const d = DISCOVERIES.find((x) => x.fragment === fragment);
  if (!d || !s.discoveries.some((x) => x.id === d.id)) throw new GameError("You haven't found that fragment.");
  if (s.tuned.includes(fragment)) throw new GameError("Already tuned.");
  s.tuned.push(fragment);
  s.stock = add(s.stock, { data: TUNE_REWARD });
  log(s, "system", `You tuned fragment ${fragment} by hand: ${d.decoded ?? ""}`, now);
  checkObjectives(s, now);
  return s;
}

/** Mark a full-screen moment as seen. */
export function ackMoment(save: Save, now: number): Save {
  const s = advance(save, now);
  s.moments.shift();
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
  checkObjectives(s, now);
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
  if (kind === "listen") return "Null Meridian · listening";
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
  const key = dominantChoice(s);
  return {
    ...JOURNEY_TITLES[key], counts, key,
    ending: s.ending ? { ...ENDINGS[s.ending], id: s.ending, line: ENDING_LINES[key] } : null,
    badges: CONTRACTS.filter((k) => s.contractsDone.includes(k.id)).map((k) => k.badge),
    rank: RANKS[s.rank].name,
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
    const decoded = def.decoded && ((s.tech.xenolinguistics ?? 0) >= 1 || (def.fragment && s.tuned.includes(def.fragment))) ? def.decoded : undefined;
    return { id, title: def.title, body: bodyOf(def, s), kind: def.kind, fragment: def.fragment, decoded, tuned: !!def.fragment && s.tuned.includes(def.fragment), ...site };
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
      systems: SYSTEMS.filter((x) => !isSecret(x.region) || st("system", x.id)).map((x) => ({
        id: x.id, name: x.name, x: x.x, y: x.y, star: x.star, region: x.region, state: (st("system", x.id) ?? "unknown") as Knowledge | "unknown",
        storm: stormActive(x.id, s.createdAt, now),
      })),
      lanes: LANES.filter(([a, b]) => (!isSecret(systemById(a)?.region) || st("system", a)) && (!isSecret(systemById(b)?.region) || st("system", b))),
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
      objectives: ch.objectives.map((o) => ({ id: o.id, text: o.text, hint: o.hint, why: o.why, unlocks: o.unlocks, step: o.step, reward: o.reward, done: s.objectivesDone.includes(o.id) })),
    } : null,
    // v3
    story: CHAPTERS.map((c, i) => ({ short: c.short, title: c.title, epilogue: i === EPILOGUE, state: i < s.chapter ? "done" as const : i === s.chapter ? "now" as const : "later" as const,
      done: c.objectives.filter((o) => s.objectivesDone.includes(o.id)).length, total: c.objectives.length })),
    moment: (() => {
      const m = s.moments[0];
      if (!m) return null;
      if (m.kind === "rank") return { kind: "rank" as const, title: RANKS[m.n].name, line: RANKS[m.n].line, rank: m.n, next: RANKS[m.n + 1] ?? null };
      if (m.kind === "ending" && s.ending) return { kind: "ending" as const, title: ENDINGS[s.ending].title, line: `${ENDINGS[s.ending].text} ${ENDING_LINES[dominantChoice(s)]}`, ending: s.ending };
      const c = CHAPTERS[m.n];
      return c ? { kind: "chapter" as const, title: c.title, line: c.intro, scene: c.scene, news: c.news, n: m.n } : null;
    })(),
    rank: { index: s.rank, name: RANKS[s.rank].name, line: RANKS[s.rank].line, levels: totalLevels(s.levels), next: RANKS[s.rank + 1] ?? null, ranks: RANKS },
    contracts: CONTRACTS.filter((k) => k.chapter <= s.chapter).map((k) => ({ id: k.id, text: k.text, hint: k.hint, badge: k.badge, reward: k.reward, done: s.contractsDone.includes(k.id) })),
    badges: CONTRACTS.filter((k) => s.contractsDone.includes(k.id)).map((k) => ({ badge: k.badge, text: k.text })),
    compass: DISCOVERIES.filter((d) => d.fragment).sort((a, b) => a.fragment! - b.fragment!).map((d) => {
      const sig = SIGNALS.find((x) => x.discovery === d.id)!;
      const found = s.discoveries.some((x) => x.id === d.id);
      const known = !!st("signal", sig.id);
      const sysKnown = st("system", sig.systemId) === "scanned" || st("system", sig.systemId) === "surveyed";
      const active = signalActive(sig, s.createdAt, now);
      return {
        n: d.fragment!, found, id: d.id, title: found ? d.title : null, tuned: s.tuned.includes(d.fragment!),
        decoded: found && ((s.tech.xenolinguistics ?? 0) >= 1 || s.tuned.includes(d.fragment!)) ? d.decoded ?? null : null,
        hint: FRAGMENT_HINTS[d.fragment!], systemId: known || sysKnown ? sig.systemId : null, systemName: known || sysKnown ? systemById(sig.systemId)?.name ?? null : null,
        detected: known && !found, strength: sig.strength, needs: (s.tech.signal_analysis ?? 0) < sig.strength ? sig.strength : 0,
        gone: !found && !active && sig.untilDay !== undefined && (now - s.createdAt) / DAY >= sig.untilDay,
        endsAt: sig.untilDay !== undefined ? s.createdAt + sig.untilDay * DAY : null,
      };
    }),
    relay: { ...relayWindow(s, now), listened: !!s.listenedAt, listening: s.missions.some((m) => m.kind === "listen" && !m.resolved), beacon: s.levels.relay_beacon ?? 0, beaconNeeded: BEACON_STAGE, probesNeeded: LISTEN_PROBES, found: s.discoveries.some((d) => d.id === "d-relay") },
    pendingEnding: s.pendingEnding,
    ending: s.ending,
    finished: s.finishedAt,
    history: s.history,
    tradeRatio: tradeRatio(s.levels.trade_post ?? 1),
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
  return !!s && typeof s === "object" && typeof s.version === "number" && s.version >= 1 && s.version <= SAVE_VERSION && typeof s.alias === "string" && !!s.stock && !!s.levels && Array.isArray(s.missions);
}

export { ORIGINS };
