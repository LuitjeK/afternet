import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import type { Colony } from "@/game/frontier/colonies";
import { sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const run = () => {
  const s = F.newFrontier("tester", "", T0, 4242);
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

  it("a save from before standing orders behaves as before", () => {
    const old = run();
    old.version = 4;
    delete (old as Partial<F.FSave>).orders;
    expect(F.advance(old, T0).orders).toEqual({ reinforce: "press", defend: false, arms: false });
  });
});
