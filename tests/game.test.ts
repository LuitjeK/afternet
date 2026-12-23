import { describe, expect, it } from "vitest";
import { BASE_TRICKLE, buildingCost, hourlyRates, storageCap, BUILDINGS, type Levels } from "@/game/config";
import { accrue, hoursToFull, settle, pay, type EconState } from "@/game/economy";

const H = 3_600_000;
const levels = (l: Partial<Levels> = {}): Levels => ({ metal_extractor: 0, mineral_refinery: 0, solar_array: 0, data_uplink: 0, storage_depot: 0, ...l });
const state = (l: Partial<Levels> = {}, stock = { metals: 0, minerals: 0, data: 0 }): EconState => ({ stock, at: 0, levels: levels(l) });

describe("production", () => {
  it("base trickle without buildings", () => {
    expect(accrue(state(), H)).toEqual(BASE_TRICKLE);
  });

  it("energy deficit scales building output but not the trickle", () => {
    const full = hourlyRates(levels({ metal_extractor: 1, solar_array: 1 }));
    const starved = hourlyRates(levels({ metal_extractor: 1 }));
    expect(full.energy.efficiency).toBe(1);
    expect(starved.energy.efficiency).toBe(0);
    expect(starved.metals).toBe(BASE_TRICKLE.metals);
    expect(full.metals).toBeGreaterThan(BASE_TRICKLE.metals);
  });

  it("stops at the storage cap and keeps stock above it", () => {
    const cap = storageCap(0);
    expect(accrue(state({}, { metals: cap - 10, minerals: 0, data: 0 }), 10 * H).metals).toBe(cap);
    expect(accrue(state({}, { metals: cap + 500, minerals: 0, data: 0 }), 10 * H).metals).toBe(cap + 500);
  });

  it("a three-day offline gap equals the sum of its parts", () => {
    const s = state({ metal_extractor: 3, solar_array: 3, storage_depot: 5 });
    const once = accrue(s, 72 * H);
    let step = s;
    for (let h = 1; h <= 72; h++) step = { ...step, stock: accrue(step, h * H), at: h * H };
    expect(step.stock.metals).toBeCloseTo(once.metals, 6);
  });
});

describe("settle", () => {
  it("applies a finished building and uses the new rate only afterwards", () => {
    const s = state({ solar_array: 5, storage_depot: 5 });
    const { state: out, completed } = settle(s, [{ id: "a", target: "metal_extractor", targetLevel: 1, finishesAt: H }], 2 * H);
    expect(completed).toHaveLength(1);
    expect(out.levels.metal_extractor).toBe(1);
    const lvl1 = hourlyRates(out.levels).metals;
    expect(out.stock.metals).toBeCloseTo(BASE_TRICKLE.metals + lvl1, 6);
    expect(out.at).toBe(2 * H);
  });

  it("ignores jobs not yet due and is idempotent", () => {
    const jobs = [{ id: "a", target: "solar_array", targetLevel: 1, finishesAt: 5 * H }];
    const a = settle(state(), jobs, H);
    expect(a.completed).toHaveLength(0);
    const b = settle(a.state, jobs, H);
    expect(b.state.stock).toEqual(a.state.stock);
  });

  it("refuses to spend more than you have", () => {
    const cost = buildingCost(BUILDINGS[0], 1);
    expect(() => pay({ metals: 0, minerals: 0, data: 0 }, cost)).toThrow();
  });
});

describe("room in storage", () => {
  it("says how long until a stockpile is full", () => {
    expect(hoursToFull(1000, 500, 5000)).toBe(8);
    expect(hoursToFull(5000, 500, 5000)).toBe(0);
    expect(hoursToFull(6000, 500, 5000)).toBe(0);
    expect(hoursToFull(1000, 0, 5000)).toBeNull();
  });
});
