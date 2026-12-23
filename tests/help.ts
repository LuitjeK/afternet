import * as F from "@/game/frontier/engine";
import type { RaceId } from "@/game/frontier/races";

/** A run for tests about something other than requirements: the yard and lab are far enough for everything short of system 6. */
export function start(at: number, seed = 4242, race: RaceId = "vael") {
  const s = F.newFrontier("tester", "", at, seed, race);
  s.levels.shipyard = 5;
  s.levels.research_lab = 5;
  // Built, not earned: no objective reward for it in the middle of a test.
  s.objectivesDone = ["f-yard", "f-lab"];
  return s;
}

/** The factions as if nobody had an opinion of you yet. */
export function neutral(s: F.FSave) {
  for (const f of Object.values(s.factions!.of)) f.trust = 0;
  return s;
}

/** Every system in sight, for tests about something other than the fog. */
export function lifted(s: F.FSave) {
  for (let n = 2; n <= 9; n++) {
    const c = `7:${n}:1`;
    s.planets[c] ??= { alert: 0, alertAt: s.createdAt, lostDrones: 0, lostTurrets: 0, lostAt: s.createdAt, taken: 0, takenAt: s.createdAt, adapted: 0 };
    s.planets[c].landed = true;
  }
  return s;
}
