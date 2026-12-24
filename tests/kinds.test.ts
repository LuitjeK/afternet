import { describe, expect, it } from "vitest";
import * as C from "@/game/frontier/colonies";
import { ROLES, SYSTEM_COUNT, UNITS } from "@/game/frontier/config";
import * as F from "@/game/frontier/engine";
import { compareLandings, forecastLanding } from "@/game/frontier/forecast";
import { APT, INEPT, KINDS, SHIFTS, SHIFT_WARNING_H, aptitude, featureAt, featureHinted, featureKnown, kindOf, shiftAt, stir, terrainOf, theirGround, yourGround, type Terrain } from "@/game/frontier/kinds";
import { planetAt, sector } from "@/game/frontier/sector";
import { coming } from "@/game/frontier/timeline";
import { lifted, start } from "./help";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 24, 8), SEED = 4242;
const plain = { attack: 1, hull: 1, shield: 0, first: false } as Parameters<typeof yourGround>[0];
const colony = (s: F.FSave, coord: string, role: C.Colony["role"], level = 4) => { s.colonies[coord] = { coord, role, level, bulwark: 0, guard: F.fleetSet({}), queue: [], since: T0 - 90 * H } as unknown as C.Colony; };
const near = sector(SEED).filter((p) => p.system === 1 && p.owner !== "home");

describe("What a planet is made for", () => {
  it("every kind in the sector has one strong and one weak role, and every role has a home", () => {
    for (let seed = 1; seed < 40; seed++) for (const p of sector(seed)) if (p.owner !== "home") expect(KINDS[p.kind], p.kind).toBeDefined();
    for (const k of Object.values(KINDS)) expect(k.good).not.toBe(k.bad);
    expect(new Set(Object.values(KINDS).map((k) => k.good)).size).toBe(ROLES.length);
    expect(new Set(Object.values(KINDS).map((k) => k.bad)).size).toBe(ROLES.length);
  });

  it("the strong role gives 40% more and the weak one 30% less", () => {
    for (const p of near) {
      const s = start(T0), base = (role: C.Colony["role"]) => C.worth(s, p.coord, role);
      expect(base(kindOf(s, p.coord).good)).toBe(APT);
      expect(base(kindOf(s, p.coord).bad)).toBe(INEPT);
      expect(ROLES.filter((r) => aptitude(s, p.coord, r.id) === 1)).toHaveLength(ROLES.length - 2);
    }
  });

  it("the ground joins the fight, for both sides", () => {
    expect(theirGround(plain, "magma").vs!.drone!.lander).toBeCloseTo(1.4 * (UNITS.drone.vs?.lander ?? 1));
    expect(yourGround(plain, "loose", "siege").vs!.striker!.turret).toBeCloseTo(1.25 * (UNITS.striker.vs?.turret ?? 1));
    expect(yourGround(plain, "bunker", "storm").hull).toBe(0.85);
    expect(yourGround(plain, "bunker", "siege").hull).toBe(1);
    expect(yourGround(plain, "static", "precision").attack).toBe(0.9);
  });

  it("a siege is shorter where they depend on supplies, and quieter in a storm", () => {
    const s = lifted(start(T0)), at = (t: Terrain) => sector(SEED).find((p) => p.owner === "remnant" && p.system < SYSTEM_COUNT && terrainOf(s, p.coord) === t)!.coord;
    const look = (c: string) => { s.intel[c] = F.fullIntel(s, c, T0, "test"); return F.approachFor(s, { approach: "siege", grit: 1 }, c); };
    expect(look(at("deep")).wait).toBe(7);
    expect(look(at("magma")).wait).toBe(12);
    expect(look(at("static")).help).toBeLessThan(look(at("magma")).help);
  });

  it("each scan tells something else", () => {
    const p = sector(SEED).find((x) => x.owner === "remnant" && x.system === 2)!, texts = (["surface", "defence", "activity"] as const).map((kind) => {
      let s = lifted(start(T0)); s.levels.scanner_array = 3; s.stock.data = 5000;
      s = F.scan(s, kind, p.coord, T0);
      s = F.advance(s, T0 + 5 * H);
      return s.reports.map((r) => r.body).join(" ");
    });
    expect(texts[0]).toContain("Made ");
    expect(texts[1]).not.toContain("Made ");
    expect(texts[2]).toContain(KINDS[p.kind].life);
  });
});

describe("Rare finds", () => {
  it("about one planet in six has one, always the same", () => {
    let n = 0, all = 0;
    for (let seed = 1; seed < 60; seed++) for (const p of sector(seed)) if (p.owner !== "home" && p.system < SYSTEM_COUNT) { all++; if (featureAt({ seed }, p.coord)) n++; }
    expect(n / all).toBeGreaterThan(0.13);
    expect(n / all).toBeLessThan(0.21);
    expect(featureAt({ seed: 7 }, "7:3:2")).toBe(featureAt({ seed: 7 }, "7:3:2"));
  });

  it("a surface scan hints, an activity scan tells", () => {
    const s = start(T0), p = sector(SEED).find((x) => featureAt(s, x.coord))!;
    expect(featureKnown(s, p.coord)).toBeNull();
    const all = F.fullIntel(s, p.coord, T0, "test");
    s.intel[p.coord] = { surface: all.surface };
    expect(featureHinted(s, p.coord)).toBe(true);
    s.intel[p.coord] = all;
    expect(featureKnown(s, p.coord)).toBe(featureAt(s, p.coord));
  });

  it("works while you hold the planet and a supply line reaches it", () => {
    let seed = 1;
    const find = (id: string) => { for (; seed < 5000; seed++) { const p = sector(seed).find((x) => x.system === 1 && x.owner !== "home" && featureAt({ seed }, x.coord) === id); if (p) return p.coord; } throw new Error(id); };
    const coord = find("crystals"), s = start(T0, seed);
    const before = C.economyExtra(s).flat.data;
    colony(s, coord, "fortress");
    expect(C.economyExtra(s).flat.data).toBeGreaterThanOrEqual(before + 8);
    s.colonies[coord].occupier = { drone: 3 };
    expect(C.economyExtra(s).flat.data).toBe(before);
  });
});

describe("Planets change", () => {
  const erupting = () => { const s = lifted(start(T0)), coord = near.find((p) => terrainOf(s, p.coord) === "magma")?.coord ?? sector(SEED).find((p) => p.system === 2 && terrainOf(s, p.coord) === "magma")!.coord; s.world!.shifts = [{ coord, id: "eruption", from: T0 + 5 * H, until: T0 + 53 * H }]; return { s, coord }; };

  it("is announced days ahead, starts, ends, and everything is as it was", () => {
    const s = lifted(start(T0));
    stir(s, T0);
    const x = s.world!.shifts![0], role = kindOf(s, x.coord).good;
    expect(x.from).toBe(T0 + SHIFT_WARNING_H * H);
    expect(s.log.some((l) => l.text.includes("is changing"))).toBe(true);
    expect(coming(s, T0).some((e) => e.id === `shift${x.coord}`)).toBe(true);
    const plainWorth = C.worth(s, x.coord, role), on = structuredClone(s);
    on.world!.shifts![0].on = true;
    expect(C.worth(on, x.coord, role)).not.toBe(plainWorth);
    const after = F.advance(s, x.until + 1);
    expect(shiftAt(after, x.coord)?.from).not.toBe(x.from);
  });

  it("nobody lands on an open crust, and the forecast of a freeze is what you meet", () => {
    const { s, coord } = erupting();
    s.ships = F.fleetSet({ escort: 40, lander: 4 }); s.stock = { metals: 9e4, minerals: 9e4, data: 9e3 };
    s.world!.shifts![0].from = T0;
    expect(() => F.launch(s, coord, { escort: 10 }, T0, 1, undefined, undefined, false, { approach: "storm" })).toThrow(/crust/);
    s.world!.shifts = [];
    expect(() => F.launch(s, coord, { escort: 10 }, T0, 1, undefined, undefined, false, { approach: "storm" })).not.toThrow();
  });

  it("a mine under an open crust gives 70% more, anything else less", () => {
    const { s, coord } = erupting(), mine = C.roleIncome(s, coord, "mine", 4).metals;
    s.world!.shifts![0].on = true;
    expect(C.roleIncome(s, coord, "mine", 4).metals / mine).toBeCloseTo(SHIFTS.eruption.best![1], 1);
  });

  it("what you scanned moves along with the change", () => {
    const s = lifted(start(T0)), p = sector(SEED).find((x) => x.owner === "remnant" && x.system < SYSTEM_COUNT && terrainOf(s, x.coord) === "deep" && x.drones > 8)!;
    s.intel[p.coord] = F.fullIntel(s, p.coord, T0, "test");
    s.world!.shifts = [{ coord: p.coord, id: "freeze", from: T0 + H, until: T0 + 73 * H }];
    const cold = F.advance(s, T0 + H + 1), real = F.garrisonNow(cold, p.coord, T0 + H + 1), known = cold.intel[p.coord].defence!;
    expect(known.drones).toBeLessThan(s.intel[p.coord].defence!.drones);
    expect(Math.abs(known.drones - (real.drones))).toBeLessThanOrEqual(1);
    const send = { escort: 6, striker: 6 };
    expect(forecastLanding(cold, p.coord, send, undefined, {}, T0 + H)!.win).toBeGreaterThanOrEqual(forecastLanding(s, p.coord, send, undefined, {}, T0)!.win);
    expect(compareLandings(cold, p.coord, send, undefined, {}, T0 + H)).toHaveLength(3);
  });

  it("a save from before this rule goes on as if nothing happened", () => {
    const s = start(T0);
    delete s.world!.shifts; delete s.world!.nextShiftAt; delete s.world!.shiftCount;
    const t = F.advance(JSON.parse(JSON.stringify(s)), T0 + 9 * 24 * H);
    expect(t.world!.shiftCount).toBeGreaterThan(0);
    expect(planetAt(SEED, t.world!.shifts?.[0]?.coord ?? near[0].coord)).toBeDefined();
  });
});
