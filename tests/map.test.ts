import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { fleetAt, gatherings, raidAt, raidFrom, route, viewLanes, viewSystems } from "@/game/frontier/map";
import { sector } from "@/game/frontier/sector";
import { lifted, start } from "./help";

const H = 3_600_000;

describe("the living map", () => {
  it("finds the shortest way along the lanes", () => {
    expect(route(1, 1)).toEqual([1]);
    expect(route(1, 4)).toEqual([1, 2, 4]);
    expect(route(9, 1)).toEqual([9, 7, 5, 3, 1]);
  });

  it("shows only what you know, and treats the unknown as Remnant space", () => {
    const s = lifted(start(0, 5));
    const far = viewSystems(s)[5];
    expect(far.dots.every((d) => d.holder === "unknown")).toBe(true);
    expect(far.holder).toBe("remnant");
    expect(viewSystems(s)[0].holder).toBe("you");
  });

  it("knows a planet is Remnant once a defence scan finds defenders", () => {
    const s = start(0, 5), c = sector(s.seed).find((p) => p.system === 3)!.coord;
    const seen = () => viewSystems(s)[2].dots.find((d) => d.coord === c)!.holder;
    s.intel[c] = { defence: { at: 0, drones: 0, turrets: 0 } };
    expect([seen(), F.knownOwner(s, c)]).toEqual(["unknown", null]);
    s.intel[c] = { defence: { at: 0, drones: 3, turrets: 1 } };
    expect([seen(), F.knownOwner(s, c)]).toEqual(["remnant", "remnant"]);
  });

  it("marks a front where your space meets theirs, and supply between your own systems", () => {
    const s = lifted(start(0, 5));
    const lane = (a: number, b: number) => viewLanes(s).find((l) => l.a === a && l.b === b)!.state;
    expect(lane(1, 2)).toBe("front");
    for (const p of sector(s.seed).filter((x) => x.system === 2)) s.colonies[p.coord] = { coord: p.coord, role: "mine", level: 1, bulwark: 0, since: 0, guard: F.fleetSet({}), queue: [], occupier: null };
    expect(lane(1, 2)).toBe("supply");
    expect(lane(2, 4)).toBe("front");
    expect(lane(7, 9)).toBe("remnant");
  });

  it("moves a fleet out, and home from where it turned", () => {
    const f = { launchedAt: 0, arrivesAt: 4 * H, phase: "out" } as F.Fleet;
    expect(fleetAt(f, H).at).toBeCloseTo(0.25);
    const back = { ...f, phase: "back", backAt: 2 * H, returnsAt: 4 * H } as F.Fleet;
    expect(fleetAt(back, 2 * H).at).toBeCloseTo(0.5);
    expect(fleetAt(back, 3 * H)).toEqual({ at: 0.25, homeward: true });
  });

  it("sends raids from the farthest Remnant system", () => {
    const s = start(0, 5);
    expect(raidFrom(s)).toBe(9);
    expect(raidAt({ launchedAt: 0, arrivesAt: 10 } as F.Raid, 5)).toBe(0.5);
  });

  it("keeps both sides of a battle in its report, for the replay", () => {
    let s = start(0, 5);
    const p = sector(s.seed).find((x) => x.owner === "remnant" && x.system === 2)!;
    s.ships = F.fleetSet({ escort: 30, striker: 20 });
    s.stock.minerals = 5000;
    s = F.launch(s, p.coord, F.fleetSet({ escort: 20, striker: 10 }), 0, 3);
    s = F.advance(s, s.fleets[0].arrivesAt);
    const r = s.reports.find((x) => x.kind === "battle")!;
    expect(r.sides).toMatchObject({ you: "attacker", attacker: { escort: 20, striker: 10 } });
    expect(r.rounds!.length).toBeGreaterThan(0);
  });

  it("shows a blockade with no plan, or an unknown plan, next to it", () => {
    const s = start(0, 5);
    const blockade = { at: "7:4:2", system: 2 };
    s.world!.blockade = { system: 2, until: 48 * H, staging: "7:4:2" };
    s.world!.plan = null;
    expect(gatherings(s)).toEqual([blockade]);
    s.world!.plan = { kind: "encircle", since: 0, until: 72 * H, staging: "7:5:1", system: 3, known: false };
    expect(gatherings(s)).toEqual([blockade]);
    s.world!.plan.known = true;
    expect(gatherings(s)).toEqual([{ at: "7:5:1", system: 3 }, blockade]);
  });
});
