import { describe, expect, it } from "vitest";
import type { Colony } from "@/game/frontier/colonies";
import * as F from "@/game/frontier/engine";
import { GENERALS } from "@/game/frontier/generals";
import { LORD_AWAY_H, lordForce, lordGone, lordMove, lordOn, mood, raider, wants, whereabouts } from "@/game/frontier/lords";
import { sector } from "@/game/frontier/sector";
import { lifted, start } from "./help";

const H = 3_600_000, T0 = Date.UTC(2026, 11, 24, 8), SEED = 4242;
const colony = (coord: string, more: Partial<Colony> = {}) => ({ coord, role: "mine", level: 2, bulwark: 0, guard: F.fleetSet({}), queue: [], since: T0 - 99 * H, ...more }) as unknown as Colony;
const free = sector(SEED).filter((p) => p.owner !== "home");
const at = (n: number, i = 0) => free.filter((p) => p.system === n)[i].coord;
const run = () => { const s = lifted(start(T0)); s.stock = { metals: 0, minerals: 0, data: 0 }; return s; };

describe("Generals choose their own target", () => {
  it("Vann takes the weakest guarded world, and guards elsewhere change her mind", () => {
    const s = run();
    s.colonies = { [at(2)]: colony(at(2), { guard: F.fleetSet({ escort: 20 }) }), [at(3)]: colony(at(3)) };
    const list = Object.values(s.colonies);
    expect(wants(s, "hammer", list).coord).toBe(at(3));
    s.colonies[at(3)].guard = F.fleetSet({ escort: 60 });
    expect(wants(s, "hammer", list).coord).toBe(at(2));
  });

  it("Toller goes for a full storage, else for what earns most", () => {
    const s = run();
    s.colonies = { [at(2)]: colony(at(2), { level: 1 }), [at(3)]: colony(at(3), { level: 6 }) };
    expect(wants(s, "thief", Object.values(s.colonies)).coord).toBe(at(3));
    s.stock = { metals: 1e6, minerals: 1e6, data: 0 };
    expect(wants(s, "thief", Object.values(s.colonies)).coord).toBeUndefined();
  });

  it("Keel cuts the world that others hang on", () => {
    const s = run();
    // System 4 is only reached through 2 here.
    s.colonies = { [at(2)]: colony(at(2)), [at(4)]: colony(at(4)) };
    expect(wants(s, "mason", Object.values(s.colonies)).coord).toBe(at(2));
  });

  it("a raid says why it comes", () => {
    const s = run();
    s.colonies = { [at(2)]: colony(at(2)) };
    for (let i = 0; i < 12; i++) { const t = structuredClone(s); t.nextId += i; F.sendRaid(t, T0, { heat: 6 }); if (t.incoming!.target) { expect(t.log[0].text).toContain("because"); return; } }
    throw new Error("no raid went for the colony");
  });
});

describe("Generals fly around", () => {
  const met = () => { let s = run(); for (let h = 60; h < 300; h += 3) { s = F.advance(s, T0 + h * H); const g = GENERALS.find((x) => { const l = s.world!.lords?.[x.id]; return l?.here && l.leavesAt - T0 - h * H > 15 * H && Number(l.coord.split(":")[1]) < 6; }); if (g) return { s, id: g.id, now: T0 + h * H, coord: s.world!.lords![g.id]!.coord }; } throw new Error("nobody landed"); };

  it("all three appear, each on a world of their own, and never at your home or The Bastion", () => {
    let s = run();
    const seen = new Set<string>();
    for (let h = 0; h < 24 * 20; h += 6) {
      s = F.advance(s, T0 + h * H);
      const list = Object.values(s.world!.lords ?? {});
      expect(new Set(list.map((l) => l.coord)).size).toBe(list.length);
      for (const l of list) { expect(l.coord).not.toMatch(/^7:[19]:/); seen.add(l.coord); }
    }
    expect(Object.keys(s.world!.lords!)).toHaveLength(3);
    expect(seen.size).toBeGreaterThan(5);
  });

  it("make a garrison stronger while they are there, and leave it weaker", () => {
    const { s, id, coord, now } = met(), strong = F.garrisonNow(s, coord, now).drones, alone = structuredClone(s);
    alone.world!.lords![id]!.here = false;
    const plain = F.garrisonNow(alone, coord, now).drones;
    expect(strong - plain).toBe(lordForce(s, id, now));
    const left = structuredClone(s);
    lordMove(left, id, now);
    expect(F.garrisonNow(left, coord, now).drones).toBeLessThan(plain);
    expect(lordOn(left, coord)).toBeUndefined();
  });

  it("beaten where they stand, they are gone for days, and no raid carries their name", () => {
    const { s: was, id, coord, now } = met();
    let s = structuredClone(was);
    s.stock = { metals: 9e4, minerals: 9e4, data: 0 }; s.ships = F.fleetSet({ escort: 400, striker: 400 }); s.heat = 5; s.heatAt = now;
    s = F.launch(s, coord, { escort: 400, striker: 400 }, now, 7, { choice: "leave" }, undefined, true);
    s = F.advance(s, s.fleets.at(-1)!.arrivesAt);
    expect(s.stats.hunted).toBe(1);
    expect(lordGone(s, id)).toBe(true);
    expect(whereabouts(s, id).kind).toBe("gone");
    for (let r = 0; r < 1; r += 0.1) expect(raider(s, [], r)).not.toBe(id);
    expect(lordGone(F.advance(s, now + (LORD_AWAY_H + 40) * H), id)).toBe(false);
  });

  it("beyond the fog there is only a rumour", () => {
    const s = start(T0);
    s.world!.lords = { hammer: { coord: at(8), from: at(8), leftAt: T0, arrivesAt: T0, leavesAt: T0 + 30 * H, here: true, moves: 1 }, thief: { coord: at(2), from: at(2), leftAt: T0, arrivesAt: T0, leavesAt: T0 + 30 * H, here: true, moves: 1 } };
    expect(whereabouts(s, "hammer").kind).toBe("lost");
    expect(whereabouts(s, "thief").kind).toBe("heard");
    expect(whereabouts(s, "thief").text).not.toContain(at(2));
  });
});

describe("The Curator has a mood", () => {
  it("differs per season and only shows between the lines", () => {
    const all = new Set(Array.from({ length: 60 }, (_, i) => mood({ seed: i * 997 }).id));
    expect(all.size).toBe(4);
    let s = run();
    s = F.advance(s, T0 + 9 * 24 * H);
    const m = s.world!.messages.find((x) => mood(s).hints.includes(x.text));
    expect(m?.from).toBe("remnant");
    expect(m!.text).not.toContain(mood(s).id);
  });
});
