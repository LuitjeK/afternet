import { describe, expect, it } from "vitest";
import { MAX_LINES, answerChannel, chatter, repliesTo } from "@/game/frontier/channel";
import * as D from "@/game/frontier/diplomacy";
import * as F from "@/game/frontier/engine";
import { FACTIONS, trustOf } from "@/game/frontier/factions";
import { jointBlocked } from "@/game/frontier/joint";
import { FAVOUR_TRUST, TIRED, busyWith, endWar, flightLands, friendsFly, friendsSend, lifeOf, moodOfPeople } from "@/game/frontier/neighbours";
import { endAsk } from "@/game/frontier/promises";
import { sector } from "@/game/frontier/sector";
import { neutral, start } from "./help";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 24, 12);
const met = { save: (seed = 4242) => {
  const s = start(T0, seed);
  s.stats.wins = 1;
  const t = F.advance(s, T0);
  t.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  return neutral(t);
} };
const war = (s: F.FSave) => { s.factions!.war = { pair: ["combine", "clans"], since: T0, until: T0 + 60 * H }; return s; };
const loved = (s: F.FSave) => { for (const f of FACTIONS) s.factions!.of[f.id].trust = 60; return s; };

describe("Peoples with a life of their own (4.1)", () => {
  it("go to war and make peace on their own in a season, and never lose their last world", () => {
    let wars = 0;
    for (const seed of [1, 7, 4242]) {
      let s = met.save(seed);
      for (let d = 1; d <= 20; d++) { s = F.advance(s, T0 + d * 24 * H); if (s.factions!.war) wars++; for (const id of ["combine", "clans"] as const) expect(s.factions!.of[id].planets.length).toBeGreaterThan(0); }
    }
    expect(wars).toBeGreaterThan(0);
  });

  it("a people at war or worn out has no ships for you", () => {
    const s = loved(met.save());
    expect(busyWith(s, "clans")).toBeNull();
    s.factions!.of.clans.life = { strength: TIRED - 1 };
    expect(moodOfPeople(s, "clans")).toBe("exhausted");
    expect(jointBlocked(s, "clans", T0)).toMatch(/tired/);
    war(s);
    expect(jointBlocked(s, "combine", T0)).toMatch(/at war/);
    expect(busyWith(s, "drift")).toBeNull();
  });

  it("the loser is weaker, and the winner takes a world", () => {
    const s = war(met.save()), w = s.factions!;
    w.of.clans.planets = sector(s.seed).slice(1, 4).map((p) => p.coord);
    w.of.clans.life = { strength: 35 }; w.of.combine.life = { strength: 90 };
    const had = w.of.combine.planets.length;
    endWar(s, T0);
    expect(w.war).toBeNull();
    expect(w.of.clans.planets).toHaveLength(2);
    expect(w.of.combine.planets).toHaveLength(had + 1);
    expect(lifeOf(s, "clans").strength).toBe(15);
  });

  it("a gift counts more when they are short of it", () => {
    const s = met.save();
    expect(D.giftTrust(s, "clans")).toBe(8);
    s.factions!.of.clans.life = { strength: 60, short: true };
    expect(D.giftTrust(s, "clans")).toBe(12);
  });
});

describe("Friends who come by themselves (4.2)", () => {
  const raided = () => {
    for (let i = 0; i < 40; i++) {
      const s = loved(met.save());
      s.nextId += i; s.incoming = null;
      F.sendRaid(s, T0, { heat: 8 });
      s.factions!.flights = []; s.factions!.asks = {}; friendsFly(s, T0);
      if (s.factions!.flights!.length) return s;
    }
    throw new Error("nobody ever came");
  };
  it("meet the raid, shoot part of it down, and ask something back", () => {
    const s = raided(), f = s.factions!.flights![0], before = s.incoming!.force.raider! + s.incoming!.force.drone!;
    expect(f.arrivesAt).toBeLessThan(s.incoming!.arrivesAt);
    flightLands(s, f, f.arrivesAt);
    expect(s.incoming!.force.raider! + s.incoming!.force.drone!).toBeLessThan(before);
    expect(s.factions!.flights!.some((x) => x.id === f.id)).toBe(false);
    const ask = s.factions!.asks[f.who];
    expect(ask?.favour).toBe(true);
    const trust = trustOf(s, f.who);
    expect(endAsk(s, f.who)).toMatch(/unanswered/);
    expect(trustOf(s, f.who)).toBe(trust - FAVOUR_TRUST);
  });
  it("strangers stay home, and so does a people at war", () => {
    const s = raided();
    s.factions!.flights = [];
    war(s); s.factions!.of.drift.trust = 0;
    friendsFly(s, T0);
    expect(s.factions!.flights).toHaveLength(0);
  });
  it("send a convoy when you lose a colony", () => {
    const s = loved(met.save());
    friendsSend(s, sector(s.seed)[5].coord, T0);
    const f = s.factions!.flights![0], metals = s.stock.metals;
    flightLands(s, f, f.arrivesAt);
    expect(s.stock.metals).toBe(metals + f.metals!);
  });
});

describe("The open channel (4.4)", () => {
  it("keeps talking, never the same thing twice in a row, and never grows without end", () => {
    const s = F.advance(met.save(), T0 + 20 * 24 * H), c = s.world!.channel!;
    expect(c.lines.length).toBeGreaterThan(20);
    expect(c.lines.length).toBeLessThanOrEqual(MAX_LINES);
    for (let i = 1; i < c.had.length; i++) expect(c.had[i]).not.toBe(c.had[i - 1]);
  });
  it("tells no story twice in a season", () => {
    let s = met.save(5); const seen: string[] = [];
    for (let d = 1; d <= 24; d++) { const before = s.world!.channel?.lines.at(-1)?.at ?? 0; s = F.advance(s, T0 + d * 12 * H); for (const l of s.world!.channel!.lines) if (l.at > before) seen.push(l.text); }
    expect(new Set(seen).size).toBeGreaterThan(seen.length * 0.9);
  });
  it("lets you end a war between two peoples", () => {
    const s = war(met.save());
    const topic = () => s.world!.channel?.topic;
    for (let i = 0; i < 60 && topic()?.key !== "war"; i++) chatter(s, T0);
    expect(topic()!.key).toBe("war");
    s.world!.channel!.nextAt = s.world!.channel!.topic!.until = T0 + 9 * H;
    const t = answerChannel(s, 0, T0);
    expect(t.factions!.war).toBeNull();
    expect(trustOf(t, "clans")).toBe(trustOf(s, "clans") + 5);
    expect(t.stock.metals).toBe(s.stock.metals - 800);
    expect(repliesTo(t)).toHaveLength(0);
    expect(() => answerChannel(t, 0, T0)).toThrow(/moved on/);
  });
  it("every reply in a season can be given without breaking the save", () => {
    let s = met.save(9), said = 0;
    for (let h = 6; h < 24 * 20; h += 6) {
      s = F.advance(s, T0 + h * H);
      s.stock.data += 500; s.stock.metals += 5000;
      const n = repliesTo(s).length;
      if (n) { s = answerChannel(s, h % n, T0 + h * H); said++; }
    }
    expect(said).toBeGreaterThan(8);
    expect(Number.isFinite(s.heat)).toBe(true);
  });
  it("a long absence gives the same world as small steps", () => {
    const end = T0 + 9 * 24 * H, one = F.advance(met.save(3), end);
    let many = met.save(3);
    for (let t = T0 + 5 * H; t < end; t += 5 * H) many = F.advance(many, t);
    many = F.advance(many, end);
    expect(many.world!.channel).toEqual(one.world!.channel);
    expect(many.factions).toEqual(one.factions);
  });
});
