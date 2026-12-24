import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { suppliedSystems, type Colony } from "@/game/frontier/colonies";
import { answerEvent, endQuarrel, eventOptions, optionBlocked, raiseEvent } from "@/game/frontier/events";
import { factionAt } from "@/game/frontier/factions";
import { BLOCKADE_H, PLAN_COUNT, carryOutPlan, learnPlan, makePlans, planOf, wonAt, type PlanKind } from "@/game/frontier/plans";
import { worldAt } from "@/game/frontier/front";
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
/** The only plan there is, of the kind you ask for. */
const plan = (s: F.FSave, kind: PlanKind) => {
  s.world!.plans = [];
  const p = planOf(s, kind, T0, T0 + 48 * H, (k) => k / 10);
  if (!p) throw new Error(`no ${kind}`);
  s.world!.plans = [p];
  return p;
};

describe("The Remnant's plans", () => {
  it("come in waves from day three: different goals, different places, one after the other", () => {
    expect(F.advance(run(), T0 + 2.9 * DAY).world!.plans).toEqual([]);
    for (const [day, act] of [[3.1, 1], [8, 2]] as const) for (let seed = 1; seed < 12; seed++) {
      const s = run(seed), w = s.world!;
      if (act === 2) w.nextPlanAt = T0 + 7.9 * DAY;
      const plans = F.advance(s, T0 + day * DAY).world!.plans;
      expect(plans).toHaveLength(PLAN_COUNT[act]);
      expect(new Set(plans.map((p) => p.staging)).size).toBe(plans.length);
      expect(new Set(plans.map((p) => p.kind)).size).toBe(plans.length);
      expect(new Set(plans.map((p) => p.until)).size).toBe(plans.length);
      expect(plans.every((p) => sector(seed).some((x) => x.coord === p.staging) && !factionAt(s, p.staging))).toBe(true);
    }
  });

  it("you learn where the next one gathers from a scan, one at a time", () => {
    let s = run();
    makePlans(s, T0);
    s.world!.plans.forEach((p) => { p.known = false; });
    const p = sector(s.seed).find((x) => x.system === 2 && x.owner === "remnant" && !s.colonies[x.coord])!;
    s = F.scan(s, "activity", p.coord, T0, 1);
    s = F.advance(s, s.scans[0].finishesAt);
    const known = s.world!.plans.filter((x) => x.known);
    expect(known).toHaveLength(1);
    expect(known[0].until).toBe(Math.min(...s.world!.plans.map((x) => x.until)));
    expect(s.log.some((l) => l.text.includes("Their plan there"))).toBe(true);
  });

  it("retake: a large raid heads for the colony they want", () => {
    const s = run(), p = plan(s, "retake");
    carryOutPlan(s, p, p.until);
    expect(s.incoming).toMatchObject({ target: p.coord, home: p.staging });
    expect(s.world!.plans).toEqual([]);
  });

  it("encircle: the system sends nothing home until the blockade ends or is broken", () => {
    const s = run(), p = plan(s, "encircle");
    expect(suppliedSystems(s).has(p.system!)).toBe(true);
    carryOutPlan(s, p, T0);
    expect(suppliedSystems(s).has(p.system!)).toBe(false);
    const broken = structuredClone(s);
    wonAt(broken, p.staging, T0);
    expect(suppliedSystems(broken).has(p.system!)).toBe(true);
    s.world!.nextPlanAt = T0 + 99 * DAY;
    expect(suppliedSystems(F.advance(s, T0 + BLOCKADE_H * H)).has(p.system!)).toBe(true);
  });

  it("strike: a faction loses a world, but never the last one", () => {
    const s = run(), f = s.factions!.of.clans;
    f.planets.push(sector(s.seed).find((x) => x.system === 5 && !factionAt(s, x.coord))!.coord);
    const p = plan(s, "strike");
    carryOutPlan(s, p, T0);
    expect(f.planets).not.toContain(p.coord);
    expect(f.planets).toHaveLength(1);
    carryOutPlan(s, { ...p, coord: f.planets[0] }, T0);
    expect(f.planets).toHaveLength(1);
  });

  it("push: free worlds become theirs, unless you were first", () => {
    const s = run(), p = plan(s, "push"), mine = p.worlds![0];
    s.colonies[mine] = colony(mine);
    carryOutPlan(s, p, T0);
    expect(worldAt(s, mine)!.owner).toBe("wild");
    for (const c of p.worlds!.slice(1)) expect(worldAt(s, c)!.owner).toBe("remnant");
  });

  it("forge: raids grow until you win on that world", () => {
    const s = run(), size = (x: F.FSave) => { const y = structuredClone(x); y.world!.calmUntil = 0; y.nextId = 500; F.sendRaid(y, T0, { heat: 8, home: true }); return F.power(y.incoming!.force); };
    const before = size(s), p = plan(s, "forge");
    carryOutPlan(s, p, T0);
    expect(size(s)).toBeGreaterThan(before * 1.05);
    wonAt(s, p.staging, T0);
    expect(size(s)).toBe(before);
  });

  it("are off when you win where they gather", () => {
    const s = run(), p = plan(s, "retake");
    learnPlan(s, T0, "Test");
    s.heat = 5; s.heatAt = T0;
    wonAt(s, p.staging, T0);
    expect(s.world!.plans).toEqual([]);
    expect(s.heat).toBe(3);
    expect(s.stats.foiled).toBe(1);
  });
});

describe("Events", () => {
  // Three parts of eight whole seasons each: in one go it is too slow for a small machine.
  it.each([1, 9, 17])("come every two to three days and pass safely without an answer (seasons from %i)", (first) => {
    for (let seed = first; seed < first + 8; seed++) {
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

  it("leaders speak once about what you did", () => {
    const s = run();
    s.stats.landings = { plunder: 4 };
    const a = F.advance(s, T0);
    const said = a.world!.messages.filter((m) => m.text.includes("Every world you empty"));
    expect(said).toHaveLength(1);
    expect(F.advance(a, T0 + H).world!.messages.filter((m) => m.text.includes("Every world you empty"))).toHaveLength(1);
  });
});
