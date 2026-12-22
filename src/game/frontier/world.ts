// What goes on around you (Plan 5, 1.2 to 1.5): the plan the Remnant is working on, quarrels between factions,
// events that ask for a choice, and messages from the leaders. This file holds the state; the rules are in
// plans.ts, events.ts and leaders.ts, and engine.ts runs them on the clock.

import type { FSave } from "./engine";
import type { FactionId } from "./factions";
import type { Blockade, Plan } from "./plans";
import type { Quarrel, WorldEvent } from "./events";
import { toldNow, type Message } from "./leaders";

const DAY = 86_400_000;

export interface World {
  plan: Plan | null;
  nextPlanAt: number;
  plans: number;
  blockade: Blockade | null;
  event: WorldEvent | null;
  nextEventAt: number;
  events: number;
  /** Events you already had this season. */
  had: string[];
  quarrel: Quarrel | null;
  messages: Message[];
  unread: number;
  /** What the leaders already spoke about. */
  told: Record<string, number>;
}

export const FIRST_EVENT_DAY = 1.5;
export const FIRST_PLAN_DAY = 5;

/** A season that began before all this joins in from where it is. */
export function newWorld(s: FSave, at: number): World {
  return {
    plan: null, nextPlanAt: Math.max(at + DAY, s.createdAt + FIRST_PLAN_DAY * DAY), plans: 0, blockade: null,
    event: null, nextEventAt: Math.max(at + DAY / 2, s.createdAt + FIRST_EVENT_DAY * DAY), events: 0, had: [],
    quarrel: null, messages: [], unread: 0, told: toldNow(s),
  };
}
export const theOther = (a: FactionId, pair: [FactionId, FactionId]) => (pair[0] === a ? pair[1] : pair[0]);
