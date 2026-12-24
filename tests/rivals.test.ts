import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { planetAt } from "@/game/frontier/sector";
import * as R from "@/game/frontier/rivals";
import { chatter } from "@/game/frontier/channel";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 24, 8), SEED = 4242;
/** Day six, everybody is there, nothing on its way, and you are rich. */
function met(seed = SEED) {
  let s = lifted(start(T0, seed));
  s.stats.wins = 4; // the peoples get in touch
  s = F.advance(s, T0 + 6 * DAY);
  s.stock = { metals: 9e4, minerals: 9e4, data: 9e3 };
  s.incoming = null;
  for (const id of R.RIVAL_IDS) Object.assign(R.rivalsOf(s)[id]!, { trust: 0, raid: undefined, flight: undefined, pact: undefined, plotting: false, grudge: undefined, nextAt: s.stockAt + 5 * H, dealAt: s.stockAt });
  return s;
}

describe("Rival commanders (4.3)", () => {
  it("turn up one after another, each with a base of their own that nobody else holds", () => {
    let s = start(T0, SEED);
    s = F.advance(s, T0 + (R.RIVALS_H - 1) * H);
    expect(R.alive(s)).toHaveLength(0);
    s = F.advance(s, T0 + (R.RIVALS_H + 1) * H);
    expect(R.alive(s)).toHaveLength(1);
    s = F.advance(s, T0 + 5 * DAY);
    expect(R.alive(s)).toHaveLength(3);
    const all = R.alive(s).flatMap((id) => R.rivalsOf(s)[id]!.worlds);
    expect(new Set(all).size).toBe(all.length);
    for (const c of all) expect(s.colonies[c]).toBeUndefined();
  });
  it("also turn up in a season that is already running", () => {
    let s = F.advance(start(T0, SEED), T0 + 10 * DAY);
    delete s.world!.rivals;
    s = F.advance(s, T0 + 10 * DAY + H);
    expect(R.alive(s)).toHaveLength(3);
  });
  it("stay within bounds, never share a world, and never raid you early or close together", () => {
    for (const seed of [5, 21, 88]) {
      let s = start(T0, seed);
      s.stats.wins = 4;
      const raids = new Map<string, number>();
      for (let t = 12; t <= 27 * 24; t += 12) {
        s = F.advance(s, T0 + t * H);
        if (s.incoming?.rival) raids.set(s.incoming.id, s.incoming.launchedAt);
        const all = R.alive(s).flatMap((id) => R.rivalsOf(s)[id]!.worlds), folk = Object.values(s.factions?.of ?? {}).flatMap((f) => f.planets);
        expect(new Set([...all, ...folk, ...Object.keys(s.colonies)]).size).toBe(all.length + folk.length + Object.keys(s.colonies).length);
        for (const id of R.alive(s)) expect(R.rivalsOf(s)[id]!.worlds.length).toBeLessThanOrEqual(R.RIVAL_WORLDS);
      }
      const at = [...raids.values()].sort((a, b) => a - b);
      if (at.length) expect(at[0]).toBeGreaterThanOrEqual(T0 + (R.RIVAL_RAID_DAY - 1) * DAY);
      at.slice(1).forEach((x, i) => expect(x - at[i]).toBeGreaterThanOrEqual(R.RIVAL_RAID_EVERY_H * H));
    }
  });
  it("do the same whether you look every hour or once a week", () => {
    const from = start(T0, 77), far = F.advance(from, T0 + 14 * DAY);
    let near = from;
    for (let t = 7; t <= 14 * 24; t += 7) near = F.advance(near, T0 + t * H);
    expect(F.advance(near, T0 + 14 * DAY).world!.rivals).toEqual(far.world!.rivals);
  });
  it("keep a pact until it ends, or show it before they break it", () => {
    let betrayed = 0;
    for (let seed = 1; seed <= 24; seed++) {
      let s = met(seed);
      const id: R.RivalId = "rask";
      s = R.makePact(s, id, s.stockAt);
      const until = R.rivalsOf(s)[id]!.pact!;
      let warned = false;
      for (let t = s.stockAt + 5 * H; t < until; t += 5 * H) {
        s = F.advance(s, t);
        const r = R.rivalsOf(s)[id]!;
        if (r.out) break;
        if (r.plotting) warned = true;
        if (!R.hasPact(s, id, t)) { expect(warned).toBe(true); betrayed++; break; }
        expect(s.incoming?.rival).not.toBe(id);
      }
    }
    expect(betrayed).toBeGreaterThan(2);
    expect(betrayed).toBeLessThan(20);
  });
  it("won't be attacked while you have a pact, and your own word counts too", () => {
    let s = met();
    s = R.makePact(s, "hale", s.stockAt);
    const c = R.rivalsOf(s).hale!.worlds[0];
    s.ships.escort = 60;
    expect(() => F.launch(s, c, { escort: 40 }, s.stockAt)).toThrow(/pact/);
    const before = R.rivalsOf(s).solenne!.trust;
    s = R.endPact(s, "hale", s.stockAt);
    expect(R.rivalsOf(s).solenne!.trust).toBeLessThan(before);
    expect(() => R.endPact(s, "hale", s.stockAt)).toThrow();
  });
  it("trade every day and a half, and remember who paid their enemies", () => {
    let s = met();
    const data = s.stock.data, now = s.stockAt;
    s = R.trade(s, "solenne", now);
    expect(s.stock.data).toBeGreaterThan(data);
    expect(() => R.trade(s, "solenne", now)).toThrow(/new in/);
    s = R.trade(s, "hale", now);
    expect(s.ships.striker).toBeGreaterThanOrEqual(6);
    s = R.incite(s, "hale", "rask", now);
    expect(R.rivalsOf(s).hale!.grudge).toBe("rask");
    expect(() => R.incite(s, "hale", "hale", now)).toThrow();
    s.stock = { metals: 0, minerals: 0, data: 0 };
    expect(() => R.incite(s, "rask", "hale", now)).toThrow(/enough/);
  });
  it("lose a world to you, hold it against you, and fall out of the race with the last one", () => {
    const s = met(), r = R.rivalsOf(s).solenne!;
    r.worlds = r.worlds.slice(0, 1);
    const c = r.worlds[0], escorts = s.ships.escort;
    R.rivalBeaten(s, "solenne", c, s.stockAt);
    expect(r.trust).toBe(-R.LOST_TRUST);
    expect(R.rivalAt(s, c)).toBeNull();
    expect(r.out).toBeGreaterThan(0);
    expect(s.ships.escort).toBeGreaterThan(escorts);
    expect(R.standings(s).at(-1)!.id).toBe("solenne");
    const later = F.advance(s, s.stockAt + 5 * DAY);
    expect(R.rivalsOf(later).solenne!.worlds).toHaveLength(0);
  });
  it("can be fought like any other planet, without Heat", () => {
    let s = met();
    const r = R.rivalsOf(s).rask!, c = F.planets(s).find((p) => p.system === 4 && p.owner === "wild" && !p.faction && !p.rival)!.coord, heat = s.heat;
    r.worlds = [c, ...r.worlds]; // near enough to need no breakthrough
    Object.assign(s.ships, { escort: 900, striker: 400, hauler: 20 });
    s.levels.shipyard = 12;
    s.stock = { metals: 9e5, minerals: 9e5, data: 9e4 };
    s.levels.comms_tower = 10;
    r.nextAt = s.stockAt + 40 * DAY;
    expect(F.planets(s).find((p) => p.coord === c)!.rival).toBe("rask");
    s = F.launch(s, c, { escort: 800, striker: 300 }, s.stockAt);
    s = F.advance(s, s.fleets[0].arrivesAt + H);
    expect(R.rivalAt(s, c)).toBeNull();
    expect(s.heat).toBeLessThanOrEqual(heat);
    expect(planetAt(s.seed, c)).toBeTruthy();
  });
  it("turn around when the season ends", () => {
    const s = met(), r = R.rivalsOf(s).rask!, ships = r.ships;
    s.incoming = { id: "x1", launchedAt: s.stockAt, arrivesAt: s.stockAt + 9 * H, force: { drone: 5, raider: 5 }, seed: 1, rival: "rask" };
    r.raid = "x1";
    R.turnBack(s, s.stockAt);
    expect(s.incoming).toBeNull();
    expect(r.ships).toBe(ships + 10);
  });
  it("talk on the open channel", () => {
    const s = met(), voices = new Set<string>();
    for (let i = 0; i < 60; i++) { chatter(s, s.stockAt + i * 12 * H); for (const l of s.world!.channel!.lines) voices.add(l.who); }
    expect(R.RIVAL_IDS.some((id) => voices.has(id))).toBe(true);
  });
});
