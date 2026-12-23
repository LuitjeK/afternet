import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { forecastLanding, forecastRaid } from "@/game/frontier/forecast";
import { sector } from "@/game/frontier/sector";
import type { ApproachId } from "@/game/frontier/tactics";
import { start } from "./help";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 23, 12);
const target = sector(4242).find((p) => p.owner === "remnant" && p.turrets > 1)!;
function run() {
  const s = start(T0);
  s.stock = { metals: 50_000, minerals: 50_000, data: 5000 };
  s.ships = F.fleetSet({ escort: 60, striker: 60, lander: 6 });
  return s;
}

describe("The forecast", () => {
  it("says nothing about a planet you never scanned, and calls an estimate an estimate", () => {
    const s = run();
    expect(forecastLanding(s, target.coord, { escort: 10 })).toBeNull();
    s.intel[target.coord] = { surface: { at: T0, owner: "remnant", loot: target.loot, drones: [1, 9], turrets: [0, 5] } };
    expect(forecastLanding(s, target.coord, { escort: 10 })!.rough).toBe(true);
  });

  it("agrees with what really happens", () => {
    const base = run();
    base.intel[target.coord] = F.fullIntel(base, target.coord, T0, "the Drift");
    for (const [send, approach] of [[{ escort: 2, striker: 1 }], [{ escort: 3, striker: 3 }], [{ escort: 5, striker: 5 }], [{ escort: 20, striker: 20 }], [{ escort: 3, striker: 3 }, "storm"], [{ escort: 3, striker: 3 }, "siege"], [{ escort: 4, striker: 3 }, "precision"]] as [Partial<F.Ships>, ApproachId?][]) {
      const f = forecastLanding(base, target.coord, send, undefined, { approach }, T0)!;
      let won = 0, n = 0;
      for (let seed = 1; seed <= 160; seed++) {
        let s = F.launch(base, target.coord, send, T0, seed * 6011, undefined, undefined, false, { approach });
        if (s.fleets[0].reinforce) continue;
        s = F.advance(s, s.fleets[0].arrivesAt);
        n++;
        won += s.stats.wins;
      }
      expect(Math.abs(won / n - f.win)).toBeLessThan(0.16);
    }
  });

  it("tells the chance that the planet becomes yours, not just that you win", () => {
    // Enough drones to reach a lander, close enough to fly to.
    const busy = sector(4242).filter((p) => p.system === 3 && p.owner === "remnant").sort((a, b) => b.drones - a.drones)[0], base = run();
    base.intel[busy.coord] = F.fullIntel(base, busy.coord, T0, "the Drift");
    // Just enough to win, so that they get the time to shoot at landers.
    let k = 1;
    while (forecastLanding(base, busy.coord, { escort: k, striker: k })!.win < 0.9) k++;
    const army = { escort: k, striker: k }, seen: number[] = [];
    expect(forecastLanding(base, busy.coord, army)!.claim).toBeUndefined();
    for (const lander of [1, 2, 6]) {
      const f = forecastLanding(base, busy.coord, { ...army, lander })!;
      let mine = 0, n = 0;
      for (let seed = 1; seed <= 160; seed++) {
        const s = F.launch(base, busy.coord, { ...army, lander }, T0, seed * 6011, { choice: "claim", role: "mine" });
        if (s.fleets[0].reinforce) continue;
        n++;
        // Until the outpost stands, or the fleet gave up on it.
        if (F.advance(s, s.fleets[0].arrivesAt + 9 * H).colonies[busy.coord]) mine++;
      }
      expect(Math.abs(mine / n - f.claim!)).toBeLessThan(0.16);
      expect(f.claim!).toBeLessThanOrEqual(f.win);
      seen.push(f.claim!);
    }
    expect(seen[2]).toBeGreaterThan(seen[0]);
  });

  it("a free planet is yours for certain with one lander", () => {
    const s = run(), wild = sector(4242).find((p) => p.system === 1 && p.owner === "wild")!.coord;
    s.intel[wild] = F.fullIntel(s, wild, T0, "the Drift");
    expect(forecastLanding(s, wild, { lander: 1 })!.claim).toBe(1);
  });

  it("knows that more guns at home help", () => {
    const s = run();
    s.ships = F.fleetSet({ escort: 1 });
    F.sendRaid(s, T0, { heat: 8, size: 2, home: true });
    const weak = forecastRaid(s, s.incoming!).win;
    s.ships = F.fleetSet({ escort: 60, striker: 20 });
    expect(forecastRaid(s, s.incoming!).win).toBeGreaterThan(weak);
  });
});

describe("Full burn", () => {
  it("is faster out, dearer, and no faster back", () => {
    const s = run(), send = { escort: 10 };
    const slow = F.launch(s, target.coord, send, T0, 5), fast = F.launch(s, target.coord, send, T0, 5, undefined, undefined, true);
    const out = (x: F.FSave) => x.fleets[0].arrivesAt - T0;
    expect(out(fast) / out(slow)).toBeCloseTo(0.6, 1);
    expect(s.stock.minerals - fast.stock.minerals).toBe(4 * (s.stock.minerals - slow.stock.minerals));
    const home = (x: F.FSave) => { const f = structuredClone(x.fleets[0]); F.goHome(x, f, f.arrivesAt); return f.returnsAt! - f.arrivesAt; };
    expect(Math.abs(home(fast) - home(slow))).toBeLessThan(0.05 * H);
  });
});
