import { onGround, terrainOf } from "@/game/frontier/kinds";
import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { battle } from "@/game/frontier/combat";
import { HELD_H, MAX_CAPTAINS, MAX_TRAITS, TRAITS, WOUND_H, afterFight, captainBlocked, didDeed, freeCaptains, musterCaptains, recruit } from "@/game/frontier/captains";
import { answerFind, explore, findIn, findOptions, findUntil, signals, type FindKind } from "@/game/frontier/finds";
import { sightOf } from "@/game/frontier/fog";
import { GENERALS, HAMMER_OPEN, generalMet, generalState, grudge, knowsWeakness, learnGeneral, openFlank, planGeneral, readRaid } from "@/game/frontier/generals";
import { DELAY_H, intercept, meetPoints } from "@/game/frontier/raids";
import { worlds } from "@/game/frontier/front";
import { compareLandings } from "@/game/frontier/forecast";
import { FORMATION_H, RETREAT_AT, SIEGE_MIN_H, approachOf, formationAt, gritOf, knownFormation, withOldPlan, type ApproachId, type Formation } from "@/game/frontier/tactics";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 23, 12);
const rich = (seed = 7) => { const s = lifted(start(T0, seed)); s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 4 }); s.stock = { metals: 9000, minerals: 9000, data: 900 }; musterCaptains(s, T0); return s; };
const remnant = (s: F.FSave) => worlds(s).find((p) => p.owner === "remnant" && p.system === 3)!.coord;

describe("How you attack", () => {
  const ARMY = { escort: 40, striker: 26, lander: 4 };
  /** A fleet that wins, landed on a world whose defenders stand like this. */
  const landed = (approach: ApproachId | undefined, form: Formation, seed = 5) => {
    const s = rich(), c = worlds(s).find((p) => p.owner === "remnant" && p.system < 6 && p.drones >= 5 && p.drones < 20 && formationAt(s, p.coord, T0) === form)!.coord;
    s.intel[c] = F.fullIntel(s, c, T0, "the Drift");
    const t = F.launch(s, c, ARMY, T0, seed, undefined, undefined, false, { approach });
    return { c, before: s, out: t, s: F.advance(t, t.fleets[0].arrivesAt) };
  };

  it("no approach is best at everything, however they stand", () => {
    for (const form of ["wall", "swarm", "open"] as Formation[]) {
      const { before, c } = landed(undefined, form), by = (send: Partial<F.Ships>) => Object.fromEntries(compareLandings(before, c, send, undefined, {}, T0).map((o) => [o.id, o]));
      const big = by(ARMY);
      expect(big.siege.odds!.share).toBeLessThan(Math.min(big.storm.odds!.share, big.precision.odds!.share));
      expect(big.precision.odds!.loot!).toBeGreaterThan(Math.max(big.storm.odds!.loot!, big.siege.odds!.loot!));
      expect(big.storm.hold).toBeLessThan(Math.min(big.siege.hold, big.precision.hold));
      expect(big.siege.wait[0]).toBeGreaterThan(0);
      // The smallest fleet that nearly always wins: a storm needs the least, precision the most.
      const need = (id: ApproachId) => { let k = 1; while (by({ escort: k, striker: k })[id].odds!.win < 0.9) k++; return k; };
      expect(need("storm")).toBeLessThan(need("precision"));
      expect(need("siege")).toBeLessThanOrEqual(need("precision"));
    }
  });

  it("a storm breaks part of the loot, precision finds more, and an open ring lets some of it flee", () => {
    const haul = (a: ApproachId | undefined, form: Formation) => { const { s } = landed(a, form), f = s.fleets[0]; return Object.values(F.spoils(s, f, f.landedAt!)).reduce((x, y) => x + y, 0) / Object.values(F.lootNow(s, f.coord, f.landedAt!)).reduce((x, y) => x + y, 0); };
    expect(haul(undefined, "wall")).toBe(1);
    expect(haul("storm", "wall")).toBeGreaterThanOrEqual(0.5);
    expect(haul("storm", "wall")).toBeLessThan(0.86);
    expect(haul("siege", "open")).toBeCloseTo(0.6, 1);
    expect(haul("precision", "wall")).toBeGreaterThan(1.14);
    expect(haul("precision", "wall")).toBeLessThanOrEqual(1.31);
  });

  it("a storm holds the planet half as long for a dearer outpost", () => {
    const claim = (a: ApproachId) => { const { s, c } = landed(a, "wall"), f = s.fleets[0], price = F.nextClaimCost(s).metals!, t = F.chooseLanding(s, f.id, "claim", f.landedAt!, "mine"), h = t.fleets[0]; return { hours: (h.claim!.until - f.landedAt!) / H, paid: (s.stock.metals - t.stock.metals) / price, strike: h.claim!.strike, level: F.advance(t, h.claim!.until).colonies[c]?.level }; };
    const storm = claim("storm"), siege = claim("siege"), precision = claim("precision");
    expect(storm.hours).toBe(siege.hours / 2);
    expect(storm.paid).toBeGreaterThan(1.2);
    expect(storm.paid).toBeLessThanOrEqual(1.51);
    expect(siege.paid).toBeCloseTo(1, 1);
    expect([storm.level, siege.level]).toEqual([1, 1]);
    expect(precision.level).toBeGreaterThanOrEqual(1);
  });

  it("a wall never strikes back, a swarm always does unless a storm was quicker", () => {
    const chance = (a: ApproachId, form: Formation) => { const { s, c } = landed(a, form), f = s.fleets[0]; return F.strikeChance(s, c, f.landedAt!, F.aftermath(s, f)); };
    expect(chance("siege", "wall")).toBe(0);
    expect(chance("siege", "swarm")).toBe(1);
    expect(chance("storm", "swarm")).toBe(0.5);
  });

  it("a siege takes hours, can be called off, and flies home as fast as any other", () => {
    const a = landed("siege", "wall"), b = landed(undefined, "wall"), fa = a.out.fleets[0], fb = b.out.fleets[0];
    const wait = fa.arrivesAt - fb.arrivesAt;
    const here = (h: number) => onGround({ wait: h, help: 1 }, terrainOf(a.out, a.c), "siege").wait;
    expect(wait).toBe(here(approachOf("siege", false, fa.grit).wait) * H);
    expect(wait).toBeGreaterThanOrEqual(here(SIEGE_MIN_H) * H);
    expect(wait).toBeLessThan(12 * H);
    const home = (s: F.FSave) => { const f = s.fleets[0], t = F.chooseLanding(s, f.id, "leave", f.landedAt!).fleets[0]; return t.returnsAt! - t.backAt!; };
    expect(home(a.s)).toBe(home(b.s));
    const off = F.recall(a.out, fa.id, fa.arrivesAt - H).fleets[0];
    expect(off.returnsAt! - off.backAt!).toBe(fb.arrivesAt - T0);
  });

  it("what you scanned when you left is what you meet", () => {
    const { out } = landed("siege", "wall"), late = structuredClone(out);
    late.fleets[0].arrivesAt += FORMATION_H * H;
    expect(F.advance(late, late.fleets[0].arrivesAt).fleets[0].form).toBe("wall");
  });

  it("a fleet told to turn back saves ships in a fight it can't win", () => {
    const send = { escort: 20, striker: 10 }, them = { drone: 70, turret: 20 };
    const on = battle(send, them, 9), off = battle(send, them, 9, undefined, undefined, RETREAT_AT);
    expect(off.fled).toBe(true);
    expect(on.fled).toBe(false);
    const left = (r: typeof on) => Object.values(r.attacker.end).reduce((a, b) => a + b, 0);
    expect(left(off)).toBeGreaterThan(left(on));
  });

  it("against a raid a siege buys time, and precision leaves more to salvage", () => {
    const meet = (approach: ApproachId, n: number) => { const s = rich(); F.sendRaid(s, T0, { heat: 8, home: true }); const spot = meetPoints(s, s.incoming!, T0).at(-1)!.system; s.ships = F.fleetSet({ escort: 200 }); s.incoming!.force = { drone: 40, raider: 10 }; const t = intercept(s, spot, { escort: n }, "catch", T0, 3, { approach }), f = t.fleets.find((x) => x.hunt)!, was = t.incoming!.arrivesAt; return { was, s: F.advance(t, f.arrivesAt) }; };
    const few = meet("siege", 6), storm = meet("storm", 6);
    expect(few.s.incoming!.arrivesAt - few.was).toBe(DELAY_H * H);
    expect(storm.s.incoming!.arrivesAt).toBe(storm.was);
    const got = (a: ApproachId) => Number(/salvaged (\d+) Metals/.exec(meet(a, 150).s.reports.find((r) => r.title === "Raid caught")!.body)![1]);
    expect(got("precision")).toBeGreaterThan(got("siege") * 2.5);
  });

  it("the stronger the planet, the longer a siege and the more precision spares", () => {
    const weak = gritOf({ drone: 4, turret: 1 }), mid = gritOf({ drone: 12, turret: 4 }), strong = gritOf({ drone: 50, turret: 20 });
    expect([weak, strong]).toEqual([expect.closeTo(0.04, 1), 1]);
    const wait = [weak, mid, strong].map((g) => approachOf("siege", false, g).wait), loot = [weak, mid, strong].map((g) => approachOf("precision", false, g).loot);
    expect(wait).toEqual([3, 7, 12]);
    expect(loot[0]).toBeLessThan(loot[1]);
    expect(loot[1]).toBeLessThan(loot[2]);
    const level = (grit: number) => F.aftermath(rich(), { approach: "precision", form: "wall", fought: true, grit }).level;
    expect([level(weak), level(strong)]).toEqual([1, 2]);
    // Fleets from before this rule keep what they were promised.
    expect(approachOf("siege").wait).toBe(12);
  });

  it("the screen shows the hours a siege will really take, and a range without an exact scan", () => {
    const { before, c, out } = landed("siege", "swarm"), siege = (s: F.FSave) => compareLandings(s, c, ARMY, undefined, {}, T0)[1].wait;
    expect(siege(before)).toEqual([out.fleets[0].wait! / H, out.fleets[0].wait! / H]);
    const blind = structuredClone(before);
    delete blind.intel[c];
    expect(siege(blind)).toEqual([SIEGE_MIN_H, 12].map((h) => onGround({ wait: h, help: 1 }, terrainOf(blind, c), "siege").wait));
  });

  it("a tactician halves the price, never the gain", () => {
    const plain = approachOf("siege"), soft = approachOf("siege", true);
    expect(soft.wait).toBe(plain.wait / 2);
    expect(soft.hull).toBe(plain.hull);
    expect(approachOf("storm", true).loot).toBe(0.8);
  });

  it("a fleet that left with an old plan still flies it", () => {
    const m = F.landingMods(rich());
    expect(withOldPlan(m, "flank", "wall").attack).toBeGreaterThan(m.attack);
    expect(withOldPlan(m, "flank", "swarm").attack).toBeLessThan(m.attack);
    expect(withOldPlan(m, undefined, "wall")).toEqual(m);
  });

  it("you only know how they stand from a defence scan, until they change it", () => {
    const s = rich(), c = remnant(s);
    expect(knownFormation(s, c, T0)).toBeNull();
    s.intel[c] = F.fullIntel(s, c, T0, "the Drift");
    expect(knownFormation(s, c, T0 + H)).toBe(formationAt(s, c, T0));
    expect(knownFormation(s, c, T0 + FORMATION_H * H)).toBeNull();
  });
});

describe("Captains", () => {
  it("one from the start, never more than four, each with another name", () => {
    const s = rich();
    expect(s.captains).toHaveLength(1);
    for (let i = 0; i < 6; i++) recruit(s, T0, "came along");
    expect(new Set(s.captains!.map((c) => c.name)).size).toBe(MAX_CAPTAINS);
  });

  it("learn from what they do, three traits at most", () => {
    const s = rich(), c = s.captains![0];
    for (let i = 0; i < TRAITS.brawler.after; i++) didDeed(s, c.id, "win", T0);
    expect(c.traits).toEqual(["brawler"]);
    for (const t of Object.values(TRAITS)) for (let i = 0; i < 9; i++) didDeed(s, c.id, t.from, T0);
    expect(c.traits).toHaveLength(MAX_TRAITS);
  });

  it("can only lead one fleet at a time, and a navigator is faster", () => {
    let s = rich();
    const c = s.captains![0].id, there = remnant(s), slow = F.flightMinutes(s, there, { escort: 5 }, false, c);
    s.captains![0].traits = ["navigator"];
    expect(F.flightMinutes(s, there, { escort: 5 }, false, c)).toBeLessThan(slow);
    s = F.launch(s, there, { escort: 5 }, T0, 1, undefined, undefined, false, { captain: c, approach: "storm" });
    expect(s.fleets[0]).toMatchObject({ captain: c, approach: "storm" });
    const other = worlds(s).find((p) => p.system === 2)!.coord;
    expect(() => F.launch(s, other, { escort: 5 }, T0, 1, undefined, undefined, false, { captain: c })).toThrow(/out with a fleet/);
  });

  it("are captured when the fleet is lost, and come back by a win there or by waiting", () => {
    const fall = () => { const s = rich(), there = remnant(s); const t = F.launch(s, there, { lander: 1 }, T0, 1, undefined, undefined, false, { captain: s.captains![0].id }); return { t: F.advance(t, t.fleets[0].arrivesAt), there }; };
    const { t, there } = fall();
    expect(t.captains![0].held?.coord).toBe(there);
    expect(captainBlocked(t, t.captains![0], t.lastVisit)).toMatch(/held/);
    const freed = structuredClone(t);
    freeCaptains(freed, there, T0);
    expect(freed.captains![0].held).toBeUndefined();
    expect(F.advance(t, t.captains![0].held!.until).captains![0].held).toBeUndefined();
    expect(HELD_H).toBeLessThan(28 * 24);
  });

  it("a lost fight can wound them, for a while", () => {
    const hurt = Array.from({ length: 40 }, (_, seed) => { const s = rich(); afterFight(s, s.captains![0].id, { won: false, share: 0.6, wiped: false, seed }, T0); return s; }).filter((s) => s.captains![0].hurtUntil);
    expect(hurt.length).toBeGreaterThan(5);
    expect(hurt.length).toBeLessThan(35);
    expect(captainBlocked(hurt[0], hurt[0].captains![0], T0 + H)).toMatch(/wounded/);
    expect(captainBlocked(hurt[0], hurt[0].captains![0], T0 + WOUND_H * H)).toBeNull();
  });
});

describe("Generals", () => {
  it("every plan and every raid belongs to one of them", () => {
    for (const k of ["retake", "strike", "encircle", "push", "forge"] as const) expect(GENERALS.map((g) => g.id)).toContain(planGeneral(k));
    const s = rich();
    F.sendRaid(s, T0, { heat: 8, home: true });
    expect(s.incoming!.general).toBeTruthy();
    expect(s.generals![s.incoming!.general!]).toBeTruthy();
    expect(s.world!.messages[0].who?.name).toBe(GENERALS.find((g) => g.id === s.incoming!.general)!.name);
  });

  it("two encounters show the weak spot, and a beaten one comes back stronger, up to a point", () => {
    const s = rich();
    expect(knowsWeakness(s, "hammer")).toBe(false);
    learnGeneral(s, "hammer", T0);
    generalMet(s, "hammer", true, T0);
    expect(knowsWeakness(s, "hammer")).toBe(true);
    expect(openFlank(s, { general: "hammer" } as F.Raid)).toBe(HAMMER_OPEN);
    const once = grudge(s, "hammer");
    expect(once).toBeGreaterThan(1);
    for (let i = 0; i < 9; i++) generalMet(s, "hammer", true, T0);
    expect(grudge(s, "hammer")).toBeLessThan(1.3);
    expect(generalState(s, "thief").beaten).toBe(0);
  });

  it("the Mason's guns point the wrong way once you know him", () => {
    const s = rich(), c = worlds(s).find((p) => p.owner === "remnant" && p.system === 7)!.coord;
    s.world!.plans = [{ id: "p1", kind: "forge", staging: c, since: T0, until: T0 + DAY } as never];
    const before = F.garrisonNow(s, c, T0).turrets;
    learnGeneral(s, "mason", T0); learnGeneral(s, "mason", T0);
    expect(F.garrisonNow(s, c, T0).turrets).toBeLessThan(before);
  });

  it("the Magpie turns around when you hold him up, if you know him", () => {
    const go = (known: boolean) => {
      const s = rich(4);
      F.sendRaid(s, T0, { heat: 4, home: true });
      const r = s.incoming!;
      r.general = "thief"; r.arrivesAt = T0 + 30 * H; r.force = { drone: 8, raider: 4 };
      s.generals = { thief: { insight: known ? 2 : 0, beaten: 0, won: 0 } };
      expect(readRaid(s, r) === null).toBe(!known);
      const p = meetPoints(s, r, T0).at(-1)!, t = intercept(s, p.system, { escort: 40 }, "delay", T0, 3);
      return F.advance(t, t.fleets[0].arrivesAt);
    };
    expect(go(true).incoming).toBeNull();
    expect(go(false).incoming!.arrivesAt).toBe(T0 + (30 + DELAY_H) * H);
  });
});

describe("Strange signals", () => {
  it("every system but yours hides one, every kind twice, another each season", () => {
    const list = (seed: number) => [2, 3, 4, 5, 6, 7, 8, 9].map((n) => findIn(seed, n));
    for (let seed = 1; seed < 30; seed++) for (const k of ["wreck", "ambush", "station", "people"] as FindKind[]) expect(list(seed).filter((x) => x === k)).toHaveLength(2);
    expect(new Set(Array.from({ length: 10 }, (_, i) => list(i).join())).size).toBeGreaterThan(8);
  });

  it("only show in systems you know", () => {
    const s = start(T0, 3);
    expect(signals(s).every((n) => sightOf(s)[n - 1] === "open")).toBe(true);
    expect(signals(rich())).toHaveLength(8);
  });

  const at = (kind: FindKind, seed = 7) => {
    const s = rich(seed), n = [2, 3, 4].find((x) => findIn(seed, x) === kind);
    if (!n) return null;
    const t = explore(s, n, { escort: 40, striker: 20, lander: 1 }, T0, s.captains![0].id, 5);
    return { n, s: F.advance(t, t.fleets[0].arrivesAt) };
  };
  it("every choice of every kind works, ends the signal and never costs the whole fleet", () => {
    for (const kind of ["wreck", "ambush", "station", "people"] as FindKind[]) {
      const x = Array.from({ length: 40 }, (_, i) => at(kind, i + 1)).find(Boolean)!, f = x.s.fleets[0];
      expect(f.phase).toBe("exploring");
      const options = findOptions(x.s, f, x.s.lastVisit);
      expect(options.at(-1)!.why ?? null).toBeNull();
      options.forEach((o, i) => {
        if (o.why) { expect(() => answerFind(x.s, f.id, i, f.arrivesAt)).toThrow(); return; }
        const t = answerFind(x.s, f.id, i, f.arrivesAt);
        expect(t.finds![x.n].choice).toBe(o.label);
        expect(signals(t)).not.toContain(x.n);
        expect(F.shipCount(t.fleets.find((y) => y.id === f.id)?.ships ?? {})).toBeGreaterThan(0);
        expect(() => explore(t, x.n, { escort: 1 }, f.arrivesAt)).toThrow();
      });
    }
  });

  it("nobody answers: the safe choice happens by itself, the same in one jump as in small steps", () => {
    const x = Array.from({ length: 40 }, (_, i) => at("station", i + 1)).find(Boolean)!, f = x.s.fleets[0], end = findUntil(f) + H;
    const jump = F.advance(x.s, end);
    expect(jump.finds![x.n].choice).toBe(findOptions(x.s, f, T0).at(-1)!.label);
    let step = x.s;
    for (let t = f.arrivesAt; t < end; t += H) step = F.advance(step, t);
    step = F.advance(step, end);
    expect(step.finds).toEqual(jump.finds);
    expect(step.captains).toEqual(jump.captains);
    expect(step.generals).toEqual(jump.generals);
  });
});

it("a save from before this update keeps working", () => {
  const s = rich();
  F.sendRaid(s, T0, { heat: 8, home: true });
  delete s.captains; delete s.generals; delete s.finds; delete s.incoming!.general;
  const t = F.advance(s, T0 + 9 * DAY);
  expect(t.captains!.length).toBeGreaterThan(0);
  expect(signals(t).length).toBeGreaterThan(0);
});
