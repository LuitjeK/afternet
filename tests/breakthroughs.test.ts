import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { BREAKTHROUGHS, MAX_BREAKTHROUGHS, breakDef, makeOffer, remnantTakes, type BreakId } from "@/game/frontier/breakthroughs";
import { economyExtra, isSupplied, type Colony } from "@/game/frontier/colonies";
import { battle } from "@/game/frontier/combat";
import { sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const rich = (mine: BreakId[] = [], theirs: BreakId[] = []) => {
  const s = F.newFrontier("tester", "", T0, 4242);
  s.stock = { metals: 90_000, minerals: 90_000, data: 90_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 10 });
  s.lab.mine = mine; s.lab.theirs = theirs;
  if (mine.length) s.objectivesDone = ["f-break"];
  return s;
};
const planet = (s: F.FSave, sys: number, owner = "remnant") => sector(s.seed).find((p) => p.system === sys && p.owner === owner)!.coord;
const colony = (coord: string, more: Partial<Colony> = {}): Colony =>
  ({ coord, role: "mine", level: 3, bulwark: 1, since: T0, guard: F.fleetSet({ escort: 0, striker: 0, lander: 0 }), queue: [], occupier: null, ...more });
/** Win a landing and give an order; returns the save when the fleet is home. */
function raidPlanet(s: F.FSave, coord: string, order: F.LandingOption) {
  s = F.launch(s, coord, { escort: 40, striker: 30, lander: 4 }, T0, 3);
  const at = s.fleets[0].arrivesAt;
  s = F.advance(s, at);
  return { landed: s, done: F.advance(F.chooseLanding(s, s.fleets[0].id, order, at, "mine"), at + 5 * H) };
}

describe("Breakthroughs", () => {
  it("a study ends in three choices from different areas, the same after a reload", () => {
    let s = F.startStudy(rich(), T0);
    expect(() => F.startStudy(s, T0)).toThrow(/busy/);
    s = F.advance(s, T0 + 6 * H);
    expect(s.lab.offer).toHaveLength(3);
    expect(new Set(s.lab.offer!.map((id) => breakDef(id).area)).size).toBe(3);
    expect(F.advance(s, T0 + 90 * H).lab.offer).toEqual(s.lab.offer);
    expect(makeOffer(s)).toEqual(s.lab.offer);
    expect(() => F.startStudy(s, T0 + 7 * H)).toThrow(/Choose/);
  });

  it("the Remnant takes the one it wants most, or its second choice if you deny it", () => {
    const s = F.advance(F.startStudy(rich(), T0), T0 + 6 * H);
    const [a, b, c] = s.lab.offer!;
    expect(remnantTakes([a, b, c], c)).toBe(a);
    const denied = F.chooseBreakthrough(s, a, T0 + 6 * H);
    expect(denied.lab).toMatchObject({ offer: null, mine: [a], theirs: [b] });
    expect(denied.objectivesDone).toContain("f-break");
    expect(() => F.chooseBreakthrough(denied, c, T0 + 6 * H)).toThrow(/offer/);
  });

  it("a run ends at eight, with nothing held twice", () => {
    let s = rich(), now = T0;
    for (let i = 0; i < MAX_BREAKTHROUGHS; i++) {
      s.stock = { metals: 90_000, minerals: 90_000, data: 90_000 };
      s = F.startStudy(s, now);
      now = s.lab.study!.finishesAt;
      s = F.advance(s, now);
      s = F.chooseBreakthrough(s, s.lab.offer![i % 3], now);
    }
    expect(new Set([...s.lab.mine, ...s.lab.theirs]).size).toBe(16);
    expect(() => F.startStudy(s, now)).toThrow(/all it can/);
    expect(F.raidEtaHours(s)).toBe(8);
    expect(BREAKTHROUGHS).toHaveLength(24);
  });

  it("battle rules: shooting first, screened landers and siege lances", () => {
    const plain = { attack: 1, hull: 1, shield: 0 };
    const start = { escort: 10, lander: 4 }, foe = { drone: 12 };
    const base = battle(start, foe, 5, plain, plain);
    const first = battle(start, foe, 5, { ...plain, first: true }, plain);
    expect(first.attacker.end.escort! + first.attacker.end.lander!).toBeGreaterThan(base.attacker.end.escort! + base.attacker.end.lander!);
    expect(base.attacker.lost.lander).toBeGreaterThan(0);
    expect(battle(start, foe, 5, { ...plain, screen: ["lander", "escort"] }, plain).attacker.lost.lander ?? 0).toBe(0);
    const lances = battle({ escort: 10 }, { turret: 6 }, 5, { ...plain, vs: { escort: { turret: 1 } } }, plain);
    expect(lances.defender.lost.turret ?? 0).toBeGreaterThan(battle({ escort: 10 }, { turret: 6 }, 5, plain, plain).defender.lost.turret ?? 0);
  });

  it("fleet: lifeboats save ships, folded holds and double orders bring more home, long tanks cost nothing", () => {
    const c = planet(rich(), 4);
    const lost = (m: BreakId[]) => raidPlanet(rich(m), c, "leave").landed.stats.shipsLost;
    expect(lost(["lifeboats"])).toBeLessThan(lost([]));
    const home = (m: BreakId[]) => raidPlanet(rich(m), c, "plunder").done.stats.plundered;
    expect(home(["folded_holds"])).toBeGreaterThan(home([]));
    expect(home(["double_orders"])).toBeGreaterThan(home([]));
    expect(F.fleetFuel(rich(["long_tanks"]), c, { escort: 9 }).minerals).toBe(0);
  });

  it("prefab outposts halve the claim and return the lander", () => {
    const { landed } = raidPlanet(rich(["prefabs"]), planet(rich(), 1, "wild"), "leave");
    const f = landed.fleets[0];
    const s = F.chooseLanding(landed, f.id, "claim", f.landedAt!, "mine");
    expect(s.fleets[0].claim!.until - f.landedAt!).toBe(H);
    expect(F.advance(s, T0 + 9 * H).ships.lander).toBe(10);
  });

  it("ghost convoys supply everyone, open archives add Data", () => {
    const far = planet(rich(), 5);
    const s = rich(["ghost_convoys"]), t = rich();
    s.colonies[far] = colony(far); t.colonies[far] = colony(far);
    expect([isSupplied(s, far), isSupplied(t, far)]).toEqual([true, false]);
    s.lab.mine.push("open_archives");
    expect(economyExtra(s).flat.data).toBe(9);
  });

  it("resistance frees an occupied colony after a day, bunkers keep its levels", () => {
    const c = planet(rich(), 1, "wild");
    const s = rich(["resistance", "deep_bunkers"]);
    s.colonies[c] = colony(c);
    s.incoming = { id: "x", launchedAt: T0, arrivesAt: T0 + 8 * H, force: { drone: 40, raider: 4 }, seed: 7, target: c };
    const fell = F.advance(s, T0 + 9 * H);
    expect(fell.colonies[c].occupier).not.toBeNull();
    expect(fell.colonies[c]).toMatchObject({ level: 3, bulwark: 1 });
    expect(F.advance(s, T0 + 31 * H).colonies[c].occupier).not.toBeNull();
    expect(F.advance(s, T0 + 33 * H).colonies[c].occupier).toBeNull();
  });

  it("choosing resistance starts the day from that moment for colonies already lost", () => {
    const c = planet(rich(), 1, "wild");
    const s = rich();
    s.colonies[c] = colony(c, { occupier: { drone: 4 } });
    s.lab.offer = ["jammers", "resistance", "prefabs"];
    const t = F.chooseBreakthrough(s, "resistance", T0 + 50 * H);
    expect(F.advance(t, T0 + 73 * H).colonies[c].occupier).not.toBeNull();
    expect(F.advance(t, T0 + 75 * H).colonies[c].occupier).toBeNull();
  });

  it("a deep scan does the work of all three", () => {
    const c = planet(rich(), 2);
    let s = F.scan(rich(["deep_scan"]), "surface", c, T0, 1);
    s = F.advance(s, T0 + 2 * H);
    expect(Object.keys(s.intel[c]).sort()).toEqual(["activity", "defence", "surface"]);
    expect(F.planets(s).find((p) => p.coord === c)!.defence!.exact).toBe(true);
  });

  it("matter exchange swaps three for one, and only when you hold it", () => {
    expect(() => F.exchange(rich(), "metals", "data", 300, T0)).toThrow(/need/);
    const s = F.exchange(rich(["matter_exchange"]), "metals", "data", 301, T0);
    expect(s.stock).toMatchObject({ metals: 89_700, data: 90_100 });
    expect(() => F.exchange(s, "metals", "metals", 300, T0)).toThrow();
  });

  it("what the Remnant holds makes it harder", () => {
    const c = planet(rich(), 3), a = rich(), b = rich([], ["deep_bunkers", "silent_vaults", "jammers", "early_warning", "matter_exchange", "double_orders"]);
    expect(F.garrisonNow(b, c, T0).turrets).toBe(F.garrisonNow(a, c, T0).turrets + 2);
    expect(F.lootNow(b, c, T0).metals).toBeLessThan(F.lootNow(a, c, T0).metals);
    expect(F.reinforceChance(b, c, T0)).toBeGreaterThan(F.reinforceChance(a, c, T0));
    expect([F.heatLimit(b), F.plunderHeat(b), F.raidShare(b)]).toEqual([3, 3, 0.4]);
  });

  it("a second crew makes room for five orders", () => {
    let s = rich(["second_crew"]);
    for (let i = 0; i < 5; i++) s = F.upgrade(s, "gun_platform", T0);
    expect(() => F.upgrade(s, "gun_platform", T0)).toThrow(/5 orders/);
  });

  it("a save from before breakthroughs keeps its research, also what was still running", () => {
    const old = rich();
    old.version = 2;
    old.tech = { targeting: 2, cargo_holds: 1 };
    old.queues = [{ id: "q9", kind: "research", target: "plating", targetLevel: 1, startedAt: T0, finishesAt: T0 + H }];
    delete (old as Partial<F.FSave>).lab;
    const s = F.advance(old, T0 + 2 * H);
    expect(s.version).toBe(F.F_SAVE_VERSION);
    expect(s.tech).toEqual({ targeting: 2, cargo_holds: 1, plating: 1 });
    expect(s.lab).toEqual({ study: null, offer: null, mine: [], theirs: [] });
    expect(F.shipCargo(s, "lander")).toBe(313);
  });
});
