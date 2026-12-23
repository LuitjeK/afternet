import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { battle } from "@/game/frontier/combat";
import { FILM_S, beats, scenes, turnText, turningPoint } from "@/game/frontier/film";
import { chapterMoment, momentsSince } from "@/game/frontier/moments";
import { REPORTERS, countLines, newsToday, newsUnread, readNews, storiesOf } from "@/game/frontier/news";
import { worlds } from "@/game/frontier/front";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 23, 12);
const fight = (a: number, d: number, seed: number, you: "attacker" | "defender" = "attacker"): F.Report => { const r = battle({ escort: a, striker: a }, { drone: d, turret: Math.round(d / 3) }, seed); return { id: "r1", at: T0, kind: "battle", title: "x", body: "", won: you === "attacker" ? r.won : !r.won, rounds: r.rounds, sides: F.battleSides(r, you) }; };

describe("The battle film", () => {
  it("lasts twenty seconds and gives the deciding round the most time", () => {
    for (let seed = 1; seed < 40; seed++) {
      const r = fight(10 + seed, 30, seed * 7), list = scenes(r), turn = turningPoint(r);
      expect(list.at(-1)!.to).toBeCloseTo(FILM_S);
      list.slice(1).forEach((x, i) => expect(x.from).toBeCloseTo(list[i].to));
      const rounds = list.filter((x) => x.kind === "round");
      expect(rounds).toHaveLength(r.rounds!.length);
      expect(Math.max(...rounds.map((x) => x.to - x.from))).toBeCloseTo(rounds[turn].to - rounds[turn].from);
      expect(turnText(r).length).toBeGreaterThan(5);
    }
  });

  it("the turning point is where the balance moved most towards the winner, from either side", () => {
    for (const you of ["attacker", "defender"] as const) for (let seed = 1; seed < 20; seed++) {
      const r = fight(26, 30, seed * 13, you), list = beats(r), turn = turningPoint(r);
      expect(turn).toBeLessThan(list.length);
      if (r.won) expect(F.power(list[turn].theirLoss)).toBeGreaterThan(0);
    }
  });
});

describe("Big moments", () => {
  it("a won landing, a conquest and a loss count once, the loss first; scans and defeats abroad don't", () => {
    let s = lifted(start(T0, 9));
    s.ships = F.fleetSet({ escort: 60, striker: 60, lander: 2 }); s.stock.minerals = 9000;
    const c = worlds(s).find((p) => p.owner === "remnant" && p.system === 2)!.coord;
    s = F.launch(s, c, { escort: 60, striker: 60, lander: 2 }, T0, 3);
    const at = s.fleets[0].arrivesAt;
    s = F.advance(s, at);
    expect(momentsSince(s, T0)).toMatchObject([{ kind: "landing", coord: c, fleet: s.fleets[0].id }]);
    expect(momentsSince(s, at)).toEqual([]);
    F.addReport(s, { at: at + 1, kind: "scan", title: "x", body: "" });
    F.addReport(s, { at: at + 2, kind: "battle", coord: c, title: "Defeat", body: "", won: false });
    F.addReport(s, { at: at + 3, kind: "colony", coord: c, title: "x", body: "", won: true });
    F.addReport(s, { at: at + 4, kind: "raid", coord: c, title: "x", body: "", won: false });
    expect(momentsSince(s, T0).map((m) => m.kind)).toEqual(["loss", "conquest", "landing"]);
  });

  it("every act begins once", () => {
    const s = start(T0, 9);
    expect(chapterMoment(s, 0, T0)?.act).toBe(1);
    expect(chapterMoment(s, 1, T0 + 2 * DAY)).toBeNull();
    expect(chapterMoment(s, 1, T0 + 15 * DAY)?.act).toBe(3);
  });
});

describe("The morning paper", () => {
  it("writes only about what happened the day before", () => {
    const s = start(T0, 5), home = worlds(s).find((p) => p.system === 2)!;
    expect(newsToday(s, T0 + 20 * H)).toBeNull();
    F.addReport(s, { at: T0 + 30 * H, kind: "colony", coord: home.coord, title: "x", body: "", won: true });
    s.world!.front.taken = {};
    expect(storiesOf(s, T0, T0 + DAY)).toEqual([]);
    expect(storiesOf(s, T0 + DAY, T0 + 2 * DAY)).toMatchObject([{ kind: "claimed", place: home.name, n: 1 }]);
    const issue = newsToday(s, T0 + 2 * DAY + H)!;
    expect(issue.day).toBe(3);
    expect(issue.lead.head + issue.lead.body).toContain(home.name);
    expect(newsToday(s, T0 + 2 * DAY + 9 * H)).toEqual(issue);
  });

  it("never leaves a gap in a sentence, whoever writes and whatever happened", () => {
    const papers = new Set<string>(), leads = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      let s = start(T0, seed);
      for (let d = 1; d <= 28; d++) {
        s = F.advance(s, T0 + d * DAY);
        const c = worlds(s)[(d * 5) % worlds(s).length].coord;
        F.addReport(s, { at: s.stockAt + 1, kind: (["raid", "battle", "colony"] as const)[d % 3], coord: d % 4 ? c : undefined, title: "x", body: "", won: d % 5 > 1, rounds: [{ attackerLost: {}, defenderLost: {} }] });
        const x = newsToday(s, T0 + d * DAY + H)!;
        papers.add(x.reporter.paper); leads.add(x.lead.head);
        expect(JSON.stringify(x)).not.toMatch(/[{]\w[}]|undefined|NaN/);
        expect(x.short.length).toBeLessThanOrEqual(4);
      }
    }
    expect(papers.size).toBe(REPORTERS.length);
    expect(leads.size).toBeGreaterThan(60);
    expect(countLines()).toBeGreaterThan(60);
  });

  it("is new once a day", () => {
    const s = start(T0, 5), t = T0 + 3 * DAY + H;
    expect(newsUnread(s, t)).toBe(true);
    const read = readNews(s, newsToday(s, t)!.day);
    expect(newsUnread(read, t)).toBe(false);
    expect(newsUnread(read, t + DAY)).toBe(true);
  });
});

it("the paper knows about neighbours and plans, not only about you", () => {
  const s = start(T0, 5);
  F.addLog(s, "season", "x", T0 + 5 * H, { kind: "neighbour", place: "Grell I" });
  expect(storiesOf(s, T0, T0 + DAY).map((x) => x.kind)).toContain("neighbour");
  expect(JSON.stringify(newsToday(s, T0 + DAY + H))).toContain("Grell I");
});
