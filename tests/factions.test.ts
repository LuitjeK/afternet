import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { factionAt, factionTick, friendlySystems, isFriendly, react } from "@/game/frontier/factions";
import { isSupplied, ownsSystem, type Colony } from "@/game/frontier/colonies";
import { planetAt, sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const run = (seed = 4242) => {
  const s = F.newFrontier("tester", "", T0, seed);
  s.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 6 });
  s.stats.wins = 1;
  const met = F.advance(s, T0);
  // This start already meets some objectives; take their reward out again.
  met.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  return met;
};
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 1, bulwark: 1, since: T0, guard: F.fleetSet({}), queue: [], occupier: null });

describe("Factions", () => {
  it("answer after your first win, and only on planets nobody uses", () => {
    expect(F.advance(F.newFrontier("tester", "", T0, 1), T0).factions).toBeNull();
    for (let seed = 1; seed < 80; seed++) {
      const old = F.newFrontier("tester", "", T0, seed);
      const mine = sector(seed).filter((p) => p.owner !== "home").slice(0, 8).map((p) => p.coord);
      for (const c of mine) old.colonies[c] = colony(c);
      old.stats.claimed = 8;
      const s = F.advance(old, T0);
      const { combine, clans, drift } = s.factions!.of;
      expect([combine.planets.length, clans.planets.length, drift.planets.length]).toEqual([1, 1, 0]);
      expect(mine).not.toContain(combine.planets[0]);
      expect(combine.planets[0]).not.toBe(clans.planets[0]);
    }
  });

  it("live on their own, the same after one long absence as in small steps", () => {
    const s = run();
    const jump = F.advance(s, T0 + 20 * 24 * H);
    let step = s;
    for (let h = 5; h <= 480; h += 5) step = F.advance(step, T0 + h * H);
    expect(step.factions).toEqual(jump.factions);
    expect(jump.factions!.tick).toBe(40);
    expect(jump.log.some((l) => l.kind === "faction")).toBe(true);
    expect(jump.factions!.of.clans.planets[0]).toBe(s.factions!.of.clans.planets[0]);
  });

  it("never take your colony, your target, your home system or The Bastion, and hold at most three", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = run(seed);
      const c = sector(seed).find((p) => p.system === 4 && !factionAt(s, p.coord))!.coord;
      s.colonies[c] = colony(c);
      for (let i = 0; i < 80; i++) factionTick(s);
      const held = Object.values(s.factions!.of).flatMap((f) => f.planets);
      expect(held).not.toContain(c);
      expect(new Set(held).size).toBe(held.length);
      expect(held.every((x) => planetAt(seed, x)!.system > 1 && planetAt(seed, x)!.system < 9)).toBe(true);
      expect(Math.max(...Object.values(s.factions!.of).map((f) => f.planets.length))).toBeLessThanOrEqual(3);
    }
  });

  it("their planets can't be scanned or attacked", () => {
    const s = run(), c = s.factions!.of.clans.planets[0];
    expect(() => F.launch(s, c, { escort: 1 }, T0)).toThrow(/Korr Clans/);
    s.levels.scanner_array = 2;
    expect(() => F.scan(s, "surface", c, T0)).toThrow(/Korr Clans/);
  });

  it("remember what you do", () => {
    const s = run();
    const c = sector(4242).find((p) => p.owner === "remnant" && p.system === 3 && !factionAt(s, p.coord))!.coord;
    const t = F.launch(s, c, { escort: 40, striker: 30, lander: 2 }, T0, 3, { choice: "plunder" });
    const done = F.advance(t, t.fleets[0].arrivesAt);
    expect(done.factions!.of.clans.trust).toBe(3);
    expect(done.factions!.of.drift.trust).toBe(-4);
    expect(done.factions!.of.combine.trust).toBe(-2);
  });

  it("accept one gift a day, and each costs more", () => {
    const s = D.giveGift(run(), "clans", T0);
    expect(s.factions!.of.clans.trust).toBe(8);
    expect(s.stock.metals).toBe(49_400);
    expect(() => D.giveGift(s, "clans", T0 + H)).toThrow(/another gift/);
    const before = F.advance(s, T0 + 24 * H).stock.metals;
    expect(before - D.giveGift(s, "clans", T0 + 24 * H).stock.metals).toBe(810);
  });

  it("notice who you favour, and can't be bought all the way", () => {
    const s = run();
    Object.assign(s.factions!.of.combine, { trust: 2 });
    Object.assign(s.factions!.of.drift, { trust: -10 });
    Object.assign(s.factions!.of.clans, { trust: 55 });
    const t = D.giveGift(s, "clans", T0);
    expect(Object.values(t.factions!.of).map((f) => f.trust)).toEqual([0, 60, -10]);
    expect(() => D.giveGift(t, "clans", T0 + 30 * H)).toThrow(/enough gifts/);
  });

  it("offer a market, a warband and intel, each with its own wait and better terms for friends", () => {
    let s = run();
    s = D.market(s, "metals", "data", 9_000, T0);
    expect(s.stock).toMatchObject({ metals: 47_000, data: 5_750 });
    expect(() => D.market(s, "metals", "data", 100, T0)).toThrow(/Ready again/);
    s = D.hireWarband(s, T0);
    expect(s.ships).toMatchObject({ escort: 65, striker: 43 });
    const c = sector(4242).find((p) => p.system === 8)!.coord;
    s = D.buyIntel(s, c, T0);
    expect(F.planets(s).find((p) => p.coord === c)!.defence!.exact).toBe(true);
    expect(F.alertNow(s, c, T0)).toBe(0);
    for (const f of Object.values(s.factions!.of)) f.trust = 40;
    expect([D.marketRate(s), D.warbandCost(s).metals, D.intelCost(s).data]).toEqual([2, 1000, 0]);
    s.factions!.of.clans.trust = -40;
    expect(() => D.hireWarband(s, T0 + 60 * H)).toThrow(/won't deal/);
  });

  it("friends let supply through and count for a whole system", () => {
    const s = run(), home = s.factions!.of.combine.planets[0], sys = planetAt(4242, home)!.system;
    expect(friendlySystems(s)).toEqual([]);
    for (const p of sector(4242).filter((x) => x.system === sys && x.coord !== home)) s.colonies[p.coord] = colony(p.coord);
    expect(ownsSystem(s, sys)).toBe(false);
    s.factions!.of.combine.trust = 30;
    expect(isFriendly(s, "combine")).toBe(true);
    expect(ownsSystem(s, sys)).toBe(true);
    s.colonies = {};
    expect(ownsSystem(s, sys)).toBe(false);
    s.factions!.of.combine.planets = [sector(4242).find((p) => p.system === 2)!.coord];
    const far = sector(4242).find((p) => p.system === 4)!.coord;
    s.colonies[far] = colony(far);
    expect(isSupplied(s, far)).toBe(true);
    s.factions!.of.combine.trust = 0;
    expect(isSupplied(s, far)).toBe(false);
  });

  it("a save from before the factions meets them on loading and keeps the rest", () => {
    const old = run();
    old.version = 5;
    delete (old as Partial<F.FSave>).factions;
    const s = F.advance(old, T0);
    expect(s.factions!.of.drift.trust).toBe(0);
    expect([s.stock, s.ships, s.stats]).toEqual([old.stock, old.ships, old.stats]);
  });

  describe("alliance", () => {
    const allied = (id: "combine" | "clans" | "drift", seed = 4242) => {
      const s = run(seed);
      for (const f of Object.values(s.factions!.of)) f.trust = 50;
      return D.sealAlliance(s, id, T0);
    };
    /** Heat 12 calls a raid as soon as a landing adds to it. */
    const raided = (s: F.FSave) => {
      s.heat = 11.5; s.heatAt = T0;
      const c = sector(s.seed).find((p) => p.owner === "remnant" && p.system === 3 && !factionAt(s, p.coord))!.coord;
      const t = F.launch(s, c, { escort: 40, striker: 30, lander: 2 }, T0, 3, { choice: "plunder" });
      return F.advance(t, t.fleets[0].arrivesAt);
    };

    it("needs 50 trust, allows one ally, and cools the others", () => {
      expect(() => D.sealAlliance(run(), "clans", T0)).toThrow(/50 trust/);
      const s = allied("clans");
      expect(Object.values(s.factions!.of).map((f) => f.trust)).toEqual([35, 50, 35]);
      expect(() => D.sealAlliance(s, "drift", T0)).toThrow(/already/);
      expect(D.giveGift(s, "drift", T0).factions!.of.drift.trust).toBe(39);
    });

    it("your ally thins out raids, and the Drift warns you earlier", () => {
      const alone = raided(run()).incoming!, clans = raided(allied("clans")).incoming!, drift = raided(allied("drift")).incoming!;
      expect(alone).toBeTruthy();
      expect(clans.force.drone).toBeLessThan(drift.force.drone!);
      expect(drift.force.drone).toBeLessThan(alone.force.drone!);
      expect(drift.arrivesAt - drift.launchedAt - (alone.arrivesAt - alone.launchedAt)).toBe(4 * H);
    });

    it("the Combine pays back half of what raiders steal", () => {
      const hit = (s: F.FSave) => {
        s.ships = F.fleetSet({});
        s.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
        s.objectivesDone.push("f-friend", "f-ally"); // their Data would change the raiders' haul
        s.incoming = { id: "x", launchedAt: T0, arrivesAt: T0, force: { drone: 30, raider: 20 }, seed: 5 };
        return F.advance(s, T0);
      };
      const a = hit(run()), b = hit(allied("combine"));
      const loot = a.reports[0].loot!.metals!;
      expect(loot).toBeGreaterThan(0);
      expect(b.stock.metals - a.stock.metals).toBe(Math.round(loot / 2));
      expect(b.reports[0].body).toMatch(/paid back half/);
    });

    it("shares a scan every 12 hours, complete ones from the Drift", () => {
      const a = F.advance(allied("clans"), T0 + 24 * H), b = F.advance(allied("drift"), T0 + 24 * H);
      expect(Object.values(a.intel).filter((i) => i.surface)).toHaveLength(2);
      expect(Object.values(a.intel).some((i) => i.defence)).toBe(false);
      expect(Object.values(b.intel).filter((i) => i.surface && i.defence && i.activity)).toHaveLength(2);
      expect(F.advance(run(), T0 + 24 * H).intel).toEqual({});
    });

    it("your ally leaves when trust runs out, and may come back", () => {
      const s = allied("clans");
      s.factions!.of.clans.trust = 19;
      const t = F.advance(s, T0 + 12 * H);
      expect(t.factions!.ally).toBeNull();
      t.factions!.of.clans.trust = 50;
      expect(D.sealAlliance(t, "clans", T0 + 12 * H).factions!.ally!.id).toBe("clans");
    });

    it("breaking it is final for that faction", () => {
      const s = D.breakAlliance(allied("clans"), T0);
      expect(s.factions!.ally).toBeNull();
      expect(Object.values(s.factions!.of).map((f) => f.trust)).toEqual([25, -100, 25]);
      expect(() => D.giveGift(s, "clans", T0)).toThrow(/unopened/);
      expect(() => D.hireWarband(s, T0)).toThrow(/never deal/);
      expect(() => D.sealAlliance(s, "clans", T0)).toThrow(/never trust/);
      react(s, "raidBroken");
      expect(s.factions!.of.clans.trust).toBe(-100);
    });

    it("a save with factions from before alliances keeps their trust", () => {
      const old = run();
      old.version = 6;
      old.factions!.of.drift.trust = 42;
      delete (old.factions as Partial<NonNullable<F.FSave["factions"]>>).ally;
      delete (old.factions as Partial<NonNullable<F.FSave["factions"]>>).betrayed;
      const s = F.advance(old, T0);
      expect(s.factions).toMatchObject({ ally: null, betrayed: [], of: { drift: { trust: 42 } } });
    });
  });
});
