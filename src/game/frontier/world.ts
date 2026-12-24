// What goes on around you (Plan 5, 1.2 to 1.5): the plan the Remnant is working on, quarrels between factions,
// events that ask for a choice, and messages from the leaders. This file holds the state; the rules are in
// plans.ts, events.ts and leaders.ts, and engine.ts runs them on the clock.

import type { FSave } from "./engine";
import type { FactionId } from "./factions";
import { newFront, type Front } from "./front";
import type { Blockade, Plan } from "./plans";
import type { Quarrel, WorldEvent } from "./events";
import type { Shift } from "./kinds";
import type { Lords } from "./lords";
import type { Channel } from "./channel";
import type { Secret } from "./secrets";
import type { Leviathan } from "./leviathan";
import type { Rivals } from "./rivals";
import { toldNow, type Message } from "./leaders";

const DAY = 86_400_000;

export interface World {
  /** What the Remnant is working on, up to three at once, and how many waves there were. */
  plans: Plan[];
  wave: number;
  nextPlanAt: number;
  /** Worlds with a running war foundry. */
  forges: string[];
  front: Front;
  /** Heat brings no new raid before this. */
  calmUntil: number;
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
  /** Planets that are changing (kinds.ts), and when the next one does. Absent in saves from before Plan 7. */
  shifts?: Shift[];
  nextShiftAt?: number;
  shiftCount?: number;
  /** Where the generals are (lords.ts). */
  lords?: Lords;
  /** The open channel (channel.ts). */
  channel?: Channel;
  /** The great events of this season (secrets.ts). */
  secrets?: Secret[];
  /** The Leviathan, what it can smell per system, and when you can lay bait again (leviathan.ts). */
  leviathan?: Leviathan;
  wrecks?: Record<number, number>;
  baitAt?: number;
  /** Three other commanders, and when one may come for you again (rivals.ts). */
  rivals?: Rivals;
  rivalRaidAt?: number;
}

export const FIRST_EVENT_DAY = 1.5;
export const FIRST_PLAN_DAY = 3;

export function newWorld(s: FSave, at: number): World {
  return {
    plans: [], wave: 0, nextPlanAt: at + FIRST_PLAN_DAY * DAY, forges: [], front: newFront(at), calmUntil: at, blockade: null,
    event: null, nextEventAt: at + FIRST_EVENT_DAY * DAY, events: 0, had: [],
    quarrel: null, messages: [], unread: 0, told: toldNow(s),
  };
}
export const theOther = (a: FactionId, pair: [FactionId, FactionId]) => (pair[0] === a ? pair[1] : pair[0]);
