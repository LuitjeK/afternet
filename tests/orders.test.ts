import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { start } from "./help";
import type { Colony } from "@/game/frontier/colonies";
import { sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const run = () => {
  const s = start(T0, 4242);
  s.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 6 });
  return s;
};
const planet = (sys: number, owner = "remnant") => sector(4242).find((p) => p.system === sys && p.owner === owner)!.coord;
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 1, bulwark: 1, since: T0 - 48 * H, guard: F.fleetSet({ escort: 1 }), queue: [], occupier: null });
const army = { escort: 40, striker: 30, lander: 2 };

describe("Standing orders", () => {
  it("a fleet carries out its landing order by itself", () => {
    const c = planet(3);
    const s = F.launch(run(), c, army, T0, 3, { choice: "plunder" });
    const t = F.advance(s, s.fleets[0].arrivesAt);
    expect(t.fleets[0].phase).toBe("back");
    expect(t.fleets[0].cargo.metals).toBeGreaterThan(0);
    const wait = F.launch(run(), c, army, T0, 3);
    expect(F.advance(wait, wait.fleets[0].arrivesAt).fleets[0].phase).toBe("landed");
  });

  it("can claim with a role, and pays for it on landing", () => {
    const c = planet(1, "wild");
    expect(() => F.launch(run(), c, { lander: 1 }, T0, 3, { choice: "claim" })).toThrow(/role/);
    const s = F.launch(run(), c, { escort: 1, lander: 1 }, T0, 3, { choice: "claim", role: "archive" });
    expect(F.advance(s, T0 + 5 * H).colonies[c]).toMatchObject({ role: "archive", level: 1 });
  });

  it("says so when no lander survived to claim the planet, and when nobody gave an order", () => {
    const c = planet(3), send = { escort: 10, striker: 10, lander: 1 };
    let told = false;
    for (let seed = 1; seed < 80 && !told; seed++) {
      const s = F.launch(run(), c, send, T0, seed, { choice: "claim", role: "mine" }), land = s.fleets[0].arrivesAt, t = F.advance(s, land), f = t.fleets[0];
      if (f.phase !== "landed" || f.ships.lander) continue;
      told = true;
      expect(t.reports.find((r) => r.kind === "battle")!.body).toMatch(/lander was shot down, so this fleet can't claim the planet.*decide what to do there/);
      expect(F.advance(t, land + 12 * H).reports.find((r) => r.kind === "landing")!.body).toMatch(/^No orders came for 12 h/);
    }
    expect(told).toBe(true);
  });

  it("stays and claims by itself once you can pay, however long that takes", () => {
    const c = planet(1, "wild"), poor = run();
    const s = F.launch(poor, c, { escort: 1, lander: 1 }, T0, 3, { choice: "claim", role: "mine" });
    s.stock = { metals: 0, minerals: 0, data: 0 };
    const price = F.nextClaimCost(s), land = s.fleets[0].arrivesAt;
    let t = F.advance(s, land);
    expect(t.fleets[0]).toMatchObject({ phase: "landed", waitClaim: "mine" });
    t.stock.metals = -400 * 30; // thirty hours of income short: longer than orders normally keep
    let at = land;
    while (t.fleets[0]?.phase === "landed" && at < land + 20 * 24 * H) { at += H; t = F.advance(t, at); if (t.fleets[0].phase === "landed") expect(t.fleets[0].waitClaim).toBe("mine"); }
    expect(at - land).toBeGreaterThan(12 * H);
    expect(t.fleets[0]).toMatchObject({ phase: "holding", claim: { role: "mine" }, waitClaim: undefined });
    expect(t.stock.metals).toBeGreaterThanOrEqual(0);
    expect(t.stock.metals).toBeLessThan(price.metals! * 5);
    expect(F.advance(t, at + 12 * H).colonies[c]).toMatchObject({ role: "mine", level: 1 });
  });

  it("the outcome doesn't depend on how often you look, and another order ends the wait", () => {
    const c = planet(1, "wild");
    let s = F.launch(run(), c, { escort: 1, lander: 1 }, T0, 3);
    s.stock = { metals: 0, minerals: 0, data: 0 };
    const land = s.fleets[0].arrivesAt;
    s = F.advance(s, land);
    const w = F.chooseLanding(s, s.fleets[0].id, "claim", land, "mine");
    expect(w.fleets[0]).toMatchObject({ phase: "landed", waitClaim: "mine" });
    let steps = w;
    for (let at = land; at <= land + 10 * H; at += 7 * 60_000) steps = F.advance(steps, at);
    const once = F.advance(w, land + 10 * H), often = F.advance(steps, land + 10 * H);
    expect(once.colonies[c]?.since ?? once.fleets[0]?.claim?.until).toBe(often.colonies[c]?.since ?? often.fleets[0]?.claim?.until);
    expect(once.fleets[0]?.phase === "landed").toBe(false);
    const gone = F.chooseLanding(w, w.fleets[0].id, "leave", land + 60_000);
    expect(gone.fleets[0]).toMatchObject({ phase: "back", waitClaim: undefined });
  });

  it("says it waits for a colony slot when all are taken, and claims once one is free", () => {
    const c = planet(1, "wild"), s = F.launch(run(), c, { escort: 1, lander: 1 }, T0, 3), land = s.fleets[0].arrivesAt;
    s.stock = { metals: 0, minerals: 0, data: 0 };
    let t = F.advance(s, land);
    t = F.chooseLanding(t, t.fleets[0].id, "claim", land, "mine");
    expect(F.claimWaitsFor(t)).toBe("money");
    const taken = sector(4242).filter((p) => p.owner === "remnant").slice(0, 8).map((p) => p.coord);
    for (const x of taken) t.colonies[x] = { ...colony(x), since: land };
    t.stock = { metals: 50_000, minerals: 50_000, data: 0 };
    t = F.advance(t, land + 30 * 60_000);
    expect(t.fleets[0]).toMatchObject({ phase: "landed", waitClaim: "mine" });
    expect(F.claimWaitsFor(t)).toBe("slot");
    expect(F.landingOptions(t, t.fleets[0], land + 30 * 60_000)[0]).toMatchObject({ ok: false, later: false, why: F.SLOTS_FULL });
    const shown = F.claimPrice(t, t.fleets[0]);
    t = F.abandonColony(t, taken[0], land + 31 * 60_000);
    expect(F.claimPrice(t, t.fleets[0])).toEqual(shown);
    expect(F.advance(t, land + 40 * 60_000).fleets[0]).toMatchObject({ phase: "holding", claim: { role: "mine" } });
  });

  it("waits for the player when the order isn't possible", () => {
    const s = F.launch(run(), planet(3), army, T0, 3, { choice: "sabotage" });
    const t = F.advance(s, s.fleets[0].arrivesAt);
    expect(t.fleets[0]).toMatchObject({ phase: "landed", order: undefined });
    expect(t.log.some((l) => /couldn't follow/.test(l.text))).toBe(true);
  });

  it("turns back for reinforcements: never, when strong, or always", () => {
    const c = planet(3);
    const phase = (reinforce: F.Orders["reinforce"], drones: number) => {
      let s = F.setOrders(run(), { reinforce }, T0);
      s = F.launch(s, c, army, T0, 3);
      const f = s.fleets[0], noticeAt = T0 + 0.5 * H;
      f.reinforce = { noticeAt, drones, seen: false };
      const t = F.advance(s, noticeAt);
      return [t.fleets[0].phase, t.fleets[0].returnsAt];
    };
    expect(phase("press", 99)[0]).toBe("out");
    expect(phase("careful", 2)[0]).toBe("out");
    expect(phase("careful", 99)).toEqual(["back", T0 + H]);
    expect(phase("retreat", 1)[0]).toBe("back");
  });

  /** Raise heat until a raid heads for the colony. */
  const raided = (orders: Partial<F.Orders>, path = false) => {
    for (let seed = 1; seed < 60; seed++) {
      let s = run();
      const home = planet(1, "wild");
      s.colonies[home] = colony(home);
      s.stats.wins = 1;
      if (path) s = F.choosePath(s, "warden", T0);
      s = F.setOrders(s, orders, T0);
      s.heat = 5; s.heatAt = T0; s.nextId += seed;
      s = F.launch(s, planet(2), { escort: 20, striker: 16 }, T0, 3, { choice: "leave" });
      s = F.advance(s, s.fleets[0].arrivesAt);
      if (s.incoming?.target === home) return { s, home };
    }
    throw new Error("no raid found");
  };

  it("sends half the warships to a raided colony and brings the survivors home", () => {
    const { s, home } = raided({ defend: true });
    const help = s.fleets.find((f) => f.helper)!;
    expect(help.ships).toMatchObject({ escort: 20, striker: 12, lander: 0 });
    expect(help.arrivesAt).toBeLessThan(s.incoming!.arrivesAt);
    const there = F.advance(s, s.incoming!.arrivesAt - 1);
    expect(there.colonies[home].guard.escort).toBe(21);
    const after = F.advance(s, s.incoming!.arrivesAt + 6 * H);
    expect(after.colonies[home].occupier).toBeNull();
    expect(after.colonies[home].guard.striker).toBe(0);
    expect(after.colonies[home].loan).toBeUndefined();
    expect(F.shipCount(after.ships) + F.shipCount(after.colonies[home].guard) + after.stats.shipsLost).toBe(107);
    expect(raided({}).s.fleets.some((f) => f.helper)).toBe(false);
  });

  it("a Warden can have Call to Arms given automatically", () => {
    expect(raided({ arms: true }, true).s.incoming!.rally).toBe(true);
    expect(raided({ arms: false }, true).s.incoming!.rally).toBeUndefined();
    expect(raided({ arms: true }).s.incoming!.rally).toBeUndefined();
  });
});
