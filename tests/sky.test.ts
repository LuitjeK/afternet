import { describe, expect, it } from "vitest";
import type { Colony } from "@/game/frontier/colonies";
import { worth } from "@/game/frontier/colonies";
import { answerFind, explore, findOptions, signals } from "@/game/frontier/finds";
import { ringNow } from "@/game/frontier/finale";
import * as F from "@/game/frontier/engine";
import { BAIT_EVERY_H, FIRST_H, STAY_H, headsFor, layBait, leviathanEvent, nextTo, scatter, smellOf, underIt } from "@/game/frontier/leviathan";
import { SECRETS, secretsOf, type SecretId } from "@/game/frontier/secrets";
import { sector } from "@/game/frontier/sector";
import { lifted, start } from "./help";

const H = 3_600_000, DAY = 24 * H, T0 = Date.UTC(2026, 11, 24, 8), SEED = 4242;
const free = sector(SEED).filter((p) => p.owner !== "home");
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 3, bulwark: 0, guard: F.fleetSet({}), queue: [], since: T0 - 99 * H, occupier: null });
const on = (id: SecretId, system?: number) => { const s = lifted(start(T0, SEED)); s.world!.secrets = [{ id, at: T0, until: T0 + SECRETS[id].hours * H, stage: 3, system }]; return s; };
/** The Leviathan resting over a system. */
const beast = (system: number) => { const s = lifted(start(T0, SEED)); s.world!.leviathan = { system, from: 0, leftAt: T0, arrivesAt: T0, here: false, leavesAt: 0, moves: 0 }; leviathanEvent(s).run(); return s; };

describe("Season secrets (5.1)", () => {
  it("are two different ones per season, with omens days ahead, and all of them pass", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 14; seed++) {
      let s = start(T0, seed);
      for (let d = 1; d <= 27; d++) {
        const before = new Map(secretsOf(s).map((x) => [x.id, x.stage]));
        s = F.advance(s, T0 + d * DAY);
        for (const x of secretsOf(s)) if (x.stage === 3 && before.get(x.id) !== 3) expect(before.get(x.id)).toBeGreaterThan(0);
      }
      const list = secretsOf(s);
      expect(new Set(list.map((x) => x.id)).size).toBe(2);
      for (const x of list) { seen.add(x.id); expect(x.stage).toBe(4); expect(x.until - T0).toBeLessThan(28 * DAY); }
    }
    expect(seen.size).toBeGreaterThan(5);
  });
  it("come later in a season that is already running", () => {
    let s = start(T0, 3);
    s = F.advance(s, T0 + 12 * DAY);
    delete s.world!.secrets;
    s = F.advance(s, T0 + 12 * DAY + H);
    for (const x of secretsOf(s)) { expect(x.stage).toBe(0); expect(x.at).toBeGreaterThan(T0 + 15 * DAY); }
  });
  it("change the rules only while they last", () => {
    const plain = lifted(start(T0, SEED)), coord = free.find((p) => p.owner === "remnant" && p.drones > 20)!.coord, ships = { escort: 3 };
    const drones = (s: F.FSave) => F.garrisonNow(s, coord, T0).drones;
    expect(drones(on("rust"))).toBeLessThan(drones(plain) * 0.7);
    expect(F.fleetMinutes(on("gate"), coord, ships)).toBeCloseTo(F.fleetMinutes(plain, coord, ships) / 2, -1);
    expect(F.raidWarningHours(on("gate"))).toBeLessThan(F.raidWarningHours(plain));
    expect(F.noticeChance(on("silence"), "surface", coord)).toBe(0);
    expect(worth(on("summer"), coord, "mine")).toBeCloseTo(worth(plain, coord, "mine") * 1.3);
    const system = Number(coord.split(":")[1]);
    expect(drones(on("nova", system))).toBeLessThan(drones(plain) * 0.6);
    expect(drones(on("nova", system === 5 ? 6 : 5))).toBe(drones(plain));
    const after = F.advance(on("rust"), T0 + 5 * DAY);
    expect(secretsOf(after)[0].stage).toBe(4);
  });
  it("the dark world can be visited once, also where you already solved the signal", () => {
    let s = on("rogue", 3);
    s.finds = { 3: { kind: "wreck", at: T0, choice: "x" } };
    s.ships = F.fleetSet({ escort: 4, lander: 1 });
    s.stock = { metals: 9000, minerals: 9000, data: 900 };
    expect(signals(s)).toContain(3);
    s = explore(s, 3, { escort: 4 }, T0);
    const f = s.fleets[0];
    s = F.advance(s, f.arrivesAt + 60_000);
    expect(findOptions(s, s.fleets[0], s.stockAt)[1].label).toBe("Copy the wall");
    s = answerFind(s, f.id, 1, f.arrivesAt + 120_000);
    expect(s.fleets[0].cargo.data).toBeGreaterThan(300);
    expect(s.finds![3].kind).toBe("wreck");
    expect(signals(s)).not.toContain(3);
  });
});

describe("The Leviathan (6.1)", () => {
  it("is announced two days before it arrives, and always goes to a neighbour", () => {
    let s = F.advance(start(T0, 8), T0 + FIRST_H * H + H);
    expect(s.world!.leviathan!.arrivesAt).toBeGreaterThan(s.stockAt + 40 * H);
    let was = s.world!.leviathan!;
    for (let d = 8; d < 27; d++) {
      s = F.advance(s, T0 + d * DAY);
      const l = s.world!.leviathan!;
      if (l.moves === was.moves + 1) expect(nextTo(was.system)).toContain(l.system);
      expect(l.system).toBeGreaterThan(0);
      was = l;
    }
    expect(was.moves).toBeGreaterThan(5);
  });
  it("eats garrisons, and they rebuild", () => {
    const p = free.find((x) => x.owner === "remnant" && x.drones > 20)!, before = F.garrisonNow(lifted(start(T0, SEED)), p.coord, T0).drones, s = beast(p.system), after = F.garrisonNow(s, p.coord, T0).drones;
    expect(after / before).toBeGreaterThan(0.3);
    expect(after / before).toBeLessThan(0.5);
    expect(F.garrisonNow(s, p.coord, T0 + 9 * DAY).drones).toBeGreaterThan(after);
  });
  it("silences colonies for a while and takes nothing", () => {
    const c = free.find((x) => x.system === 3)!.coord, s = lifted(start(T0, SEED));
    s.colonies = { [c]: colony(c) };
    s.world!.leviathan = { system: 3, from: 0, leftAt: T0, arrivesAt: T0 + H, here: false, leavesAt: 0, moves: 0 };
    expect(worth(s, c, "mine")).toBeGreaterThan(0);
    const there = F.advance(s, T0 + 2 * H);
    expect(underIt(there, c)).toBe(true);
    expect(worth(there, c, "mine")).toBe(0);
    const gone = F.advance(s, T0 + (STAY_H + 2) * H);
    expect(gone.colonies[c].level).toBe(3);
    expect(gone.colonies[c].occupier).toBeFalsy();
    expect(worth(gone, c, "mine")).toBeGreaterThan(0);
  });
  it("nobody lands under it", () => {
    const p = free.find((x) => x.system === 2 && x.owner === "remnant")!, s = beast(2);
    s.ships = F.fleetSet({ escort: 20 }); s.stock = { metals: 9000, minerals: 9000, data: 0 };
    expect(() => F.launch(s, p.coord, { escort: 20 }, T0, 1, undefined, undefined, false, { approach: "storm" })).toThrow(/Leviathan/);
  });
  it("follows the strongest smell, so you can lead it to The Bastion", () => {
    const s = beast(7);
    s.stock = { metals: 9000, minerals: 0, data: 0 };
    scatter(s, 5, 30);
    expect(headsFor(s)).toBe(5);
    const t = layBait(s, 9, T0);
    expect(smellOf(t, 9)).toBe(60);
    expect(headsFor(t)).toBe(9);
    expect(() => layBait(t, 9, T0 + H)).toThrow(/dumping/);
    expect(() => layBait(t, 2, T0 + BAIT_EVERY_H * H)).toThrow(/that far/);
    const full = ringNow(t, T0)!.drones, u = F.advance(t, t.world!.leviathan!.leavesAt + 15 * H);
    expect(u.world!.leviathan!.system).toBe(9);
    expect(ringNow(u, u.stockAt)!.drones).toBeLessThan(full * 0.9);
  });
  it("a raid turns around when it lies over the goal", () => {
    const s = beast(1);
    F.sendRaid(s, T0, { heat: 6, home: true });
    s.incoming!.arrivesAt = T0 + 2 * H;
    const t = F.advance(s, T0 + 3 * H);
    expect(t.incoming).toBeNull();
    expect(t.log.some((l) => l.text.includes("turned around"))).toBe(true);
  });
  it("one long absence gives the same as small steps", () => {
    const end = T0 + 14 * DAY, one = F.advance(start(T0, 5), end);
    let many = start(T0, 5);
    for (let t = T0; t < end; t += 7 * H) many = F.advance(many, t);
    many = F.advance(many, end);
    expect(many.world!.leviathan).toEqual(one.world!.leviathan);
    expect(many.world!.secrets).toEqual(one.world!.secrets);
  });
});
