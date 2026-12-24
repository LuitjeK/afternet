import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { battle } from "@/game/frontier/combat";
import { BIG_FIGHT, STUDY, SWING, answerOffer, commanderOf, lessonFrom, luck, momentOf, pushed, refuseTime, studied, yieldChance, yields } from "@/game/frontier/fights";
import { filmLength, momentAt, radio, scenes } from "@/game/frontier/film";
import { sector } from "@/game/frontier/sector";
import { lifted, start } from "./help";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 24, 8), SEED = 4242;
const target = sector(SEED).filter((p) => p.system < 6 && p.owner === "remnant").sort((a, b) => b.drones - a.drones)[0];
function rich(wins = 0) {
  const s = lifted(start(T0));
  s.stock = { metals: 40_000, minerals: 40_000, data: 3000 }; s.ships = F.fleetSet({ escort: 90, striker: 60, lander: 6 }); s.stats.wins = wins;
  s.intel[target.coord] = F.fullIntel(s, target.coord, T0, "test");
  return s;
}
const send = (s: F.FSave, seed: number, ships: Partial<F.Ships> = { escort: 60, striker: 40, lander: 2 }) => F.launch(s, target.coord, ships, T0, seed);
/** The first seed for which they do this. */
const seedFor = (s: F.FSave, what: string | null) => { for (let i = 1; i < 4000; i++) { const t = send(s, i), f = t.fleets[0], g = F.garrisonNow(t, target.coord, f.arrivesAt); if (!f.reinforce && yields(t, f, { drone: g.drones, turret: g.turrets }) === what) return i; } throw new Error(String(what)); };

describe("One unexpected moment", () => {
  it("opens up even fights and leaves a large lead alone", () => {
    const win = (k: number, lucky: boolean) => { let n = 0; for (let i = 1; i <= 300; i++) { const l = luck(i * 71), m = { attack: 1, hull: 1, shield: 0 }; if (battle({ escort: k, striker: k }, { drone: 24, turret: 6 }, i * 71, pushed(m, lucky ? l.mine : 1), pushed(m, lucky ? l.theirs : 1)).won) n++; } return n / 300; };
    let k = 4;
    while (win(k, false) < 0.95) k++;
    expect(win(k - 1, true)).toBeGreaterThan(0.1);
    expect(win(k - 1, true)).toBeLessThan(0.97);
    expect(win(Math.ceil(k * 1.6), true)).toBe(1);
    expect(win(Math.floor(k * 0.55), true)).toBe(0);
  });

  it("stays within its bounds, and the story always fits who had the luck", () => {
    const s = rich();
    for (let i = 0; i < 300; i++) {
      const l = luck(i * 977), m = momentOf(s, i * 977, { ground: target.coord, captain: s.captains?.[0]?.id, general: "thief" });
      for (const k of [l.mine, l.theirs]) { expect(k).toBeGreaterThanOrEqual(1 - SWING); expect(k).toBeLessThanOrEqual(1 + SWING); }
      expect(m.good).toBe(l.mine >= l.theirs);
    }
  });

  it("the report and the film tell it, with a line for everybody", () => {
    const s = rich(), t = F.advance(send(s, 5), T0 + 40 * H), r = t.reports.find((x) => x.rounds?.length)!;
    expect(r.moment!.text.length).toBeGreaterThan(10);
    expect(r.cast).toMatchObject({ where: "land", general: commanderOf(s, target.coord) });
    expect(momentAt(r)!).toBeGreaterThan(0);
    expect(momentAt(r)!).toBeLessThan(scenes(r).at(-1)!.from);
    const lines = radio(r);
    expect(lines.length).toBeGreaterThan(1);
    lines.forEach((l, i) => { if (i) expect(l.from).toBeGreaterThanOrEqual(lines[i - 1].to); expect(l.to).toBeLessThanOrEqual(filmLength(r) + 1e-6); });
  });
});

describe("One lesson after a big fight", () => {
  const after = () => { const t = F.advance(send(rich(), 5), T0 + 40 * H), r = t.reports.find((x) => x.offer?.kind === "lesson")!; return { t, r, now: T0 + 40 * H }; };

  it("only a big fight has something to teach", () => {
    expect(lessonFrom({ drone: BIG_FIGHT - 1 }, {}, T0)).toBeUndefined();
    expect(lessonFrom({ drone: BIG_FIGHT }, {}, T0)).toBeDefined();
  });

  it("gives Data, or shows them, or makes the next fight easier, and only one of these", () => {
    const { t, r, now } = after();
    const data = answerOffer(t, r.id, "wrecks", now);
    expect(data.stock.data - F.advance(t, now).stock.data).toBe(r.offer!.data);
    expect(() => answerOffer(data, r.id, "study", now)).toThrow();
    const known = (s: F.FSave) => s.world!.plans.filter((p) => p.known).length + Object.values(s.intel).filter((i) => i.defence).length;
    expect(known(answerOffer(t, r.id, "follow", now))).toBeGreaterThan(known(t));
    const study = answerOffer(t, r.id, "study", now), id = r.offer!.general!;
    expect(studied(study, id)).toBe(STUDY);
    expect(() => answerOffer(t, r.id, "wrecks", now + 90 * H)).toThrow();
  });

  it("what you studied counts for one fight", () => {
    const s = rich();
    s.studied = { [commanderOf(s, target.coord)]: true };
    expect(F.advance(send(s, 5), T0 + 40 * H).studied).toEqual({});
  });
});

describe("They don't always fight on", () => {
  it("fight your first fleets, and doubt only somebody much stronger", () => {
    const s = rich(0), f = send(s, 1).fleets[0];
    for (let i = 0; i < 60; i++) expect(yields(s, { ...f, seed: i * 13 }, { drone: 10 })).toBeNull();
    s.stats.wins = 5;
    for (let i = 0; i < 60; i++) expect(yields(s, { ...f, seed: i * 13 }, { drone: 400 })).toBeNull();
  });

  it("drones that flee stand guard somewhere else", () => {
    const s = rich(5), t = send(s, seedFor(s, "flee")), before = sector(SEED).reduce((a, p) => a + F.garrisonNow(t, p.coord, t.fleets[0].arrivesAt).drones, 0);
    const u = F.advance(t, t.fleets[0].arrivesAt), r = u.reports[0];
    expect(r.title).toContain("without a fight");
    expect(u.fleets[0].phase).toBe("landed");
    const to = /\((\d:\d:\d)\)/.exec(r.body)![1];
    expect(F.garrisonNow(u, to, t.fleets[0].arrivesAt).drones).toBeGreaterThan(F.garrisonNow(t, to, t.fleets[0].arrivesAt).drones);
    expect(sector(SEED).reduce((a, p) => a + F.garrisonNow(u, p.coord, t.fleets[0].arrivesAt).drones, 0)).toBeLessThan(before);
  });

  it("mercy pays in calm, the other way pays in Metals, and both are remembered", () => {
    const s = rich(5), t = send(s, seedFor(s, "surrender")), at = t.fleets[0].arrivesAt, u = F.advance(t, at), r = u.reports.find((x) => x.offer?.kind === "mercy")!;
    const kind = answerOffer(u, r.id, "release", at), hard = answerOffer(u, r.id, "strip", at);
    expect(yieldChance(kind)).toBeGreaterThan(yieldChance(hard));
    expect(hard.stock.metals).toBeGreaterThan(kind.stock.metals);
    expect(F.heatNow(kind, at)).toBeLessThan(F.heatNow(hard, at));
  });

  it("they ask for time: you wait or you don't, and the fleet always gets there", () => {
    const s = rich(5), t = send(s, seedFor(s, "time")), at = t.fleets[0].arrivesAt, u = F.advance(t, at), f = u.fleets[0];
    expect(f.phase).toBe("out");
    expect(f.arrivesAt).toBe(at + 4 * H);
    const now = refuseTime(u, f.id, at + H);
    expect(now.reports.some((r) => r.rounds?.length)).toBe(true);
    const later = F.advance(u, at + 4 * H);
    expect(later.fleets[0].phase).toBe("landed");
    const home = (x: F.FSave) => { const y = F.chooseLanding(x, x.fleets[0].id, "leave", x.fleets[0].landedAt!).fleets[0]; return y.returnsAt! - y.backAt!; };
    expect(home(later)).toBe(at - T0);
    expect(home(now)).toBe(at - T0);
  });
});
