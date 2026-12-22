import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { FACTIONS, factionAt, factionTick } from "@/game/frontier/factions";
import { askText, type Ask } from "@/game/frontier/promises";
import { planetAt, sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 22, 12);
const run = (seed = 4242) => {
  const s = F.newFrontier("tester", "", T0, seed);
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 6 });
  s.stats.wins = 1;
  const met = F.advance(s, T0);
  met.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  return met;
};
const base = { id: "p", until: T0 + 36 * H, hours: 24, reward: { data: 100 } };
const ships: Ask = { ...base, kind: "ships", ship: "escort", n: 6 };
const world = (s: F.FSave) => sector(s.seed).find((p) => p.owner === "remnant" && p.system === 3 && !factionAt(s, p.coord))!.coord;
const asked = (a: Ask, id: "combine" | "clans" | "drift" = "clans") => { const s = run(); s.factions!.asks = { [id]: a }; return s; };
const trust = (s: F.FSave) => Object.values(s.factions!.of).map((f) => f.trust);

describe("Promises", () => {
  it("every faction asks now and then, within reach, for as long as you are away", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      let s = run(seed);
      for (let h = 12; h <= 240; h += 12) {
        s = F.advance(s, T0 + h * H);
        for (const [id, a] of Object.entries(s.factions!.asks)) {
          kinds.add(`${id} ${a.kind}`);
          expect(askText(s, a)).not.toMatch(/undefined|NaN/);
          if ("coord" in a) { expect(planetAt(seed, a.coord)!.owner).toBe("remnant"); expect(planetAt(seed, a.coord)!.system).toBeLessThanOrEqual(3); expect(factionAt(s, a.coord)).toBeNull(); }
        }
      }
      expect(trust(s)).toEqual([0, 0, 0]); // ignoring them is free
    }
    expect([...kinds].sort()).toEqual(["clans ships", "clans win", "combine goods", "combine ships", "drift goods", "drift scan"]);
  });

  it("handing over what you promised brings trust and a reward", () => {
    const s = asked(ships);
    expect(() => D.deliver(s, "clans", T0)).toThrow(/promised them nothing/);
    const t = D.deliver(D.promise(s, "clans", T0), "clans", T0 + H);
    expect(trust(t)).toEqual([0, 12, 0]);
    expect(t.ships.escort).toBe(54);
    expect(t.stock.data).toBeGreaterThanOrEqual(5_100);
    expect(t.factions!.asks.clans).toBeUndefined();
    expect(t.factions!.of.clans.kept).toBe(1);
    const poor = D.promise(asked({ ...base, kind: "goods", stock: "metals", n: 60_000 }), "clans", T0);
    expect(() => D.deliver(poor, "clans", T0)).toThrow(/Not enough/);
  });

  it("a broken promise is remembered, once", () => {
    const s = F.advance(D.promise(asked(ships), "clans", T0), T0 + 25 * H);
    expect(trust(s)).toEqual([-3, -15, -3]);
    expect(s.factions!.of.clans.broken).toBe(1);
    s.factions!.asks = { clans: { ...ships, until: T0 + 90 * H } };
    const t = D.deliver(D.promise(s, "clans", T0 + 25 * H), "clans", T0 + 25 * H);
    expect(t.factions!.of.clans.trust).toBe(-15 + 9);
  });

  it("scans and victories keep a promise by themselves", () => {
    const c = world(run());
    const scan = D.promise(asked({ ...base, kind: "scan", coord: c }, "drift"), "drift", T0);
    const seen = F.scan(scan, "defence", c, T0, 1);
    expect(F.advance(seen, seen.scans[0].finishesAt).factions!.of.drift).toMatchObject({ trust: 12, kept: 1 });
    expect(F.advance(F.scan(scan, "surface", c, T0, 1), T0 + 6 * H).factions!.of.drift.kept).toBeUndefined();
    const fly = (s: F.FSave) => { const t = F.launch(s, c, { escort: 40, striker: 30, lander: 2 }, T0, 3); return F.advance(t, t.fleets[0].arrivesAt); };
    expect(fly(D.promise(asked({ ...base, kind: "win", coord: c }), "clans", T0)).factions!.of.clans).toMatchObject({ trust: 15, kept: 1 });
    expect(fly(asked({ ...base, kind: "win", coord: c })).factions!.of.clans.kept).toBeUndefined();
    expect(fly(scan).factions!.of.drift.kept).toBe(1);
  });

  it("the Clans leave the planet you promised to take", () => {
    const s = run(), c = world(s);
    s.factions!.asks = { clans: { ...base, kind: "win", coord: c } };
    for (let i = 0; i < 300; i++) factionTick(s);
    expect(factionAt(s, c)).toBeNull();
  });

  it("a faction you betrayed asks nothing more", () => {
    const s = asked(ships);
    s.factions!.of.clans.trust = 60;
    const t = D.breakAlliance(D.sealAlliance(D.promise(s, "clans", T0), "clans", T0), T0);
    expect(t.factions!.asks.clans).toBeUndefined();
    for (let h = 12; h < 200; h += 12) expect(F.advance(t, T0 + h * H).factions!.asks.clans).toBeUndefined();
  });

  it("an alliance from before promises keeps going", () => {
    const old = run();
    old.version = 7;
    old.factions!.of.drift.trust = 60;
    old.factions!.ally = { id: "drift", since: T0 };
    delete (old.factions as Partial<NonNullable<F.FSave["factions"]>>).asks;
    const s = F.advance(old, T0);
    expect(s.factions).toMatchObject({ asks: {}, ally: { id: "drift" }, of: { drift: { trust: 60 } } });
    expect(FACTIONS.every((f) => s.factions!.of[f.id].broken === undefined)).toBe(true);
  });
});
