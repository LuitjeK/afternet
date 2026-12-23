// Back in one minute (Plan 6, 5.3): what an absence comes down to, in the order you should hear it.
// The screen shows these one card at a time, with your open decisions behind them.

import type { FSave, LogEntry, Report } from "./engine";

export interface RecapNews {
  /** Fights that matter, the worst first. The rest is only counted. */
  fights: Report[];
  more: number;
  /** What the Remnant and the season did. */
  world: LogEntry[];
  /** Missions, colonies and friends. */
  yours: LogEntry[];
}
export const MAX_FIGHTS = 3;

export function recapOf(s: FSave, from: number, to: number): RecapNews {
  const inside = (x: { at: number }) => x.at > from && x.at <= to;
  const fights = s.reports.filter((r) => inside(r) && (r.kind === "battle" || r.kind === "raid"));
  const weight = (r: Report) => (r.won ? 0 : 2) + (r.kind === "raid" ? 1 : 0);
  const top = [...fights].sort((a, b) => weight(b) - weight(a) || b.at - a.at).slice(0, MAX_FIGHTS);
  const log = s.log.filter(inside);
  return {
    fights: top, more: fights.length - top.length,
    world: log.filter((l) => l.kind === "season").slice(0, 5),
    yours: log.filter((l) => l.kind === "objective" || l.kind === "colony" || l.kind === "faction").slice(0, 5),
  };
}
