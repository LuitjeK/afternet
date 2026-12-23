import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { lifted, start } from "./help";
import * as D from "@/game/frontier/diplomacy";
import { factionAt, type FactionId } from "@/game/frontier/factions";
import { allShips, cutOf, partnerShips, splitBattle } from "@/game/frontier/joint";
import { sector } from "@/game/frontier/sector";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 22, 12);
const run = (trust = 40, seed = 4242) => {
  const s = lifted(start(T0, seed));
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 10 });
  s.stats.wins = 1;
  const met = F.advance(s, T0);
  met.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  for (const f of Object.values(met.factions!.of)) f.trust = trust;
  return met;
};
const target = (s: F.FSave, system = 3) => sector(s.seed).find((p) => p.owner === "remnant" && p.system === system && !factionAt(s, p.coord))!.coord;
const send = { escort: 20, striker: 15, lander: 3 };
const go = (s: F.FSave, id?: FactionId, ships: Partial<F.Ships> = send, seed = 3, system = 3) => F.launch(s, target(s, system), ships, T0, seed, undefined, id);
const land = (s: F.FSave) => F.advance(s, s.fleets[0].arrivesAt);

describe("Joint attacks", () => {
  it("only friends come, once per 48 hours, and never for a handful of ships", () => {
    expect(() => go(run(29), "clans")).toThrow(/30 trust/);
    const s = go(run(), "clans");
    expect(s.fleets[0].partner!.id).toBe("clans");
    expect(() => F.launch(s, target(s, 4), { escort: 5 }, T0 + H, 3, undefined, "clans")).toThrow(/ready in 47 h/);
    expect(() => go(run(), "drift", { escort: 1 })).toThrow(/larger fleet/);
    const c = target(run());
    const own = run();
    own.colonies[c] = { coord: c, role: "mine", level: 1, bulwark: 0, since: T0, guard: F.fleetSet({}), queue: [], occupier: null };
    expect(() => F.launch(own, c, send, T0, 3, undefined, "clans")).toThrow(/only join attacks/);
  });

  it("they bring ships by what you send, and more as your ally", () => {
    const s = run(60), mine = F.power(send);
    const share = (id: FactionId, x = s) => F.power(partnerShips(x, id, send)) / mine;
    expect(share("clans")).toBeCloseTo(0.8, 1);
    expect(share("combine")).toBeCloseTo(0.5, 1);
    expect(share("drift")).toBeCloseTo(0.4, 1);
    expect(share("clans", D.sealAlliance(s, "clans", T0))).toBeCloseTo(1.1, 1);
  });

  it("you win together where you would lose alone", () => {
    let alone = 0, together = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const few = { escort: 11, striker: 7, lander: 1 };
      alone += land(go(run(40, seed), undefined, few, seed, 5)).stats.wins - 1;
      together += land(go(run(40, seed), "clans", few, seed, 5)).stats.wins - 1;
    }
    expect(together).toBeGreaterThan(alone + 5);
  });

  it("losses are split, never more than either side had", () => {
    for (let n = 0; n <= 25; n++) {
      const f = { ships: F.fleetSet({ escort: 10, lander: 1 }), partner: { id: "clans", ships: F.fleetSet({ escort: 15 }) } } as unknown as F.Fleet;
      const all = allShips(f);
      expect(all.escort).toBe(25);
      const r = splitBattle(f, { won: true, rounds: [], attacker: { start: all, end: { ...all, escort: 25 - n }, lost: { escort: n } }, defender: { start: {}, end: {}, lost: {} } });
      expect(r.attacker.end.escort! + f.partner!.ships.escort).toBe(25 - n);
      expect(Math.min(r.attacker.end.escort!, f.partner!.ships.escort)).toBeGreaterThanOrEqual(0);
    }
    const last = { ships: F.fleetSet({ escort: 1 }), partner: { id: "clans", ships: F.fleetSet({ striker: 9 }) } } as unknown as F.Fleet;
    expect(splitBattle(last, { won: true, rounds: [], attacker: { start: {}, end: { striker: 9 }, lost: { escort: 1 } }, defender: { start: {}, end: {}, lost: {} } }).attacker.end.escort).toBe(1);
  });

  it("the loot is shared, and the planet is as empty as if one fleet took it all", () => {
    const s = land(go(run(), "clans", { escort: 40, striker: 30, lander: 10 }));
    const f = s.fleets[0], all = F.lootNow(s, f.coord, f.arrivesAt);
    expect(f.partner!.cut).toBeCloseTo(0.44, 1);
    expect(s.factions!.of.clans.trust).toBe(40 + 5 + 3);
    expect(s.stats.joint).toBe(1);
    const t = F.chooseLanding(s, f.id, "plunder", f.arrivesAt);
    expect(t.fleets[0].cargo.metals / all.metals).toBeCloseTo(1 - f.partner!.cut!, 1);
    expect(F.lootNow(t, f.coord, f.arrivesAt).metals).toBeLessThan(all.metals * 0.02);
    expect(cutOf("combine", send, partnerShips(s, "combine", send))).toBeCloseTo(0.17, 1);
  });

  it("the Drift keeps half the calls for help from getting out", () => {
    const calls = (id: FactionId) => Array.from({ length: 200 }, (_, i) => go(run(), id, send, i * 7919)).filter((s) => s.fleets[0].reinforce).length;
    const drift = calls("drift"), clans = calls("clans");
    expect(clans).toBeGreaterThan(0);
    expect(drift / clans).toBeGreaterThan(0.3);
    expect(drift / clans).toBeLessThan(0.7);
  });

  it("turning back leaves them waiting, and breaking the alliance sends them home", () => {
    const s = go(run(60), "clans");
    expect(F.recall(s, s.fleets[0].id, T0 + 60_000).factions!.of.clans.trust).toBe(56);
    const t = D.breakAlliance(D.sealAlliance(s, "clans", T0), T0);
    expect(t.fleets[0].partner).toBeUndefined();
  });
});
