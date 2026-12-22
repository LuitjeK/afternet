// The people you lead (Plan 5, 4.1 to 4.3): one choice at the start of a season, with a gift and a price.
// A race decides how you build and study; the commander path (paths.ts) decides how you fight.
// The rules apply in engine.ts, breakthroughs.ts and diplomacy.ts.

import type { FSave } from "./engine";
import type { FactionId } from "./factions";

export type RaceId = "hearthborn" | "vael" | "ixen";
export interface RaceDef { id: RaceId; name: string; who: string; gift: string; price: string; /** trusts you from the start */ friend: FactionId; /** distrusts you from the start */ foe: FactionId; color: string }
export const RACES: RaceDef[] = [
  { id: "hearthborn", name: "Hearthborn", who: "Settlers who came to stay. They build first and ask later.", gift: "Two buildings at once at your base.", price: "Every study brings two breakthroughs to choose from instead of three.", friend: "combine", foe: "drift", color: "#e0a35a" },
  { id: "vael", name: "Vael", who: "A fleet people, born between the stars. Walls make them nervous.", gift: "Every escort you order arrives as two.", price: "They can't build a Shield Generator.", friend: "clans", foe: "combine", color: "#6fb6ff" },
  { id: "ixen", name: "Ixen", who: "Listeners. They hear an idea coming long before it arrives.", gift: "You see which breakthroughs a study will bring, and can pay Data to look for others.", price: "Gifts win you no trust. Factions only believe what you do.", friend: "drift", foe: "clans", color: "#b98cff" },
];
export const raceDef = (id: RaceId) => RACES.find((r) => r.id === id)!;
export const isRace = (x: unknown): x is RaceId => RACES.some((r) => r.id === x);
export const ofRace = (s: Pick<FSave, "race">, id: RaceId) => s.race === id;

/** What your friend and your foe think of you when you meet. */
export const FIRST_TRUST = 25;
/** Hearthborn: this many buildings go up at the same time. */
export const buildLanes = (s: Pick<FSave, "race">) => (ofRace(s, "hearthborn") ? 2 : 1);
/** Vael: ships that leave the yard for every one you order. */
export const perOrder = (s: Pick<FSave, "race">, ship: string) => (ofRace(s, "vael") && ship === "escort" ? 2 : 1);
export const offerSize = (s: Pick<FSave, "race">) => (ofRace(s, "hearthborn") ? 2 : 3);
