// Promises (Plan 4, 3.3): a faction asks for something, you decide whether to give your word.
// Letting an offer pass costs nothing. A promise you break is remembered.

import type { Cost, Stock } from "../config";
import { rand } from "../rand";
import { UNITS, type ShipId } from "./config";
import type { FSave } from "./engine";
import { FACTIONS, factionDef, isBetrayed, openPlanets, shiftTrust, type FactionId } from "./factions";
import { FAVOUR_TRUST } from "./neighbours";
import { planetAt } from "./sector";

const H = 3_600_000;
interface Base { id: string; /** The offer stands until then. */ until: number; /** Hours you get once you promise. */ hours: number; /** Your deadline, once you gave your word. */ due?: number; reward: Cost; /** in return for help they gave you: saying nothing costs trust */ favour?: boolean }
export type Ask = Base & (
  | { kind: "ships"; ship: ShipId; n: number }
  | { kind: "goods"; stock: Stock; n: number }
  | { kind: "scan" | "win"; coord: string }
);

export const OFFER_H = 36;
/** Each faction may ask something new every third tick, so every 36 h. */
const ASK_EVERY = 3;
export const KEPT_TRUST = 12;
export const BROKEN_TRUST = 15;
/** Word gets around. */
export const BROKEN_OTHERS = 3;

/** What keeping your word is worth to them: less for every promise you broke before. */
export const keptTrust = (s: FSave, id: FactionId) => Math.max(4, KEPT_TRUST - 3 * (s.factions?.of[id].broken ?? 0));

export function askText(s: FSave, a: Ask): string {
  if (a.kind === "ships") return `Send us ${a.n} ${UNITS[a.ship].name}s`;
  if (a.kind === "goods") return `Send us ${a.n.toLocaleString("en-US")} ${a.stock[0].toUpperCase()}${a.stock.slice(1)}`;
  const where = `${planetAt(s.seed, a.coord)!.name} (${a.coord})`;
  return a.kind === "scan" ? `Run a defence scan of ${where}` : `Beat the Remnant at ${where}`;
}

export function makeAsk(s: FSave, id: FactionId, at: number): Ask | null {
  const n = s.factions!.tick, r = (k: number) => rand(s.seed + n * 547 + k * 83 + id.length * 7);
  const lvl = (b: string) => s.levels[b] ?? 0;
  const base = { id: `p${s.nextId++}`, until: at + OFFER_H * H };
  const yard = Math.max(1, lvl("shipyard")), ore = Math.max(1, lvl("metal_extractor"));
  // Not much deeper than you have been, so a promise is never out of reach.
  const reach = Math.max(3, s.stats.farthestWin);
  const worlds = openPlanets(s, "remnant").filter((p) => p.system <= reach);
  const world = worlds[Math.floor(r(2) * worlds.length)]?.coord;
  if (id === "combine") {
    const reward = { data: 60 + 12 * ore };
    if (r(1) < 0.35) return { ...base, kind: "ships", ship: "escort", n: 2 + yard, hours: 24, reward };
    return r(1) < 0.75
      ? { ...base, kind: "goods", stock: "metals", n: 200 + 60 * ore ** 2, hours: 24, reward }
      : { ...base, kind: "goods", stock: "minerals", n: 120 + 35 * ore ** 2, hours: 24, reward };
  }
  if (id === "clans") {
    const reward = { minerals: 200 + 60 * ore };
    if (world && r(1) < 0.5) return { ...base, kind: "win", coord: world, hours: 48, reward };
    return { ...base, kind: "ships", ship: r(3) < 0.5 ? "striker" : "escort", n: 1 + yard, hours: 24, reward };
  }
  const reward = { metals: 300 + 80 * ore };
  if (world && r(1) < 0.65) return { ...base, kind: "scan", coord: world, hours: 24, reward };
  return { ...base, kind: "goods", stock: "data", n: 40 + 15 * Math.max(1, lvl("data_uplink")) ** 2, hours: 24, reward };
}

/** New requests, spread out so the three don't all call at once. */
export function askTick(s: FSave, at: number): string[] {
  const w = s.factions!;
  return FACTIONS.flatMap((f, i) => {
    if ((w.tick + i) % ASK_EVERY !== 0 || w.asks[f.id] || isBetrayed(s, f.id)) return [];
    const ask = makeAsk(s, f.id, at);
    if (!ask) return [];
    w.asks[f.id] = ask;
    return [`${f.name} asks: "${askText(s, ask)}." The offer stands for ${OFFER_H} h.`];
  });
}

/** You kept your word. Returns what to write in the log. */
export function keepPromise(s: FSave, id: FactionId): string {
  const w = s.factions!, ask = w.asks[id]!, trust = keptTrust(s, id);
  delete w.asks[id];
  shiftTrust(s, id, trust);
  w.of[id].kept = (w.of[id].kept ?? 0) + 1;
  for (const [k, n] of Object.entries(ask.reward) as [Stock, number][]) s.stock[k] += n;
  return `You kept your promise to ${factionDef(id).name}: "${askText(s, ask)}." Trust +${trust}.`;
}

/** An offer runs out, or a deadline passes. */
export function endAsk(s: FSave, id: FactionId): string | null {
  const w = s.factions!, ask = w.asks[id]!;
  delete w.asks[id];
  // They flew out for you, and you looked away.
  if (!ask.due && ask.favour) { shiftTrust(s, id, -FAVOUR_TRUST); return `${factionDef(id).name} helped you, and you left their question unanswered. Trust −${FAVOUR_TRUST}.`; }
  if (!ask.due) return null;
  w.of[id].broken = (w.of[id].broken ?? 0) + 1;
  for (const f of FACTIONS) shiftTrust(s, f.id, f.id === id ? -BROKEN_TRUST : -BROKEN_OTHERS);
  return `You broke your promise to ${factionDef(id).name}: "${askText(s, ask)}." Trust −${BROKEN_TRUST}, and word gets around.`;
}

/** Something happened at a planet: which promises does that fulfil? A win also shows them what a scan would. */
export const fulfilledBy = (s: FSave, what: "scan" | "win", coord: string): FactionId[] =>
  FACTIONS.map((f) => f.id).filter((id) => {
    const a = s.factions?.asks[id];
    return !!a?.due && "coord" in a && a.coord === coord && (a.kind === what || what === "win");
  });
