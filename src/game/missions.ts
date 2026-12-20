// Exploration rules: mission durations, launch validity and deterministic outcomes. Pure, no I/O.

import { LANES, PLANETS, SIGNALS, WORLD_EVENTS, discoveryById, planetById, signalById, systemById, type SignalDef } from "./content";
import { failChance, probeType, type Cost, type ProbeType, type Risk } from "./config";
import { missionMinutes, routeOn, type MissionKind } from "./map";

export type { MissionKind };
export type Knowledge = "detected" | "scanned" | "surveyed";
export type KnowledgeMap = Record<string, Knowledge>; // key: `${type}:${id}`

export const kkey = (type: "system" | "planet" | "signal", id: string) => `${type}:${id}`;
const DAY = 86_400_000;

export function route(from: string, to: string): string[] {
  return routeOn(LANES, from, to);
}

export const jumps = (from: string, to: string) => Math.max(0, route(from, to).length - 1);

export const neighbours = (id: string) =>
  LANES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

export function signalActive(sig: SignalDef, universeStart: number, at: number) {
  const day = (at - universeStart) / DAY;
  return day >= (sig.fromDay ?? 0) && (sig.untilDay === undefined || day < sig.untilDay);
}

export function stormActive(systemId: string, universeStart: number, at: number) {
  return WORLD_EVENTS.some((e) => e.storm?.systemId === systemId && at >= universeStart + e.day * DAY && at < universeStart + e.day * DAY + e.storm.hours * 3_600_000);
}

export { missionMinutes };

export interface Target {
  kind: MissionKind;
  targetType: "system" | "planet" | "signal";
  targetId: string;
  systemId: string;
  label: string;
  strength: number;
}

/** Validates a launch against the player's knowledge. Returns the target or an error message. */
export function checkLaunch(
  kind: MissionKind, targetId: string, k: KnowledgeMap, tech: Record<string, number>, universeStart: number, now: number,
): Target | { error: string } {
  if (kind === "scan") {
    const sys = systemById(targetId);
    if (!sys) return { error: "Unknown system." };
    if (k[kkey("system", targetId)] !== "detected") return { error: "You can only scan systems you have detected and not yet scanned." };
    return { kind, targetType: "system", targetId, systemId: targetId, label: sys.name, strength: 1 };
  }
  if (kind === "survey") {
    const p = planetById(targetId);
    if (!p) return { error: "Unknown planet." };
    if (k[kkey("planet", targetId)] !== "scanned") return { error: "Scan the system first, and survey each planet once." };
    return { kind, targetType: "planet", targetId, systemId: p.systemId, label: p.name, strength: 1 };
  }
  const s = signalById(targetId);
  if (!s) return { error: "Unknown signal." };
  if (k[kkey("signal", targetId)] !== "detected") return { error: "You have not detected this signal, or already investigated it." };
  if (!signalActive(s, universeStart, now)) return { error: "The signal has gone silent." };
  if ((tech.signal_analysis ?? 0) < s.strength) return { error: `Needs Signal Analysis ${s.strength}.` };
  return { kind, targetType: "signal", targetId, systemId: s.systemId, label: s.label, strength: s.strength };
}

export interface Outcome {
  knowledge: { type: "system" | "planet" | "signal"; id: string; state: Knowledge }[];
  discoveryId?: string;
  reward: Cost;
  probeLost: boolean;
  /** The probe was lost on a risky run and found nothing; the target can be tried again. */
  failed?: boolean;
  report: { title: string; body: string; decoded?: string; reward: Cost; probeLost: boolean };
}

/** Small deterministic PRNG so a mission's outcome is fixed at launch (refreshing can't reroll). */
export function rand(seed: number) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const vary = (c: Cost, seed: number, mult = 1): Cost => {
  const f = (0.85 + rand(seed) * 0.3) * mult;
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round((v ?? 0) * f)])) as Cost;
};

export function resolve(
  m: { kind: MissionKind; targetId: string; systemId: string; seed: number; arrivesAt: number },
  ctx: { tech: Record<string, number>; knowledge: KnowledgeMap; universeStart: number; meridianRevealed: boolean; epilogue?: boolean; probeType?: ProbeType; risk?: Risk; rewardMult?: number },
): Outcome {
  const pt = probeType(ctx.probeType);
  const mult = pt.reward * (ctx.rewardMult ?? 1);
  if (rand(m.seed ^ 0x5bd1e995) < failChance(ctx.probeType, ctx.risk, ctx.tech)) {
    const where = m.kind === "scan" ? systemById(m.targetId)?.name : m.kind === "survey" ? planetById(m.targetId)?.name : signalById(m.targetId)?.label;
    const reward = { data: 10 };
    return {
      knowledge: [], reward, probeLost: true, failed: true,
      report: { title: "Probe lost", body: `The bold approach to ${where ?? "the target"} did not work out. The probe went silent halfway there. Its last packet held a little telemetry, nothing more. You can try again.`, reward, probeLost: true },
    };
  }
  if (m.kind === "scan") {
    const sys = systemById(m.targetId)!;
    const kn: Outcome["knowledge"] = [{ type: "system", id: sys.id, state: "scanned" }];
    const planets = PLANETS.filter((p) => p.systemId === sys.id);
    for (const p of planets) if (!ctx.knowledge[kkey("planet", p.id)]) kn.push({ type: "planet", id: p.id, state: "scanned" });
    const signals = SIGNALS.filter((s) => s.systemId === sys.id && signalActive(s, ctx.universeStart, m.arrivesAt));
    for (const s of signals) if (!ctx.knowledge[kkey("signal", s.id)]) kn.push({ type: "signal", id: s.id, state: "detected" });
    for (const n of neighbours(sys.id)) {
      if (systemById(n)?.region === "hidden" && !ctx.meridianRevealed) continue;
      if (systemById(n)?.region === "beyond" && !ctx.epilogue) continue;
      if (!ctx.knowledge[kkey("system", n)]) kn.push({ type: "system", id: n, state: "detected" });
    }
    const reward = vary({ data: 25 + 5 * planets.length }, m.seed, mult);
    const parts = [`${planets.length} bod${planets.length === 1 ? "y" : "ies"} of interest`];
    if (signals.length) parts.push(`${signals.length} unknown signal${signals.length === 1 ? "" : "s"}`);
    return {
      knowledge: kn, reward, probeLost: false,
      report: { title: `${sys.name} scanned`, body: `Your probe mapped ${sys.name}: ${parts.join(" and ")}. Neighbouring lanes are now on your charts.`, reward, probeLost: false },
    };
  }

  const isSurvey = m.kind === "survey";
  const discoveryId = isSurvey ? planetById(m.targetId)!.discovery : signalById(m.targetId)!.discovery;
  const d = discoveryById(discoveryId)!;
  const lost = !!d.hazard && (ctx.tech.probe_shielding ?? 0) < 1 && !pt.hazardProof;
  const reward = vary(d.reward, m.seed, mult);
  const decoded = d.decoded && (ctx.tech.xenolinguistics ?? 0) >= 1 ? d.decoded : d.fragment ? "A fragment of something larger. Xenolinguistics could decode it." : undefined;
  return {
    knowledge: [{ type: isSurvey ? "planet" : "signal", id: m.targetId, state: "surveyed" }],
    discoveryId, reward, probeLost: lost,
    report: {
      title: d.title,
      body: lost ? `${d.body} The probe did not survive. Probe Shielding or a Lander would have protected it.` : d.body,
      decoded, reward, probeLost: lost,
    },
  };
}
