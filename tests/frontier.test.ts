import { describe, expect, it } from "vitest";
import { raidHaste } from "@/game/frontier/generals";
import * as F from "@/game/frontier/engine";
import { lifted, start } from "./help";
import { battle } from "@/game/frontier/combat";
import { HOME_COORD, sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const fresh = () => lifted(start(T0, 4242));
const remnant = (s: F.FSave, sys: number) => sector(s.seed).find((p) => p.system === sys && p.owner === "remnant")!;

describe("Frontier", () => {
  it("generates the same sector for the same seed, with coordinates and home at 7:1:1", () => {
    expect(sector(4242)).toEqual(sector(4242));
    expect(sector(4242)[0].coord).toBe(HOME_COORD);
    expect(sector(4242).every((p) => /^7:\d:\d$/.test(p.coord))).toBe(true);
    expect(sector(4242).filter((p) => p.system === 1 && p.owner !== "home").every((p) => p.owner === "wild")).toBe(true);
  });

  it("battles are deterministic and roles matter", () => {
    const def = { drone: 6, turret: 4 };
    expect(battle({ escort: 6, striker: 4 }, def, 9)).toEqual(battle({ escort: 6, striker: 4 }, def, 9));
    const strikers = battle({ striker: 8 }, { turret: 6 }, 1);
    const escorts = battle({ escort: 8 }, { turret: 6 }, 1);
    expect(strikers.defender.lost.turret ?? 0).toBeGreaterThan(escorts.defender.lost.turret ?? 0);
  });

  it("scans fill in intel: a range first, exact numbers after a defence scan", () => {
    let s = fresh();
    s.levels.scanner_array = 2;
    const p = remnant(s, 3);
    s = F.scan(s, "surface", p.coord, T0, 1);
    s = F.scan(s, "defence", p.coord, T0, 2);
    s = F.advance(s, T0 + 2 * H);
    const v = F.planets(s).find((x) => x.coord === p.coord)!;
    expect(v.intel.surface?.owner).toBe("remnant");
    expect(v.defence?.exact).toBe(true);
    expect(s.objectivesDone).toContain("f-scan");
  });

  it("a fleet can lose ships, and a won landing waits for an order", () => {
    let s = fresh();
    s.ships = F.fleetSet({ escort: 30, striker: 20, lander: 6 });
    const p = remnant(s, 2);
    s = F.launch(s, p.coord, { escort: 30, striker: 20, lander: 6 }, T0, 3);
    s = F.advance(s, T0 + 3 * H);
    const f = s.fleets.find((x) => x.coord === p.coord)!;
    expect(f.phase).toBe("landed");
    const opts = F.landingOptions(s, f, T0 + 3 * H);
    expect(opts.find((o) => o.id === "plunder")!.ok).toBe(true);
    expect(opts.find((o) => o.id === "archives")!.ok).toBe(false);
    s = F.chooseLanding(s, f.id, "plunder", T0 + 3 * H);
    const before = s.stock.metals;
    s = F.advance(s, T0 + 6 * H);
    expect(s.fleets).toHaveLength(0);
    expect(s.stock.metals).toBeGreaterThan(before);
    expect(s.stats.wins).toBe(1);
    expect(F.heatNow(s, T0 + 6 * H)).toBeGreaterThan(2);
  });

  it("a weak fleet is beaten and comes home with less", () => {
    let s = fresh();
    s.ships = F.fleetSet({ escort: 1, striker: 1, lander: 1 });
    const p = remnant(s, 5);
    s = F.launch(s, p.coord, { escort: 1, striker: 1, lander: 1 }, T0, 4);
    s = F.advance(s, T0 + 12 * H);
    expect(s.stats.losses).toBe(1);
    expect(F.shipCount(s.ships)).toBeLessThan(3);
  });

  it("enough heat brings a raid with a long ETA that shortens with research, and it never touches buildings", () => {
    expect(F.raidEtaHours(fresh())).toBe(12);
    expect(F.raidEtaHours({ ...fresh(), lab: { ...fresh().lab, mine: new Array(9).fill("jammers") } })).toBe(8);
    let s = fresh();
    s.heat = 5; s.heatAt = T0;
    s.ships = F.fleetSet({ escort: 30, striker: 30, lander: 6 });
    const p = remnant(s, 2);
    s = F.launch(s, p.coord, { escort: 30, striker: 30, lander: 0 }, T0, 5);
    s = F.advance(s, T0 + 2 * H);
    expect(s.incoming).not.toBeNull();
    expect(s.incoming!.arrivesAt - s.incoming!.launchedAt).toBe((12 + raidHaste(s.incoming!.general!)) * H);
    const levels = { ...s.levels };
    s.ships = F.fleetSet({ escort: 0, striker: 0, lander: 0 });
    s.fleets = [];
    s = F.advance(s, T0 + 20 * H);
    expect(s.incoming).toBeNull();
    expect(s.stats.raidsSurvived).toBe(1);
    expect(s.levels).toMatchObject(levels);
    expect(s.reports.some((r) => r.kind === "raid")).toBe(true);
  });

  it("reinforcements can be answered by turning back", () => {
    let found = false;
    for (let seed = 1; seed < 200 && !found; seed++) {
      let s = fresh();
      const p = remnant(s, 3);
      s.planets[p.coord] = { alert: 3, alertAt: T0, lostDrones: 0, lostTurrets: 0, lostAt: T0, taken: 0, takenAt: T0, adapted: 0 };
      s = F.launch(s, p.coord, { escort: 2 }, T0, seed);
      const f = s.fleets[0];
      if (!f.reinforce) continue;
      found = true;
      s = F.advance(s, f.reinforce.noticeAt + 1);
      expect(s.fleets[0].reinforce!.seen).toBe(true);
      s = F.answerReinforcements(s, f.id, "retreat", f.reinforce.noticeAt + 1);
      s = F.advance(s, T0 + 12 * H);
      expect(s.ships.escort).toBe(4);
      expect(s.stats.losses).toBe(0);
    }
    expect(found).toBe(true);
  });
});
