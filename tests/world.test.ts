import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { suppliedSystems, type Colony } from "@/game/frontier/colonies";
import { answerEvent, endQuarrel, eventOptions, optionBlocked, raiseEvent } from "@/game/frontier/events";
import { factionAt } from "@/game/frontier/factions";
import { BLOCKADE_H, PLAN_H, carryOutPlan, learnPlan, makePlan, wonAt, type Plan, type PlanKind } from "@/game/frontier/plans";
import { sector } from "@/game/frontier/sector";
import { neutral, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 21, 12);
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 2, bulwark: 1, since: T0, guard: F.fleetSet({}), queue: [], occupier: null });
/** Colonies in two systems, factions met. */
function run(seed = 4242) {
  const s = start(T0, seed);
  s.stats.wins = 1;
  s.stock = { metals: 90_000, minerals: 90_000, data: 20_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 6 });
  for (const sys of [2, 3]) { const p = sector(seed).find((x) => x.system === sys)!; s.colonies[p.coord] = colony(p.coord); }
  return neutral(F.advance(s, T0));
}
const plan = (s: F.FSave, kind: PlanKind): Plan => {
  for (let i = 0; i < 60; i++) {
    s.world!.plan = null;
    makePlan(s, T0);
    const p = s.world!.plan as Plan | null;
    if (p?.kind === kind) return p;
  }
  throw new Error(`no ${kind}`);
};

describe("The Remnant's plans", () => {
  it("start in the second act, and gather on a Remnant world nobody holds", () => {
    const s = F.advance(run(), T0 + 4.9 * DAY);
    expect(s.world!.plan).toBeNull();
    const later = F.advance(s, T0 + 5.1 * DAY), p = later.world!.plan!;
    expect(sector(s.seed).find((x) => x.coord === p.staging)!.owner).toBe("remnant");
    expect(factionAt(later, p.staging)).toBeNull();
    expect(p.until - p.since).toBe(PLAN_H[2] * H);
  });

  it("stay hidden until a scan shows them", () => {
    let s = run();
    plan(s, "retake");
    expect(s.world!.plan!.known).toBe(false);
    const p = sector(s.seed).find((x) => x.system === 2 && x.owner === "remnant" && !s.colonies[x.coord])!;
    s = F.scan(s, "activity", p.coord, T0, 1);
    s = F.advance(s, s.scans[0].finishesAt);
    expect(s.world!.plan!.known).toBe(true);
    expect(s.log.some((l) => l.text.includes("Their plan"))).toBe(true);
  });

  it("retake: a large raid heads for the colony they want", () => {
    const s = run(), p = plan(s, "retake");
    carryOutPlan(s, p.until);
    expect(s.incoming!.target).toBe(p.coord);
    expect(s.world!.plan).toBeNull();
  });

  it("encircle: the system sends nothing home until the blockade ends or is broken", () => {
    const s = run(), p = plan(s, "encircle");
    expect(suppliedSystems(s).has(p.system!)).toBe(true);
    carryOutPlan(s, T0);
    expect(suppliedSystems(s).has(p.system!)).toBe(false);
    const broken = structuredClone(s);
    wonAt(broken, p.staging, T0);
    expect(suppliedSystems(broken).has(p.system!)).toBe(true);
    s.world!.nextPlanAt = T0 + 99 * DAY;
    expect(suppliedSystems(F.advance(s, T0 + BLOCKADE_H * H)).has(p.system!)).toBe(true);
  });

  it("strike: a faction loses a world, but never the last one", () => {
    const s = run(), f = s.factions!.of.clans;
    const extra = sector(s.seed).find((x) => x.system === 5 && !factionAt(s, x.coord))!.coord;
    f.planets.push(extra);
    const p = plan(s, "strike");
    carryOutPlan(s, T0);
    expect(f.planets).not.toContain(p.coord);
    expect(f.planets).toHaveLength(1);
    s.world!.plan = { ...p, coord: f.planets[0] };
    carryOutPlan(s, T0);
    expect(f.planets).toHaveLength(1);
  });

  it("are off when you win where they gather", () => {
    const s = run(), p = plan(s, "retake");
    learnPlan(s, T0, "Test");
    s.heat = 5; s.heatAt = T0;
    wonAt(s, p.staging, T0);
    expect(s.world!.plan).toBeNull();
    expect(s.heat).toBe(3);
    expect(s.stats.foiled).toBe(1);
  });
});

describe("Events", () => {
  it("come every two to three days and pass safely without an answer", () => {
    for (let seed = 1; seed < 25; seed++) {
      const s = run(seed), seen = new Set<string>();
      let t = s;
      for (let h = 6; h <= 28 * 24; h += 6) {
        t = F.advance(t, T0 + h * H);
        const e = t.world!.event;
        if (e) { seen.add(`${e.key}${e.at}`); const last = eventOptions(t, e).at(-1)!; expect(last.cost).toBeUndefined(); expect(optionBlocked(t, last)).toBeNull(); }
      }
      expect(seen.size).toBeGreaterThanOrEqual(8);
      expect(seen.size).toBeLessThanOrEqual(14);
    }
  });

  it("every option of every event can be carried out", () => {
    const keys = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const s = run(seed);
      for (let n = 0; n < 9; n++) {
        s.world!.event = null;
        raiseEvent(s, T0);
        const e = s.world!.event as { key: string } | null;
        if (!e) continue;
        keys.add(e.key);
        eventOptions(s, s.world!.event!).forEach((o, i) => {
          if (optionBlocked(s, o)) return;
          const after = answerEvent(s, i, T0);
          expect(after.world!.event).toBeNull();
          expect(after.log[0].text + after.log[1].text).not.toMatch(/undefined|NaN/);
          expect(Math.min(...Object.values(after.stock), ...Object.values(after.ships))).toBeGreaterThanOrEqual(0);
        });
      }
    }
    expect(keys.size).toBe(13);
  });

  it("refuse what you can't pay", () => {
    const s = run();
    s.stock = { metals: 0, minerals: 0, data: 0 };
    s.world!.event = { key: "ark", at: T0, until: T0 + DAY, seed: 1 };
    expect(() => answerEvent(s, 1, T0)).toThrow(/can't pay/);
  });

  it("a quarrel is won by whoever you back, and nobody loses their last world", () => {
    const s = run(), { combine, clans } = s.factions!.of;
    s.world!.event = { key: "quarrel", at: T0, until: T0 + DAY, seed: 1, pair: ["combine", "clans"] };
    const next = answerEvent(s, 0, T0);
    expect(next.world!.quarrel!.side).toBe("combine");
    expect(next.factions!.of.clans.trust).toBeLessThan(clans.trust);
    endQuarrel(next, T0);
    expect(next.factions!.of.clans.planets).toHaveLength(1);
    expect(next.factions!.of.combine.planets).toEqual(combine.planets);
  });
});

describe("The world around a season", () => {
  it("replays the same after one long absence as in small steps", () => {
    const s = run();
    const jump = F.advance(s, T0 + 20 * DAY);
    let step = s;
    for (let h = 5; h <= 480; h += 5) step = F.advance(step, T0 + h * H);
    expect(step.world).toEqual(jump.world);
    expect(step.stock).toEqual(jump.stock);
  });

  it("joins a season that began before it existed", () => {
    const old = run();
    delete old.world;
    const s = F.advance(old, T0 + 10 * DAY);
    expect(s.world!.messages.length + s.world!.events).toBeGreaterThan(0);
    expect(F.isFSave(JSON.parse(JSON.stringify(s)))).toBe(true);
  });

  it("leaders speak once about what you did", () => {
    const s = run();
    s.stats.landings = { plunder: 4 };
    const a = F.advance(s, T0);
    const said = a.world!.messages.filter((m) => m.text.includes("Every world you empty"));
    expect(said).toHaveLength(1);
    expect(F.advance(a, T0 + H).world!.messages.filter((m) => m.text.includes("Every world you empty"))).toHaveLength(1);
  });
});
