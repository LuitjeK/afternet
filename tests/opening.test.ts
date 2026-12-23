import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { buildingCost } from "@/game/config";
import { ALL_FBUILDINGS, baseCost } from "@/game/frontier/config";
import { sector } from "@/game/frontier/sector";

const MIN = 60_000, H = 60 * MIN;
const T0 = Date.UTC(2026, 11, 23, 12);

describe("The first evening", () => {
  it("pays for a study, a flight, a claim and two buildings at once", () => {
    let s = F.newFrontier("tester", "", T0, 4242, "vael");
    const near = sector(s.seed).find((p) => p.system === 1 && p.owner === "wild")!;
    s = F.startStudy(s, T0);
    s = F.launch(s, near.coord, { lander: 1 }, T0, 1, { choice: "claim", role: "mine" });
    s = F.upgrade(s, "metal_extractor", T0);
    s = F.upgrade(s, "mineral_refinery", T0);
    s = F.advance(s, T0 + 2 * H);
    expect(s.lab.offer).toHaveLength(3);
    expect(s.colonies[near.coord]).toBeDefined();
    expect(s.factions).not.toBeNull();
    expect(s.objectivesDone).toEqual(expect.arrayContaining(["f-mine", "f-claim"]));
  });

  it("makes low levels cheap and leaves the full price from level 6", () => {
    for (const def of ALL_FBUILDINGS) {
      const metals = [2, 3, 4, 5, 6].map((n) => baseCost(def, n).metals!);
      expect([...metals].sort((a, b) => a - b)).toEqual(metals);
      expect(metals[4]).toBe(Math.round(buildingCost(def as never, 6).metals! * 1.18 ** 5));
    }
  });

  it("carries a run from before this change along", () => {
    const old = F.newFrontier("tester", "", T0, 4242, "vael");
    old.scans.push({ id: "s90", kind: "surface", coord: "7:2:1", startedAt: T0, finishesAt: T0 + 12 * MIN, seed: 1 });
    old.lab.study = { startedAt: T0, finishesAt: T0 + 6 * H };
    old.queues.push({ id: "q91", kind: "building", target: "shipyard", targetLevel: 2, startedAt: T0, finishesAt: T0 + 10 * MIN });
    const s = F.advance(JSON.parse(JSON.stringify(old)), T0 + 7 * H);
    expect(F.isFSave(s)).toBe(true);
    expect([s.stats.scans, s.levels.shipyard, s.lab.offer?.length]).toEqual([1, 2, 3]);
  });
});
