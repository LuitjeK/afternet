import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import type { Colony } from "@/game/frontier/colonies";
import type { RoleId } from "@/game/frontier/config";
import { PEACE, RINGS, RING_PAUSE_H, assault, bonusOf, closeReport, lastWords, nextSeason, openTalks, peaceNeeds, ringNow, theirStrength, MAX_THEIRS, scoreOf, siegeBlocked } from "@/game/frontier/finale";
import { armName, sector, systemName } from "@/game/frontier/sector";
import { CHEST_BONUS, PHASE_H, buildProject, chestCost, fillChest, projectBlocked, projectOn, projectSilent } from "@/game/frontier/war";
import { neutral, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 21, 12);
const colony = (coord: string, role: RoleId): Colony => ({ coord, role, level: 3, bulwark: 3, since: T0, guard: F.fleetSet({}), queue: [], occupier: null });
/** Everything a grand project asks for, and a fleet that can fly to The Bastion. */
function run(day = 6, seed = 4242) {
  let s = start(T0, seed);
  s.stats.wins = 1;
  s.lab.mine = ["lifeboats", "early_warning", "ghost_signals", "deep_bunkers", "folded_holds", "cold_approach", "resistance", "jammers"];
  Object.assign(s.levels, { shipyard: 8, gun_platform: 8, scanner_array: 6, research_lab: 6, shield_generator: 6, storage_depot: 12 });
  const w = sector(seed).filter((p) => p.system === 2 || p.system === 3);
  (["yard", "fortress", "listening"] as const).forEach((r, i) => { s.colonies[w[i].coord] = colony(w[i].coord, r); });
  s = neutral(F.advance(s, T0 + day * DAY));
  s.colonies = Object.fromEntries(Object.entries(s.colonies).map(([k, c]) => [k, { ...c, occupier: null }]));
  s.fleets = [];
  return rich(s);
}
function rich(s: F.FSave) { s.stock = { metals: 90_000, minerals: 90_000, data: 60_000 }; s.ships = F.fleetSet({ escort: 600, striker: 600, lander: 6 }); return s; }
const at = (day: number) => T0 + day * DAY;
const built = (s: F.FSave, ...ids: ("jump_gate" | "sector_shield" | "deep_array")[]) => {
  const role = { jump_gate: "yard", sector_shield: "fortress", deep_array: "listening" } as const;
  s.war!.projects = ids.map((id) => ({ id, site: Object.values(s.colonies).find((c) => c.role === role[id])!.coord, done: 3 }));
  return s;
};
/** Attacks until the ring falls. */
function breakRing(s: F.FSave, now: number) {
  const n = assault(rich(F.advance(s, now)), { escort: 600, striker: 600 }, now, 5);
  return F.advance(n, n.fleets.find((f) => f.siege)!.arrivesAt);
}

describe("How you attack The Bastion", () => {
  const go = (approach: "storm" | "siege" | "precision") => {
    const now = at(23), n = assault(rich(F.advance(run(), now)), { escort: 600, striker: 600 }, now, 5, { approach }), f = n.fleets.find((x) => x.siege)!, t = F.advance(n, f.arrivesAt);
    return { left: f.arrivesAt - now, opens: t.war!.siege.opens! - f.arrivesAt, next: ringNow(t, t.war!.siege.opens!)!, ring: t.war!.siege.ring };
  };
  it("a storm opens the next ring sooner, a siege takes longer, precision damages the next ring", () => {
    const storm = go("storm"), siege = go("siege"), precision = go("precision");
    expect([storm.ring, siege.ring, precision.ring]).toEqual([1, 1, 1]);
    expect(storm.opens).toBeLessThan(siege.opens);
    expect(siege.left).toBeGreaterThan(storm.left);
    expect(precision.next.drones / siege.next.drones).toBeCloseTo(0.85, 1);
  });
});

describe("The war stockpile", () => {
  it("opens in the second act, gets dearer, and stops at ten", () => {
    expect(() => fillChest(rich(start(T0)), T0)).toThrow("second act");
    let s = run();
    const before = s.stock.metals;
    s = fillChest(s, at(6));
    expect(before - s.stock.metals).toBe(chestCost(0).metals);
    expect(chestCost(1).metals!).toBeGreaterThan(chestCost(0).metals!);
    for (let i = 1; i < 10; i++) s = fillChest(rich(s), at(6));
    expect(bonusOf(s)).toBeGreaterThanOrEqual(10 * CHEST_BONUS);
    expect(() => fillChest(rich(s), at(6))).toThrow("full");
  });
});

describe("Grand projects", () => {
  it("need a building, a breakthrough and the right colony", () => {
    const s = run();
    expect(projectBlocked(s, "jump_gate")).toBeNull();
    expect(projectBlocked({ ...s, levels: { ...s.levels, shipyard: 3 } }, "jump_gate")).toBeTruthy();
    expect(projectBlocked({ ...s, lab: { ...s.lab, mine: [] } }, "jump_gate")).toBeTruthy();
    expect(projectBlocked({ ...s, colonies: {} }, "jump_gate")).toContain("shipyard world");
  });

  it("take three paid phases of a day, and two a season is the most", () => {
    let s = run();
    for (let i = 0; i < 3; i++) {
      s = buildProject(rich(s), "jump_gate", undefined, at(6) + i * PHASE_H * H);
      expect(() => buildProject(s, "jump_gate", undefined, at(6) + i * PHASE_H * H)).toThrow("at work");
      s = F.advance(s, at(6) + (i + 1) * PHASE_H * H);
      expect(s.war!.projects[0].done).toBe(i + 1);
    }
    s.war!.projects.push({ id: "sector_shield", site: "x", done: 0 });
    expect(projectBlocked(s, "deep_array")).toContain("Only 2");
  });

  it("the Jump Gate halves flights, and falls silent when its world is lost", () => {
    const s = run(), far = sector(s.seed).find((p) => p.system === 6)!.coord, ships = { escort: 5 }, slow = F.fleetMinutes(s, far, ships);
    built(s, "jump_gate");
    expect(F.fleetMinutes(s, far, ships)).toBeLessThan(slow * 0.6);
    const site = s.war!.projects[0].site;
    s.colonies[site].occupier = { drone: 5 };
    expect(projectOn(s, "jump_gate")).toBe(false);
    expect(projectSilent(s, s.war!.projects[0])).toBe(true);
    expect(F.fleetMinutes(s, far, ships)).toBe(slow);
  });
});

describe("The Bastion", () => {
  it("can only be attacked in the last act", () => {
    expect(siegeBlocked(run(6), at(6))).toContain("last act");
    expect(siegeBlocked(run(22.5), at(22.5))).toBeNull();
  });

  it("keeps the damage, and repairs a fifth a day", () => {
    let s = run(22.5);
    const full = ringNow(s, at(22.5))!;
    s = assault(s, { escort: 12, striker: 12 }, at(22.5), 5);
    const t = s.fleets.find((f) => f.siege)!.arrivesAt;
    s = F.advance(s, t);
    const hit = ringNow(s, t)!, sum = (x: { drones: number; turrets: number }) => x.drones + x.turrets;
    expect(s.war!.siege.ring).toBe(0);
    expect(sum(hit)).toBeLessThan(sum(full));
    expect(sum(ringNow(s, t + DAY)!)).toBeGreaterThan(sum(hit));
    expect(sum(ringNow(s, t + 9 * DAY)!)).toBe(sum(full));
  });

  it("falls ring by ring, with time in between, and that ends the season", () => {
    let s = run(22.2), now = at(22.2);
    for (let i = 0; i < RINGS.length; i++) {
      s = breakRing(s, now);
      expect(s.war!.siege.ring).toBe(i + 1);
      if (i < 2) {
        expect(siegeBlocked(s, s.stockAt)).toContain("wreckage");
        now = s.stockAt + RING_PAUSE_H * H;
        expect(siegeBlocked(F.advance(s, now), now)).toBeNull();
      }
    }
    expect(s.ending!.kind).toBe("broken");
    expect(s.honours).toHaveLength(1);
  });

  it("counts allies and kept promises", () => {
    const s = run(22.5), plain = bonusOf(s);
    s.factions!.ally = { id: "clans", since: T0 } as never;
    s.factions!.of.drift.kept = 3;
    expect(bonusOf(s)).toBeGreaterThan(plain + 0.2);
  });
});

describe("The other endings", () => {
  it("peace wants a season of looking and hardly taking", () => {
    const s = built(run(22.5), "deep_array");
    expect(() => openTalks(s, at(22.5))).toThrow("Not yet");
    s.stats.scans = PEACE.scans;
    s.stats.landings = { archives: PEACE.gentle };
    expect(peaceNeeds(s).every((n) => n.ok)).toBe(true);
    const talk = openTalks(s, at(22.5));
    expect(siegeBlocked(talk, at(22.5))).toContain("talking");
    expect(F.advance(talk, at(23.6)).ending!.kind).toBe("peace");
    s.stats.landings.plunder = PEACE.plunders + 1;
    expect(peaceNeeds(s).some((n) => n.lost)).toBe(true);
  });

  it("holding out is an ending, after one last raid, and then it is quiet", () => {
    const s = F.advance(run(20), at(28));
    expect(s.war!.last).toBe(true);
    expect(s.ending!.kind).toBe("held");
    const later = F.advance(s, at(40));
    expect(later.incoming).toBeNull();
    expect(later.stats.raidsSurvived).toBe(s.stats.raidsSurvived);
    expect(later.honours).toHaveLength(1);
    expect(closeReport(later).ending!.seen).toBe(true);
    expect(lastWords(later)).toHaveLength(4);
  });

  it("gives the same season in one jump as in small steps", () => {
    const from = buildProject(run(20), "deep_array", undefined, at(20)), jump = F.advance(from, at(29));
    let steps = from;
    for (let d = 20.25; d <= 29; d += 0.25) steps = F.advance(steps, at(d));
    expect(steps.ending).toEqual(jump.ending);
    expect(steps.war).toEqual(jump.war);
    expect(steps.honours).toEqual(jump.honours);
    expect(steps.log.map((l) => l.text)).toEqual(jump.log.map((l) => l.text));
  });
});

describe("The next season", () => {
  it("brings the hall of honour, another arm, and no power", () => {
    const old = F.advance(run(20), at(28)), s = nextSeason(old, "K", "Haven", "vael", at(28), 9), fresh = F.newFrontier("K", "Haven", at(28), 9, "vael");
    expect(s.season.n).toBe(2);
    expect(s.honours).toEqual(old.honours);
    expect(s.honours![0].score).toBe(scoreOf(old).reduce((a, x) => a + x.points, 0));
    expect([s.stock, s.ships, s.levels, s.colonies]).toEqual([fresh.stock, fresh.ships, fresh.levels, fresh.colonies]);
    expect(armName(s.seed)).not.toBe(armName(old.seed));
    expect(systemName(s.seed, 2)).not.toBe(systemName(old.seed, 2));
  });

  it("starting over early keeps the season number and gives no honour", () => {
    const s = nextSeason(run(8), "K", "Haven", "ixen", at(8));
    expect([s.season.n, s.honours]).toEqual([1, []]);
  });

});

describe("What you let happen", () => {
  it("makes The Bastion stronger, up to a limit, and winning it back undoes that", () => {
    const s = run(23);
    s.world!.forges = []; s.world!.front = { ...s.world!.front, taken: {}, dug: {} };
    const base = ringNow(s, at(23))!.drones;
    s.world!.forges = ["7:5:1", "7:6:1"];
    s.world!.front = { ...s.world!.front, taken: { "7:4:1": 1 }, dug: { "7:7:1": 3 } };
    const now = theirStrength(s);
    expect(now.share).toBeCloseTo(0.24 + 0.04 + 0.09);
    expect(ringNow(s, at(23))!.drones).toBeGreaterThan(base);
    s.world!.front.dug = { a: 30 };
    expect(theirStrength(s).share).toBe(MAX_THEIRS);
  });
});
