import { describe, expect, it } from "vitest";
import { buildingCost, hourlyRates, storageCap, BUILDINGS, type Levels } from "@/game/config";
import { accrue, settle, pay, type EconState } from "@/game/economy";
import { checkLaunch, jumps, missionMinutes, resolve, kkey } from "@/game/missions";

const H = 3_600_000;
const levels = (l: Partial<Levels> = {}): Levels => ({ metal_extractor: 0, mineral_refinery: 0, solar_array: 0, data_uplink: 0, storage_depot: 0, probe_bay: 0, trade_post: 0, deep_array: 0, decoder_lab: 0, relay_beacon: 0, ...l });
const state = (l: Partial<Levels> = {}, stock = { metals: 0, minerals: 0, data: 0 }): EconState => ({ stock, at: 0, levels: levels(l), tech: {} });

describe("production", () => {
  it("base trickle without buildings", () => {
    expect(accrue(state(), H)).toEqual({ metals: 30, minerals: 15, data: 0 });
  });

  it("energy deficit scales building output but not the trickle", () => {
    const full = hourlyRates(levels({ metal_extractor: 1, solar_array: 1 }));
    const starved = hourlyRates(levels({ metal_extractor: 1 }));
    expect(full.energy.efficiency).toBe(1);
    expect(starved.energy.efficiency).toBe(0);
    expect(starved.metals).toBe(30);
    expect(full.metals).toBeGreaterThan(30);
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
    const { state: out, completed } = settle(s, [{ id: "a", kind: "building", target: "metal_extractor", targetLevel: 1, finishesAt: H }], 2 * H);
    expect(completed).toHaveLength(1);
    expect(out.levels.metal_extractor).toBe(1);
    const lvl1 = hourlyRates(out.levels).metals;
    expect(out.stock.metals).toBeCloseTo(30 + lvl1, 6);
    expect(out.at).toBe(2 * H);
  });

  it("ignores jobs not yet due and is idempotent", () => {
    const jobs = [{ id: "a", kind: "research" as const, target: "survey_optics", targetLevel: 1, finishesAt: 5 * H }];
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

describe("missions", () => {
  const start = 0;
  it("computes jumps over the lane graph", () => {
    expect(jumps("halcyon", "halcyon")).toBe(0);
    expect(jumps("halcyon", "vey")).toBe(2);
  });

  it("only allows scanning detected systems", () => {
    const k = { [kkey("system", "kessel")]: "detected" as const };
    expect("error" in checkLaunch("scan", "vey", k, {}, start, 0)).toBe(true);
    expect(checkLaunch("scan", "kessel", k, {}, start, 0)).toMatchObject({ systemId: "kessel" });
  });

  it("gates signals on Signal Analysis and on time", () => {
    const k = { [kkey("signal", "s-choir")]: "detected" as const };
    expect(checkLaunch("investigate", "s-choir", k, { signal_analysis: 1 }, start, 0)).toMatchObject({ error: "Needs Signal Analysis 2." });
    expect(checkLaunch("investigate", "s-choir", k, { signal_analysis: 2 }, start, 0)).toMatchObject({ targetId: "s-choir" });
    expect(checkLaunch("investigate", "s-choir", k, { signal_analysis: 2 }, start, 9 * 86_400_000)).toMatchObject({ error: "The signal has gone silent." });
  });

  it("is deterministic for the same seed", () => {
    const m = { kind: "survey" as const, targetId: "vey-3", systemId: "vey", seed: 42, arrivesAt: 0 };
    const ctx = { tech: {}, knowledge: {}, universeStart: 0, meridianRevealed: false };
    expect(resolve(m, ctx)).toEqual(resolve(m, ctx));
  });

  it("loses the probe at hazards without shielding", () => {
    const m = { kind: "survey" as const, targetId: "lir-4", systemId: "lir", seed: 1, arrivesAt: 0 };
    expect(resolve(m, { tech: {}, knowledge: {}, universeStart: 0, meridianRevealed: false }).probeLost).toBe(true);
    expect(resolve(m, { tech: { probe_shielding: 1 }, knowledge: {}, universeStart: 0, meridianRevealed: false }).probeLost).toBe(false);
  });

  it("scanning reveals planets, active signals and neighbours, but not the hidden system", () => {
    const out = resolve({ kind: "scan", targetId: "corva", systemId: "corva", seed: 3, arrivesAt: 2 * 86_400_000 }, { tech: {}, knowledge: {}, universeStart: 0, meridianRevealed: false });
    const keys = out.knowledge.map((k) => `${k.type}:${k.id}`);
    expect(keys).toContain("planet:corva-1");
    expect(keys).toContain("signal:s-corva");
    expect(keys).toContain("system:sorrow");
    expect(keys).not.toContain("system:meridian");
  });

  it("durations follow the design table", () => {
    expect(missionMinutes("scan", 1)).toBe(25);
    expect(missionMinutes("survey", 2, { optics: 1 })).toBe(54);
    expect(missionMinutes("investigate", 1, { strength: 2, storm: true })).toBe(180);
  });
});
