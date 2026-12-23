import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { answerEvent } from "@/game/frontier/events";
import { sightAt, sightOf } from "@/game/frontier/fog";
import { MISSIONS, missionNow } from "@/game/frontier/missions";
import { sector } from "@/game/frontier/sector";

const MIN = 60_000, H = 60 * MIN, DAY = 24 * H, T0 = Date.UTC(2026, 11, 23, 12);
const fresh = (seed = 4242) => { const s = F.newFrontier("tester", "", T0, seed, "vael"); s.stock = { metals: 90_000, minerals: 90_000, data: 90_000 }; s.levels.scanner_array = 6; return s; };
const inSystem = (n: number, seed = 4242) => sector(seed).filter((p) => p.system === n);
const look = (s: F.FSave, coord: string) => { s.intel[coord] = F.fullIntel(s, coord, T0); return s; };

describe("Fog", () => {
  it("starts with your own system and two signals", () => {
    expect(sightOf(fresh())).toEqual(["open", "near", "near", "dark", "dark", "dark", "dark", "dark", "dark"]);
  });

  it("refuses what you can't see, and takes a scan of a signal", () => {
    const s = fresh(), far = inSystem(4)[0].coord, near = inSystem(2)[0].coord;
    expect(() => F.scan(s, "surface", far, T0)).toThrow(/Only fog/);
    expect(() => F.launch(s, far, { escort: 1 }, T0)).toThrow(/Only fog/);
    const t = F.advance(F.scan(s, "surface", near, T0, 1), T0 + H);
    expect(sightAt(t, near)).toBe("open");
    expect(sightAt(t, far)).toBe("dark");
  });

  it("shows the way further once you landed, or looked at every planet", () => {
    const s = fresh();
    s.planets[inSystem(2)[0].coord] = { alert: 0, alertAt: T0, lostDrones: 0, lostTurrets: 0, lostAt: T0, taken: 0, takenAt: T0, adapted: 0, landed: true };
    expect(sightOf(s)[3]).toBe("near");
    const q = fresh();
    for (const p of inSystem(3)) { expect(sightOf(q)[4]).toBe("dark"); look(q, p.coord); }
    expect(sightOf(q)[4]).toBe("near");
  });

  it("always leaves a way to The Bastion, and lights it up in the last act", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = fresh(seed * 977);
      for (let i = 0; i < 9; i++) sightOf(s).forEach((x, k) => { if (x === "near") for (const p of inSystem(k + 1, s.seed)) look(s, p.coord); });
      expect(sightOf(s).every((x) => x === "open")).toBe(true);
    }
    expect(sightOf(F.advance(fresh(), T0 + 23 * DAY))[8]).not.toBe("dark");
  });
});

describe("The damaged scout", () => {
  const met = () => F.advance(fresh(), T0 + 5 * MIN);
  it("drifts in within ten minutes, and nothing happens if you ignore it", () => {
    const s = met();
    expect(s.world!.event!.key).toBe("scout");
    const later = F.advance(s, T0 + 30 * H);
    expect([later.story!.scout, later.incoming, later.heat]).toEqual(["hid", null, 0]);
    expect(later.world!.event).toBeNull();
  });

  it("shot down: loot now, a small search party within a day", () => {
    const s = F.advance(answerEvent(met(), 0, T0 + 6 * MIN), T0 + 6 * MIN);
    expect(s.story!.done.map((d) => d.id)).toContain("scout");
    const later = F.advance(s, T0 + 8 * H);
    expect(later.incoming!.target).toBeUndefined();
    expect(F.power(later.incoming!.force)).toBeLessThan(F.power(F.homeForce(later)));
    expect(later.incoming!.arrivesAt).toBeLessThan(T0 + DAY);
  });

  it("followed: you know one Remnant world, they know you", () => {
    const s = answerEvent(met(), 1, T0 + 6 * MIN), known = Object.keys(s.intel);
    expect(known).toHaveLength(1);
    expect(sector(s.seed).find((p) => p.coord === known[0])!.owner).toBe("remnant");
    expect(F.heatNow(s, T0 + 6 * MIN)).toBeGreaterThan(1.9);
  });
});

describe("The main mission", () => {
  it("pays and moves on when a chapter is done", () => {
    const s = fresh();
    expect(missionNow(s)!.id).toBe("scout");
    const t = answerEvent(F.advance(s, T0 + 5 * MIN), 2, T0 + 6 * MIN);
    const u = F.advance(t, T0 + 6 * MIN);
    expect(missionNow(u)!.id).toBe("home");
    expect(u.log.some((l) => l.text.startsWith("Mission complete: A light"))).toBe(true);
  });

  it("lets a running season join in without a reward", () => {
    const s = fresh();
    delete s.story;
    s.stats.claimed = 1;
    const t = F.advance(s, T0);
    expect(t.story!.done.map((d) => d.id)).toEqual(["scout", "home"]);
    expect(t.stock.metals).toBeLessThanOrEqual(90_000 + 500);
    expect(t.world!.event).toBeNull();
    expect(missionNow(t)!.id).toBe("beyond");
  });

  it("goes to the last question in the last act, and every chapter knows where to send you", () => {
    const s = F.advance(fresh(), T0 + 23 * DAY);
    expect(missionNow(s)!.id).toBe("door");
    for (const m of MISSIONS) { expect(() => { m.place?.(s); m.go(s); }).not.toThrow(); expect(m.steps.length).toBeGreaterThan(0); }
  });
});
