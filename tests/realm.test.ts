import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { economyExtra, isSupplied, ownsSystem, turretsAt, type Colony } from "@/game/frontier/colonies";
import { MAX_COLONIES, type RoleId } from "@/game/frontier/config";
import { sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const rich = () => {
  const s = F.newFrontier("tester", "", T0, 4242);
  s.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 10 });
  return s;
};
const inSystem = (s: F.FSave, sys: number) => sector(s.seed).filter((p) => p.system === sys && p.owner !== "home");
const colony = (coord: string, role: RoleId = "mine", more: Partial<Colony> = {}): Colony =>
  ({ coord, role, level: 1, bulwark: 0, since: T0, guard: F.fleetSet({ escort: 0, striker: 0, lander: 0 }), queue: [], occupier: null, ...more });
const raidOn = (s: F.FSave, coord: string, drone: number) => {
  s.incoming = { id: "x1", launchedAt: T0, arrivesAt: T0 + 8 * H, force: { drone, raider: 1 }, seed: 7, target: coord };
};

/** Land on a planet and claim it; returns the save right after the order. */
function claim(s: F.FSave, coord: string, seed: number, role: RoleId = "mine") {
  s = F.launch(s, coord, { escort: 30, striker: 20, lander: 2 }, T0, seed);
  const at = s.fleets[0].arrivesAt;
  s = F.advance(s, at);
  expect(s.fleets[0].phase).toBe("landed");
  return { s: F.chooseLanding(s, s.fleets[0].id, "claim", at, role), at };
}

describe("Realm", () => {
  it("claims an unclaimed planet: pays, holds it, leaves one lander behind", () => {
    const p = inSystem(rich(), 1)[0];
    const start = rich();
    const r = claim(start, p.coord, 3);
    let s = r.s;
    expect(s.stock.metals).toBeLessThan(start.stock.metals);
    expect(s.fleets[0].claim!.strike).toBeUndefined();
    expect(s.colonies[p.coord]).toBeUndefined();
    s = F.advance(s, r.at + 12 * H);
    expect(s.colonies[p.coord]).toMatchObject({ role: "mine", level: 1, occupier: null });
    expect(s.ships.lander).toBe(9);
    expect(s.objectivesDone).toContain("f-claim");
  });

  it("a claim needs a role, a lander and a free slot", () => {
    let s = rich();
    const [a] = inSystem(s, 1);
    s = F.launch(s, a.coord, { escort: 2 }, T0, 3);
    const at = s.fleets[0].arrivesAt;
    s = F.advance(s, at);
    expect(() => F.chooseLanding(s, s.fleets[0].id, "claim", at, "mine")).toThrow(/lander/);
    s.fleets[0].ships.lander = 1;
    expect(() => F.chooseLanding(s, s.fleets[0].id, "claim", at)).toThrow(/role/);
    for (const p of sector(s.seed).filter((x) => x.owner !== "home" && x.coord !== a.coord).slice(0, MAX_COLONIES)) s.colonies[p.coord] = colony(p.coord);
    expect(() => F.chooseLanding(s, s.fleets[0].id, "claim", at, "mine")).toThrow(/8 colonies/);
  });

  it("the Remnant can strike back during a claim, and wins it if no lander survives", () => {
    const p = inSystem(rich(), 2).find((x) => x.owner === "remnant")!;
    let struck = 0, quiet = 0;
    for (let seed = 1; seed < 60 && !(struck && quiet); seed++) {
      const { s, at } = claim(rich(), p.coord, seed);
      const strike = s.fleets[0].claim!.strike;
      if (!strike) { quiet++; expect(F.advance(s, at + 9 * H).colonies[p.coord]).toBeDefined(); continue; }
      struck++;
      expect(strike.at).toBeLessThan(s.fleets[0].claim!.until);
      s.fleets[0].ships = F.fleetSet({ escort: 0, striker: 0, lander: 1 });
      strike.drones = 40;
      const after = F.advance(s, at + 9 * H);
      expect(after.colonies[p.coord]).toBeUndefined();
      expect(after.reports.some((r) => r.title.startsWith("Claim lost"))).toBe(true);
    }
    expect(struck).toBeGreaterThan(0);
    expect(quiet).toBeGreaterThan(0);
  });

  it("supply runs along lanes: cut the middle and the far colony sends nothing", () => {
    const s = rich();
    const near = inSystem(s, 2)[0].coord, far = inSystem(s, 4)[0].coord;
    s.colonies = { [near]: colony(near), [far]: colony(far) };
    expect(isSupplied(s, far)).toBe(true);
    const both = economyExtra(s).flat.metals;
    s.colonies[near].occupier = { drone: 3 };
    expect(isSupplied(s, far)).toBe(false);
    expect(both).toBeGreaterThan(0);
    expect(economyExtra(s).flat.metals).toBe(0);
  });

  it("a colony that joins halfway only pays from that moment on", () => {
    const base = rich(), mine = rich();
    const [p] = inSystem(mine, 1);
    base.stock.metals = mine.stock.metals = 0;
    mine.colonies[p.coord] = colony(p.coord);
    const rate = economyExtra(mine).flat.metals;
    const gain = F.advance(mine, T0 + 2 * H).stock.metals - F.advance(base, T0 + 2 * H).stock.metals;
    expect(Math.abs(gain - 2 * rate)).toBeLessThan(2);
  });

  it("owning a whole system gives its bonus and the right to name it", () => {
    let s = rich();
    expect(() => F.nameSystem(s, 1, "Hearthlight", T0)).toThrow();
    for (const p of inSystem(s, 1)) s.colonies[p.coord] = colony(p.coord);
    expect(ownsSystem(s, 1)).toBe(true);
    expect(economyExtra(s).mult).toBeCloseTo(1.15);
    s = F.nameSystem(s, 1, "Hearthlight", T0);
    expect(s.systemNames[1]).toBe("Hearthlight");
    expect(() => F.nameSystem(s, 1, "<b>", T0)).toThrow();
  });

  it("a raid takes an undefended colony but not a fortified one, and never the base", () => {
    let s = rich();
    const c = inSystem(s, 1)[0].coord;
    s.colonies[c] = colony(c, "mine", { level: 3 });
    raidOn(s, c, 20);
    const levels = { ...s.levels };
    s = F.advance(s, T0 + 9 * H);
    expect(s.colonies[c].occupier).not.toBeNull();
    expect(s.colonies[c].level).toBe(2);
    expect(s.levels).toEqual(levels);
    expect(() => F.developColony(s, c, "role", T0 + 9 * H)).toThrow(/Free it/);

    let t = rich();
    t.colonies[c] = colony(c, "fortress", { level: 4, bulwark: 4 });
    expect(turretsAt(t, c)).toBe(21);
    raidOn(t, c, 8);
    t = F.advance(t, T0 + 9 * H);
    expect(t.colonies[c].occupier).toBeNull();
  });

  it("an occupied colony can be freed, and the fleet stays as its guard until called home", () => {
    let s = rich();
    const c = inSystem(s, 1)[0].coord;
    s.colonies[c] = colony(c, "mine", { occupier: { drone: 4, turret: 2 } });
    s = F.launch(s, c, { escort: 20, striker: 10 }, T0, 5);
    s = F.advance(s, T0 + 6 * H);
    expect(s.colonies[c].occupier).toBeNull();
    expect(s.stats.liberated).toBe(1);
    const guard = F.shipCount(s.colonies[c].guard);
    expect(guard).toBeGreaterThan(0);
    const home = F.shipCount(s.ships);
    s = F.advance(F.guardHome(s, c, T0 + 6 * H), T0 + 12 * H);
    expect(F.shipCount(s.ships)).toBe(home + guard);
  });

  it("queues hold three orders that run one after the other; cancelling refunds the last", () => {
    let s = rich();
    s = F.upgrade(s, "gun_platform", T0);
    s = F.upgrade(s, "gun_platform", T0);
    const before = s.stock.metals;
    s = F.upgrade(s, "shipyard", T0);
    const [a, b, c] = s.queues;
    expect(b.targetLevel).toBe(a.targetLevel + 1);
    expect([b.startedAt, c.startedAt]).toEqual([a.finishesAt, b.finishesAt]);
    expect(() => F.upgrade(s, "shipyard", T0)).toThrow(/full/);
    s = F.cancelBuilding(s, T0);
    expect(s.stock.metals).toBe(before);
    const done = F.advance(s, b.finishesAt);
    expect(done.levels.gun_platform).toBe(b.targetLevel);
    expect(done.queues).toHaveLength(0);
  });

  it("a week away gives the same result in one jump as in small steps", () => {
    const s = rich();
    const [p, q] = inSystem(s, 1);
    s.colonies = { [p.coord]: colony(p.coord), [q.coord]: colony(q.coord, "archive") };
    raidOn(s, p.coord, 20);
    let step = F.developColony(F.upgrade(s, "gun_platform", T0), p.coord, "bulwark", T0);
    const jump = F.advance(step, T0 + 168 * H);
    for (let h = 1; h <= 168; h++) step = F.advance(step, T0 + h * H);
    expect(step.colonies).toEqual(jump.colonies);
    expect(step.levels).toEqual(jump.levels);
    expect(Math.abs(step.stock.metals - jump.stock.metals)).toBeLessThan(1);
  });

  it("a save from before the realm keeps everything and gains the new fields", () => {
    const old = rich() as unknown as Record<string, unknown>;
    old.version = 1;
    delete old.colonies; delete old.systemNames; delete old.visit;
    const s = F.advance(old as unknown as F.FSave, T0 + H);
    expect(s.version).toBe(F.F_SAVE_VERSION);
    expect(s.colonies).toEqual({});
    expect(s.ships).toEqual(rich().ships);
    expect(F.isFSave(old)).toBe(true);
  });
});
