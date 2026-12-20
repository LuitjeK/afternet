import { describe, expect, it } from "vitest";
import * as L from "@/game/local";
import { kkey } from "@/game/missions";
import { failChance, hourlyRates, missionFactor } from "@/game/config";
import { CHOICE_EVENTS } from "@/game/story";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 20, 12);

/** Survey Cinder (home system) and bring the probe back. */
function firstDiscovery(seed = 3) {
  let s = L.newGame("tester", "", T0, null, 42);
  s = L.launchMission(s, "survey", "halcyon-1", T0, seed);
  s = L.advance(s, T0 + 2 * H);
  return s;
}

describe("v2: choices, story, events", () => {
  it("a discovery waits for a decision and shows as a moment", () => {
    const s = firstDiscovery();
    expect(s.discoveries.map((d) => d.id)).toEqual(["d-cinder"]);
    expect(s.pendingChoices).toHaveLength(1);
    expect(s.reveal).toHaveLength(1);
    const v = L.view(s, T0 + 2 * H);
    expect(v.reveal[0].pending?.discoveryId).toBe("d-cinder");
  });

  it("study gives data, harvest gives metals, preserve answers later", () => {
    const base = firstDiscovery();
    const t = T0 + 2 * H;
    const studied = L.chooseDiscovery(base, "d-cinder", "study", t);
    const harvested = L.chooseDiscovery(base, "d-cinder", "harvest", t);
    expect(studied.stock.data).toBeGreaterThan(base.stock.data + 50);
    expect(harvested.stock.metals).toBeGreaterThan(studied.stock.metals + 300);
    const kept = L.chooseDiscovery(base, "d-cinder", "preserve", t);
    expect(kept.preserved[0].done).toBe(false);
    const later = L.advance(kept, t + 40 * H);
    expect(later.preserved[0].done).toBe(true);
    expect(later.log.some((e) => e.text.includes("answered"))).toBe(true);
    expect(() => L.chooseDiscovery(studied, "d-cinder", "harvest", t)).toThrow(L.GameError);
  });

  it("objectives complete, pay out and move the chapter on", () => {
    let s = firstDiscovery();
    s = L.upgradeBuilding(s, "metal_extractor", T0 + 2 * H);
    s = L.chooseDiscovery(s, "d-cinder", "study", T0 + 2 * H);
    s = L.launchMission(s, "scan", "kessel", T0 + 2 * H, 9);
    s = L.advance(s, T0 + 5 * H);
    expect(s.objectivesDone).toEqual(expect.arrayContaining(["o-mine", "o-scan1", "o-disc1", "o-choose1"]));
    expect(s.chapter).toBe(1);
    expect(L.view(s, T0 + 5 * H).chapter?.title).toMatch(/Listening/);
  });

  it("random events follow a fixed schedule and resolve themselves when ignored", () => {
    const s0 = L.newGame("a", "", T0, null, 7);
    const s1 = L.advance(s0, T0 + 7 * H);
    expect(s1.event.pending).not.toBeNull();
    const again = L.advance(L.newGame("a", "", T0, null, 7), T0 + 7 * H);
    expect(again.event.pending?.defId).toBe(s1.event.pending?.defId);
    const s2 = L.advance(s1, T0 + 60 * H);
    expect(s2.event.seen.length).toBeGreaterThanOrEqual(1);
    expect(s2.event.seen.at(-1)?.option).toBe(1);
  });

  it("answering an event applies its effect", () => {
    let s = L.advance(L.newGame("a", "", T0, null, 7), T0 + 7 * H);
    s.event.pending = { n: 0, defId: "derelict", at: T0 + 7 * H, expiresAt: T0 + 31 * H };
    const before = s.stock.metals;
    s = L.answerEvent(s, 0, T0 + 7 * H);
    expect(s.stock.metals).toBeCloseTo(before + 400, 0);
    expect(s.event.pending).toBeNull();
    expect(CHOICE_EVENTS.every((e) => !e.options[1].cost)).toBe(true);
  });

  it("doctrines close their opposite", () => {
    let s = L.newGame("a", "", T0);
    s.stock = { metals: 5000, minerals: 5000, data: 5000 };
    s = L.startResearch(s, "fast_burn", T0);
    s = L.advance(s, T0 + 2 * H);
    expect(s.tech.fast_burn).toBe(1);
    expect(() => L.startResearch(s, "patient_orbit", T0 + 2 * H)).toThrow(/closed/);
    expect(missionFactor("surveyor", "normal", s.tech)).toBeCloseTo(0.8);
  });

  it("specialisation unlocks at 14 building levels and changes production", () => {
    let s = L.newGame("a", "", T0);
    expect(() => L.chooseSpec(s, "mining", T0)).toThrow(/14/);
    s.levels = { ...s.levels, metal_extractor: 5, mineral_refinery: 4, solar_array: 4, probe_bay: 1 };
    const before = hourlyRates(s.levels, s.tech).metals;
    s = L.chooseSpec(s, "mining", T0);
    expect(hourlyRates(s.levels, s.tech).metals).toBeGreaterThan(before);
    expect(() => L.chooseSpec(s, "shipyard", T0)).toThrow(/already/);
  });

  it("origins change the start", () => {
    const ark = L.newGame("a", "", T0, "ark");
    expect(ark.probes.map((p) => p.type)).toEqual(["surveyor", "scout"]);
    const station = L.newGame("a", "", T0, "station");
    expect(station.tech.signal_analysis).toBe(1);
    const colony = L.newGame("a", "", T0, "colony");
    expect(hourlyRates(colony.levels, colony.tech).energy.efficiency).toBe(1);
  });

  it("bold missions can fail; landers never do and survive hazards", () => {
    expect(failChance("lander", "bold", {})).toBe(0);
    expect(failChance("scout", "bold", {})).toBeCloseTo(0.3);
    expect(failChance("surveyor", "careful", {})).toBe(0);
    let fails = 0;
    for (let seed = 0; seed < 60; seed++) {
      let s = L.newGame("a", "", T0, null, 1);
      s = L.launchMission(s, "scan", "kessel", T0, seed, { risk: "bold" });
      s = L.advance(s, T0 + 2 * H);
      if (s.missions[0].result?.failed) {
        fails++;
        expect(s.knowledge[kkey("system", "kessel")]).toBe("detected");
        expect(s.probes[0].status).toBe("lost");
      }
    }
    expect(fails).toBeGreaterThan(3);
    expect(fails).toBeLessThan(25);
  });

  it("scanning a system finds the trace someone left there", () => {
    let s = L.newGame("a", "", T0);
    expect(s.traces).toEqual(["t-halcyon"]);
    s = L.launchMission(s, "scan", "kessel", T0, 2);
    s = L.advance(s, T0 + 2 * H);
    expect(s.traces).toContain("t-kessel");
    expect(s.log.some((e) => e.kind === "trace")).toBe(true);
  });

  it("an old v1 save loads, keeps everything and asks nothing about the past", () => {
    const v1 = {
      version: 1, alias: "kevin", createdAt: T0, planet: { name: "Home", systemId: "halcyon", slot: 3, renamed: false },
      stock: { metals: 1000, minerals: 500, data: 80 }, stockAt: T0 + 30 * H,
      levels: { metal_extractor: 3, mineral_refinery: 2, solar_array: 3, data_uplink: 0, storage_depot: 0, probe_bay: 1 },
      tech: {}, queues: [], probes: [{ id: "p1", name: "Probe KE-1", status: "docked" }], missions: [],
      knowledge: { [kkey("system", "halcyon")]: "scanned", [kkey("system", "kessel")]: "scanned", [kkey("planet", "halcyon-1")]: "surveyed" },
      discoveries: [{ id: "d-cinder", at: T0 + H }], firstScans: ["kessel"], log: [], firedEvents: ["e-corva"], meridianAt: null,
      reputation: 11, bio: "", lastVisit: T0 + 30 * H, nextId: 10,
    } as unknown as L.Save;
    expect(L.isSave(v1)).toBe(true);
    const s = L.advance(v1, T0 + 30 * H);
    expect(s.version).toBe(2);
    expect(s.stock.metals).toBeGreaterThanOrEqual(1000);
    expect(s.choices["d-cinder"]).toBe("auto");
    expect(s.pendingChoices).toEqual([]);
    expect(s.event.pending).toBeNull();
    expect(s.traces).toEqual(expect.arrayContaining(["t-halcyon", "t-kessel"]));
    expect(s.objectivesDone).toEqual(expect.arrayContaining(["o-mine", "o-scan1", "o-disc1"]));
    expect(() => L.view(s, T0 + 30 * H)).not.toThrow();
  });

  it("surveying The Relay completes the journey", () => {
    let s = L.newGame("a", "", T0);
    s.meridianAt = T0;
    s.knowledge[kkey("system", "meridian")] = "scanned";
    s.knowledge[kkey("planet", "meridian-1")] = "scanned";
    s = L.launchMission(s, "survey", "meridian-1", T0, 5, { risk: "careful" });
    s = L.advance(s, T0 + 30 * H);
    expect(s.completedAt).not.toBeNull();
    const v = L.view(s, T0 + 30 * H);
    expect(v.journey.title).toBeTruthy();
    expect(v.codex.find((c) => c.id === "d-relay")?.found).toBe(true);
  });
});
