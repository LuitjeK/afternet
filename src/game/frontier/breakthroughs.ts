// Breakthroughs (Plan 4, 2.1): a study ends in an offer, usually of three. You keep one, the Remnant takes
// another, the third goes back in the pool. Every breakthrough has an effect for whoever holds it.
// Rules are checked with `mine` and `theirs` where they apply in engine.ts, colonies.ts and combat.ts.

import { rand } from "../rand";
import type { Cost } from "../config";
import type { FSave } from "./engine";
import { offerSize } from "./races";

export type Area = "fleet" | "defence" | "realm" | "intel";
export const AREAS: Record<Area, string> = { fleet: "Fleet", defence: "Defence", realm: "Realm", intel: "Intelligence" };

const LIST = [
  { id: "cold_approach", area: "fleet", name: "Cold Approach", mine: "Your fleets shoot first in the opening round of every landing.", theirs: "Their raids shoot first in the opening round." },
  { id: "shepherds", area: "fleet", name: "Shepherd Protocol", mine: "Landers can't be hit while an escort in their fleet still flies.", theirs: "Their raiders can't be hit while a drone in the raid still flies." },
  { id: "siege_lances", area: "fleet", name: "Siege Lances", mine: "Escorts do full damage to turrets.", theirs: "Their drones do full damage to your turrets." },
  { id: "lifeboats", area: "fleet", name: "Lifeboats", mine: "One in three ships lost in a landing is saved.", theirs: "Their planets rebuild lost defences in 12 h instead of 24." },
  { id: "long_tanks", area: "fleet", name: "Long Tanks", mine: "Your fleets need no fuel.", theirs: "Every planet that calls for help gets 3 extra drones." },
  { id: "double_orders", area: "fleet", name: "Double Orders", mine: "Plundering also copies the planet's archives.", theirs: "Raiders take up to 40% of a stockpile instead of 30%." },
  { id: "folded_holds", area: "fleet", name: "Folded Holds", mine: "Your landers carry twice as much.", theirs: "Their raiders carry twice as much." },
  { id: "boarding_crews", area: "fleet", name: "Boarding Crews", mine: "After a won landing, every 4 drones you shot down give you a new escort.", theirs: "After a failed landing, half the ships you lost join the planet's defence as drones for a day." },

  { id: "early_guns", area: "defence", name: "Early Guns", mine: "Your base and colonies shoot first when a raid arrives.", theirs: "Their planets shoot first when you land." },
  { id: "silent_vaults", area: "defence", name: "Silent Vaults", mine: "Raiders never take more than 10% of a stockpile.", theirs: "You can only find 60% of the loot on their planets." },
  { id: "resistance", area: "defence", name: "Resistance", mine: "An occupied colony frees itself after 24 h.", theirs: "They hold occupied colonies with twice as many drones and turrets." },
  { id: "deep_bunkers", area: "defence", name: "Deep Bunkers", mine: "A colony that falls keeps its levels.", theirs: "Every Remnant planet gets 2 extra turrets." },
  { id: "decoys", area: "defence", name: "Decoy Fleets", mine: "One in three raids follows a false trail and never arrives.", theirs: "One in three raids brings 4 extra drones." },
  { id: "shared_shield", area: "defence", name: "Shared Shield", mine: "Your Shield Generator also covers your colonies.", theirs: "Their raids carry a shield that blocks 15% of your fire." },

  { id: "prefabs", area: "realm", name: "Prefab Outposts", mine: "Claiming takes half as long and your lander comes home.", theirs: "They strike back more often while you claim a planet (+25%)." },
  { id: "ghost_convoys", area: "realm", name: "Ghost Convoys", mine: "Colonies work without a supply line.", theirs: "New colonies no longer get a quiet first day." },
  { id: "open_archives", area: "realm", name: "Open Archives", mine: "Every colony also sends 3 Data an hour per level.", theirs: "Heat cools half as fast." },
  { id: "second_crew", area: "realm", name: "Second Crew", mine: "Queues hold 5 orders instead of 3.", theirs: "They learn twice as much from every landing you win." },
  { id: "matter_exchange", area: "realm", name: "Matter Exchange", mine: "Swap any resource for another at your base, 3 for 1.", theirs: "Plundering raises Heat by 3 instead of 2." },
  { id: "reclaimers", area: "realm", name: "Reclaimers", mine: "Wrecks are worth twice as much, at home and away.", theirs: "Loot on planets grows back in four days instead of two." },

  { id: "ghost_signals", area: "intel", name: "Ghost Signals", mine: "Your scans are never noticed.", theirs: "A noticed scan raises alert by 2 instead of 1." },
  { id: "deep_scan", area: "intel", name: "Deep Scan", mine: "A surface scan also does the work of a defence and an activity scan.", theirs: "Alert on their planets takes twice as long to drop." },
  { id: "jammers", area: "intel", name: "Jammers", mine: "Planets with alert 0 can't call for help.", theirs: "Their planets call for help more often (+15%)." },
  { id: "early_warning", area: "intel", name: "Early Warning", mine: "You see raids 4 h earlier.", theirs: "They already raid at Heat 3 instead of 4." },
] as const satisfies readonly { id: string; area: Area; name: string; mine: string; theirs: string }[];

export type BreakId = (typeof LIST)[number]["id"];
export interface Breakthrough { id: BreakId; area: Area; name: string; mine: string; theirs: string }
export const BREAKTHROUGHS: readonly Breakthrough[] = LIST;
/** The strongest ones only come within reach of a Research Lab of level 3. */
export const HEAVY_LAB = 3;
export const HEAVY: readonly BreakId[] = ["long_tanks", "boarding_crews", "silent_vaults", "shared_shield", "prefabs", "second_crew", "ghost_convoys", "ghost_signals"];
export const breakDef = (id: BreakId) => BREAKTHROUGHS.find((b) => b.id === id)!;

/** Eight of 24 per run: enough to become someone, never enough to have it all. */
export const MAX_BREAKTHROUGHS = 8;

export interface Lab {
  study: { startedAt: number; finishesAt: number } | null;
  /** Three choices, the one the Remnant wants most first. */
  offer: BreakId[] | null;
  /** What the running study will bring, fixed when it starts. */
  next?: BreakId[];
  /** Areas in your last offer. The others come first next time, so none stays away for long. */
  seen: Area[];
  /** Ixen: how often you looked for other breakthroughs. */
  skips: number;
  mine: BreakId[];
  theirs: BreakId[];
}
export const newLab = (): Lab => ({ study: null, offer: null, seen: [], skips: 0, mine: [], theirs: [] });

export const mine = (s: FSave, id: BreakId) => !!s.lab?.mine.includes(id);
export const theirs = (s: FSave, id: BreakId) => !!s.lab?.theirs.includes(id);

/** The first two are short and light: one within your first evening, the next before the day is over. */
const FIRST_STUDIES = [{ hours: 1.5, data: 100 }, { hours: 4, data: 170 }];
/** Cost and time of the study that leads to breakthrough number n + 1. */
export const studyCost = (n: number): Cost => ({
  metals: Math.round(300 * 1.75 ** n), minerals: Math.round(250 * 1.75 ** n), data: FIRST_STUDIES[n]?.data ?? Math.round(120 * 2 ** n),
});
export const studySeconds = (n: number) => Math.round((FIRST_STUDIES[n]?.hours ?? 6 * 1.35 ** n) * 3600);

/**
 * Open breakthroughs from different areas: three, or two for the Hearthborn. Areas you hold nothing of and
 * didn't see last time go first, because requirements ask for an area. Fixed per round, so reloading can't reroll.
 */
export function makeOffer(s: FSave): BreakId[] {
  const round = s.lab.mine.length, size = offerSize(s), heavy = (s.levels.research_lab ?? 0) >= HEAVY_LAB;
  const taken = new Set([...s.lab.mine, ...s.lab.theirs]), held = new Set(s.lab.mine.map((id) => breakDef(id).area));
  const open = BREAKTHROUGHS.filter((b) => !taken.has(b.id));
  const pool = open.filter((b) => heavy || !HEAVY.includes(b.id));
  const roll = (b: Breakthrough) => rand(s.seed + round * 977 + s.lab.skips * 5471 + LIST.findIndex((x) => x.id === b.id) * 61);
  const due = (b: Breakthrough) => (!held.has(b.area) && !s.lab.seen.includes(b.area) ? 0 : 1);
  const order = [...(pool.length >= size ? pool : open)].sort((x, y) => due(x) - due(y) || roll(x) - roll(y));
  const picks: Breakthrough[] = [];
  for (const b of order) if (picks.length < size && !picks.some((p) => p.area === b.area)) picks.push(b);
  for (const b of order) if (picks.length < size && !picks.includes(b)) picks.push(b);
  return picks.sort((x, y) => roll(x) - roll(y)).map((b) => b.id);
}
/** The Remnant takes what it wants most from what you leave. */
export const remnantTakes = (offer: BreakId[], chosen: BreakId) => offer.find((x) => x !== chosen)!;
