import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { factionAt, factionTick, friendlySystems, isFriendly } from "@/game/frontier/factions";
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
});
