// Big moments (Plan 6, 6.2): a landing, a conquest, a loss and a new chapter fill the screen. Everything follows from
// the reports that are there anyway, so there is nothing extra to save.

import { nameOfSystem, systemOf } from "./colonies";
import { claimWaitsFor, type FSave, type Report } from "./engine";
import { ACTS, actAt } from "./season";
import { planetAt } from "./sector";

export type MomentKind = "landing" | "conquest" | "loss" | "chapter";
export interface Moment { kind: MomentKind; key: string; at: number; title: string; text: string; coord?: string; report?: Report; /** the fleet that waits for orders */ fleet?: string; act?: number }
const WEIGHT: Record<MomentKind, number> = { chapter: 3, loss: 2, conquest: 1, landing: 0 };

function ofReport(s: FSave, r: Report): Moment | null {
  const base = { key: r.id, at: r.at, coord: r.coord, report: r }, name = r.coord ? planetAt(s.seed, r.coord)?.name ?? r.coord : s.homeName;
  if (r.kind === "colony" && r.won) return { ...base, kind: "conquest", title: `${name} is yours`, text: r.body };
  if (r.kind === "raid" && r.won === false) return { ...base, kind: "loss", title: r.coord ? `${name} has fallen` : `They broke into ${s.homeName}`, text: r.body };
  if (r.kind === "battle" && r.won && r.coord) {
    const f = s.fleets.find((x) => x.coord === r.coord && x.phase === "landed" && x.landedAt === r.at);
    if (f) return { ...base, kind: "landing", title: `You are on ${name}`, text: `${nameOfSystem(s, systemOf(r.coord))}, ${r.coord}. ${f.waitClaim ? `${r.body} It claims the planet as soon as ${claimWaitsFor(s) === "slot" ? "you have a free colony slot" : "you can pay for the outpost"}.` : r.body}`, fleet: f.waitClaim ? undefined : f.id };
  }
  return null;
}
/** What deserves the whole screen since then, the heaviest first. */
export function momentsSince(s: FSave, since: number): Moment[] {
  return s.reports.filter((r) => r.at > since).flatMap((r) => ofReport(s, r) ?? []).sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind] || b.at - a.at);
}
/** The act you are in, unless you saw it begin. */
export function chapterMoment(s: FSave, seenAct: number, now: number): Moment | null {
  const act = actAt(s, now);
  if (act.id <= seenAct || s.ending) return null;
  return { kind: "chapter", key: `act${act.id}`, at: s.createdAt + ACTS[act.id - 1].from * 86_400_000, title: act.name, text: `${act.you} ${act.they}`, act: act.id };
}
