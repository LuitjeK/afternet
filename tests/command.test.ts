import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { battle } from "@/game/frontier/combat";
import { HELD_H, MAX_CAPTAINS, MAX_TRAITS, TRAITS, WOUND_H, afterFight, captainBlocked, didDeed, freeCaptains, musterCaptains, recruit } from "@/game/frontier/captains";
import { answerFind, explore, findIn, findOptions, findUntil, signals, type FindKind } from "@/game/frontier/finds";
import { sightOf } from "@/game/frontier/fog";
import { GENERALS, HAMMER_OPEN, generalMet, generalState, grudge, knowsWeakness, learnGeneral, openFlank, planGeneral, readRaid } from "@/game/frontier/generals";
import { DELAY_H, intercept, meetPoints } from "@/game/frontier/raids";
import { worlds } from "@/game/frontier/front";
import { FORMATION_H, TACTICS, fitOf, formationAt, knownFormation, withTactic, type Formation } from "@/game/frontier/tactics";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 23, 12);
const rich = (seed = 7) => { const s = lifted(start(T0, seed)); s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 4 }); s.stock = { metals: 9000, minerals: 9000, data: 900 }; musterCaptains(s, T0); return s; };
const remnant = (s: F.FSave) => worlds(s).find((p) => p.owner === "remnant" && p.system === 3)!.coord;

describe("Battle plans", () => {
  it("every formation has one plan that breaks it and one it was made for", () => {
    for (const f of ["wall", "swarm", "open"] as Formation[]) {
      const fits = TACTICS.map((t) => fitOf(t.id, f)).sort();
      expect(fits).toEqual(["even", "even", "right", "wrong"]);
      expect(fitOf(undefined, f)).toBe("even");
    }
  });

  it("the right plan wins an even fight more often, the wrong one less, and steady changes nothing", () => {
    const m = F.landingMods(rich()), wins = (id: "flank" | "siege" | "steady") => Array.from({ length: 200 }, (_, i) => battle({ escort: 30, striker: 20 }, { drone: 45, turret: 14 }, i * 71 + 3, withTactic(m, id, "wall"))).filter((r) => r.won).length;
    expect(withTactic(m, "steady", "wall")).toEqual(m);
    const right = wins("flank"), even = wins("steady");
    expect(right).toBeGreaterThan(even + 20);
    expect(withTactic(m, "strike", "wall").attack).toBeLessThan(m.attack);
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
    s = F.launch(s, there, { escort: 5 }, T0, 1, undefined, undefined, false, { captain: c, tactic: "flank" });
    expect(s.fleets[0]).toMatchObject({ captain: c, tactic: "flank" });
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
    const hurt = Array.from({ length: 40 }, (_, seed) => { const s = rich(); afterFight(s, s.captains![0].id, { won: false, share: 0.6, wiped: false, right: false, seed }, T0); return s; }).filter((s) => s.captains![0].hurtUntil);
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
