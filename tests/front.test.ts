import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { DUG_FORCE, FRONT_H, freeWorlds, frontStep, worldAt, worlds } from "@/game/frontier/front";
import { DELAY_H, EMPTY_HOME, delayNeeds, intercept, meetPoints, passAt, raidRoute } from "@/game/frontier/raids";
import { recapOf } from "@/game/frontier/recap";
import { sector } from "@/game/frontier/sector";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 23, 12);
const seeds = Array.from({ length: 15 }, (_, i) => i + 1);

describe("The moving front", () => {
  it("takes free worlds one by one, never in your home system, and faster every act", () => {
    for (const seed of seeds) {
      const s = lifted(start(T0, seed)), free = freeWorlds(s).length;
      const mid = F.advance(s, T0 + 7 * DAY), end = F.advance(mid, T0 + 27 * DAY);
      expect(Object.keys(mid.world!.front.taken).length).toBeLessThanOrEqual(3 + 2);
      expect(Object.keys(end.world!.front.taken).every((c) => !c.startsWith("7:1:"))).toBe(true);
      expect(freeWorlds(end).length).toBeLessThanOrEqual(free);
      expect(worlds(end).filter((p) => p.system === 1 && p.owner === "wild")).toHaveLength(3);
      expect(Math.max(0, ...Object.values(end.world!.front.dug))).toBeLessThanOrEqual(3);
    }
    expect(FRONT_H[1]).toBeGreaterThan(FRONT_H[4]);
  });

  it("a claimed world is safe from it, and winning on a settled one frees it", () => {
    const s = lifted(start(T0, 5)), p = freeWorlds(s)[0], f = s.world!.front;
    s.fleets.push({ id: "f1", coord: p.coord, ships: F.fleetSet({ lander: 1 }), seed: 1, launchedAt: T0, arrivesAt: T0, phase: "holding", claim: { role: "mine", until: T0 + 9 * DAY }, cargo: { metals: 0, minerals: 0, data: 0 } });
    f.next = { coord: p.coord, at: T0 };
    frontStep(s, T0);
    expect(worldAt(s, p.coord)!.owner).toBe("wild");
    s.fleets = [];
    f.next = { coord: p.coord, at: T0 };
    frontStep(s, T0);
    expect(worldAt(s, p.coord)).toMatchObject({ owner: "remnant" });
    expect(F.garrisonNow(s, p.coord, T0).drones).toBeGreaterThan(0);
    expect(F.knownOwner(s, p.coord)).toBe("remnant");
    s.ships = F.fleetSet({ striker: 80, escort: 80 }); s.stock.minerals = 9000;
    const t = F.launch(s, p.coord, { striker: 80, escort: 80 }, T0, 3);
    const won = F.advance(t, t.fleets[0].arrivesAt);
    expect(worldAt(won, p.coord)!.owner).toBe("wild");
    expect(F.knownOwner(won, p.coord)).toBe("wild");
  });

  it("digging in makes a garrison stronger", () => {
    const s = start(T0, 5), c = sector(5).find((p) => p.system === 7 && p.owner === "remnant")!.coord, before = F.garrisonNow(s, c, T0).drones;
    s.world!.front.dug[c] = 2;
    expect(F.garrisonNow(s, c, T0).drones).toBeCloseTo(before * (1 + 2 * DUG_FORCE), -0.5);
  });
});

/** A raid on your base, and ships to meet it with. */
function raided(ships: Partial<F.Ships> = { striker: 60, escort: 60 }, seed = 4242) {
  const s = lifted(start(T0, seed));
  s.ships = F.fleetSet(ships); s.stock = { metals: 0, minerals: 30_000, data: 0 };
  F.sendRaid(s, T0, { heat: 5, home: true });
  return s;
}

describe("Raids on their way", () => {
  it("leave a world far enough to be caught, and pass the systems in order", () => {
    for (const seed of seeds) {
      const s = raided(undefined, seed), r = s.incoming!, way = raidRoute(r);
      expect(worldAt(s, r.home!)!.owner).toBe("remnant");
      expect(way.length).toBeGreaterThanOrEqual(3);
      expect(way.at(-1)).toBe(1);
      expect(way.map((n) => passAt(r, n)!)).toEqual([...way.map((n) => passAt(r, n)!)].sort((a, b) => a - b));
      expect(passAt(r, 1)).toBe(r.arrivesAt);
    }
  });

  it("caught by a strong fleet: destroyed, and nothing reaches you", () => {
    const s = raided(), p = meetPoints(s, s.incoming!, T0).at(-1)!;
    const t = intercept(s, p.system, { striker: 60, escort: 60 }, "catch", T0, 1);
    expect(t.fleets[0].arrivesAt).toBe(p.at);
    const u = F.advance(t, p.at);
    expect(u.incoming).toBeNull();
    expect(u.stats).toMatchObject({ caught: 1, raidsRepelled: 1 });
    expect(u.reports[0]).toMatchObject({ title: "Raid caught", won: true });
    expect(F.advance(u, p.at + 2 * DAY).ships.striker).toBeGreaterThan(30);
  });

  it("a weak fleet only makes it smaller", () => {
    const s = raided({ striker: 2 }), p = meetPoints(s, s.incoming!, T0).at(-1)!, before = F.power(s.incoming!.force);
    const u = F.advance(intercept(s, p.system, { striker: 2 }, "catch", T0, 1), p.at);
    expect(u.incoming!.id).toBe(s.incoming!.id);
    expect(F.power(u.incoming!.force)).toBeLessThanOrEqual(before);
  });

  it("held up: later and smaller, once, for a quarter of your ships", () => {
    const s = raided(), r = s.incoming!, p = meetPoints(s, r, T0).at(-1)!;
    expect(() => intercept(s, p.system, { striker: delayNeeds(r) - 1 }, "delay", T0, 1)).toThrow(/at least/);
    const u = F.advance(intercept(s, p.system, { striker: 20 }, "delay", T0, 1), p.at);
    expect(u.incoming!.arrivesAt).toBe(r.arrivesAt + DELAY_H * H);
    expect(F.power(u.incoming!.force)).toBeLessThan(F.power(r.force));
    expect(u.fleets[0].ships.striker).toBe(15);
    const again = meetPoints(u, u.incoming!, p.at).at(-1);
    if (again) expect(() => intercept(u, again.system, { striker: 20 }, "delay", p.at, 1)).toThrow(/twice/);
  });

  it("the world they left is nearly empty, and winning there ends the raid", () => {
    const s = raided({ striker: 200, escort: 200 }), c = s.incoming!.home!, calm = structuredClone(s);
    calm.incoming = null;
    expect(F.garrisonNow(s, c, T0).drones).toBeLessThanOrEqual(Math.round(F.garrisonNow(calm, c, T0).drones * EMPTY_HOME) + 1);
    const t = F.launch(s, c, { striker: 200, escort: 200 }, T0, 3, undefined, undefined, true);
    const u = F.advance(t, t.fleets[0].arrivesAt);
    if (t.fleets[0].arrivesAt < s.incoming!.arrivesAt) expect(u.incoming).toBeNull();
    expect(u.stats.caught).toBe(1);
  });

  it("a standing order meets it with half the warships, only when that should work", () => {
    const order = (ships: Partial<F.Ships>) => { const s = lifted(start(T0, 4242)); s.orders.meet = true; s.ships = F.fleetSet(ships); s.stock.minerals = 9000; F.sendRaid(s, T0, { heat: 5, home: true }); return s; };
    const strong = order({ striker: 120, escort: 120 });
    expect(strong.fleets[0]).toMatchObject({ hunt: { mode: "catch" }, ships: { striker: 60, escort: 60 } });
    expect(order({ striker: 4 }).fleets).toEqual([]);
  });

  it("heat brings no second raid right after the first", () => {
    const s = raided();
    s.incoming = null; s.heat = 8; s.heatAt = T0;
    F.addHeat(s, T0 + H, 2);
    expect(s.incoming).toBeNull();
    s.heat = 8; s.heatAt = T0 + 5 * DAY;
    F.addHeat(s, T0 + 5 * DAY, 2);
    expect(s.incoming).not.toBeNull();
  });
});

describe("Back in one minute", () => {
  it("puts losses first and counts the rest", () => {
    const s = start(T0), r = (id: string, won: boolean, kind: "battle" | "raid" | "scan" = "battle"): F.Report => ({ id, at: T0 + H, kind, title: id, body: "", won });
    s.reports = [r("a", true), r("b", true), r("c", false), r("d", true, "raid"), r("e", true, "scan"), { ...r("old", false), at: T0 - H }];
    const n = recapOf(s, T0, T0 + DAY);
    expect(n.fights.map((x) => x.id)).toEqual(["c", "d", "a"]);
    expect(n.more).toBe(1);
  });
});
