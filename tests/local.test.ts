import { describe, expect, it } from "vitest";
import * as L from "@/game/local";
import { exportCode, importCode, gameTime, setSpeed } from "@/game/storage";
import { kkey } from "@/game/missions";
import { hourlyRates } from "@/game/config";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 20, 12);

describe("singleplayer engine", () => {
  it("starts with a planet, one probe, a working solar array and charted neighbours", () => {
    const s = L.newGame("nightjar", "Kestrel", T0);
    expect(s.planet.name).toBe("Kestrel");
    expect(s.probes).toHaveLength(1);
    expect(hourlyRates(s.levels).energy.efficiency).toBe(1);
    expect(s.knowledge[kkey("system", "halcyon")]).toBe("scanned");
    expect(s.knowledge[kkey("system", "kessel")]).toBe("detected");
  });

  it("a first mine actually produces more metal", () => {
    let s = L.newGame("a", "", T0);
    s = L.upgradeBuilding(s, "metal_extractor", T0);
    s = L.advance(s, T0 + H);
    expect(s.levels.metal_extractor).toBe(1);
    expect(hourlyRates(s.levels).metals).toBeGreaterThan(30);
  });

  it("replays a long absence in time order: builds, missions and events", () => {
    let s = L.newGame("a", "", T0);
    s = L.launchMission(s, "scan", "kessel", T0, 7);
    s = L.advance(s, T0 + 3 * 86_400_000);
    const m = s.missions[0];
    expect(m.resolved).toBe(true);
    expect(s.knowledge[kkey("system", "kessel")]).toBe("scanned");
    expect(s.probes[0].status).toBe("docked");
    expect(s.firedEvents).toEqual(["e-corva", "e-lullaby"]);
    expect(s.log.some((e) => e.text.includes("Tamsin"))).toBe(true);
  });

  it("never resolves a mission twice", () => {
    let s = L.newGame("a", "", T0);
    s = L.launchMission(s, "scan", "kessel", T0, 1);
    const once = L.advance(s, T0 + 2 * H);
    const twice = L.advance(once, T0 + 2 * H);
    expect(twice.stock.data).toBeCloseTo(once.stock.data, 6);
    expect(twice.reputation).toBe(once.reputation);
  });

  it("refuses actions it can't afford or that are invalid", () => {
    const s = L.newGame("a", "", T0);
    expect(() => L.launchMission(s, "scan", "vey", T0)).toThrow(L.GameError);
    expect(() => L.startResearch(s, "xenolinguistics", T0)).toThrow("Not enough resources.");
    const busy = L.upgradeBuilding(s, "metal_extractor", T0);
    expect(() => L.upgradeBuilding(busy, "mineral_refinery", T0)).toThrow("Construction is busy");
  });

  it("reveals Null Meridian after five fragments", () => {
    let s = L.newGame("a", "", T0);
    s.tech.signal_analysis = 3;
    const sigs = ["s-choir", "s-lullaby", "s-echo", "s-count", "s-silence"];
    let t = T0 + 3 * 86_400_000;
    for (const id of sigs) {
      s.knowledge[kkey("signal", id)] = "detected";
      s.probes.forEach((p) => (p.status = "docked"));
      s = L.launchMission(s, "investigate", id, t, 3);
      t += 2 * 86_400_000 / 5;
      s = L.advance(s, t + 10 * H);
      t += 10 * H;
    }
    expect(s.meridianAt).not.toBeNull();
    expect(s.knowledge[kkey("system", "meridian")]).toBe("detected");
  });

  it("save codes round-trip", () => {
    const s = L.newGame("Ëvelyn_9", "Ŧest", T0);
    expect(importCode(exportCode(s))).toEqual(s);
    expect(importCode("garbage")).toBeNull();
  });

  it("speed changes keep game time continuous", () => {
    const c = { realAnchor: 0, gameAnchor: 1000, speed: 1 };
    const fast = setSpeed(c, 60, 500);
    expect(gameTime(fast, 500)).toBe(1500);
    expect(gameTime(fast, 501)).toBe(1560);
  });
});
