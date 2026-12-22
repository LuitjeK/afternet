// The season (Plan 5, 2.1 and 3.2): 28 days in four acts. The calendar runs whether you play or not.
// Everything here follows from the start time, so a long absence replays the same way.

import type { FSave } from "./engine";

const DAY = 86_400_000;
export const SEASON_DAYS = 28;

export interface Act {
  id: 1 | 2 | 3 | 4;
  name: string;
  /** First day of the act, counted from 0. */
  from: number;
  /** What you should be doing, and what the Remnant does. */
  you: string;
  they: string;
  /** Strength of their planets, and size of their raids. */
  garrison: number;
  raid: number;
  /** Heat never cools below this. */
  floor: number;
}
export const ACTS: Act[] = [
  { id: 1, name: "Arrival", from: 0, you: "Scan, land and claim your first planets.", they: "The Remnant barely knows you are here.", garrison: 1, raid: 0.8, floor: 0 },
  { id: 2, name: "Build-up", from: 5, you: "Grow your realm, choose sides, specialise.", they: "Their planets are a little stronger and their raids are full size.", garrison: 1.2, raid: 1, floor: 0 },
  { id: 3, name: "War", from: 14, you: "Hold what you have and push towards The Bastion.", they: "They arm for war: much stronger planets, larger raids, and Heat never drops below 2.", garrison: 1.6, raid: 1.4, floor: 2 },
  { id: 4, name: "Reckoning", from: 22, you: "Everything you built is for these last days.", they: "They throw in all they have. Heat never drops below 3.", garrison: 2, raid: 1.8, floor: 3 },
];

export interface Season { /** Which season this is for you, from 1. */ n: number; /** The act that was last announced. */ act: number }

/** Days since the season began, with fractions. */
export const dayOf = (s: Pick<FSave, "createdAt">, at: number) => Math.max(0, (at - s.createdAt) / DAY);
export const actAt = (s: Pick<FSave, "createdAt">, at: number): Act => {
  const d = dayOf(s, at);
  return ACTS.findLast((a) => d >= a.from)!;
};
export const actStart = (s: Pick<FSave, "createdAt">, act: number) => s.createdAt + ACTS[act - 1].from * DAY;
export const seasonEnd = (s: Pick<FSave, "createdAt">) => s.createdAt + SEASON_DAYS * DAY;
/** The day you would say it is: 1 to 28. */
export const dayNumber = (s: Pick<FSave, "createdAt">, at: number) => Math.min(SEASON_DAYS, Math.floor(dayOf(s, at)) + 1);
