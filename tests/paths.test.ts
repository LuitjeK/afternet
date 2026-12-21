import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { turretsAt, type Colony } from "@/game/frontier/colonies";
import { sector } from "@/game/frontier/sector";
import type { PathId } from "@/game/frontier/paths";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);
const run = (path?: PathId) => {
  let s = F.newFrontier("tester", "", T0, 4242);
  s.stock = { metals: 50_000, minerals: 50_000, data: 5_000 };
  s.ships = F.fleetSet({ escort: 60, striker: 40, lander: 6 });
  s.stats.wins = 1;
  if (path) s = F.choosePath(s, path, T0);
  return s;
};
const planet = (sys: number, owner = "remnant") => sector(4242).find((p) => p.system === sys && p.owner === owner)!.coord;
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 1, bulwark: 1, since: T0, guard: F.fleetSet({}), queue: [], occupier: null });
const land = (s: F.FSave, coord: string, ships: Partial<F.Ships>) => { s = F.launch(s, coord, ships, T0, 3); const at = s.fleets[0].arrivesAt; return { s: F.advance(s, at), at }; };

describe("Commander paths", () => {
  it("opens after a win or claim, and is chosen once", () => {
    const s = F.newFrontier("tester", "", T0, 4242);
    expect(() => F.choosePath(s, "shade", T0)).toThrow(/first/);
    const w = run("warden");
    expect(w.objectivesDone).toContain("f-path");
    expect(() => F.choosePath(w, "shade", T0)).toThrow(/already/);
  });

  it("only builds the ship of your own path", () => {
    expect(F.buildShips(run("privateer"), "corsair", 2, T0).queues).toHaveLength(1);
    expect(() => F.buildShips(run("privateer"), "phantom", 2, T0)).toThrow(/another/);
    expect(() => F.buildShips(run(), "corsair", 2, T0)).toThrow(/another/);
  });

  it("Privateer: home in half the time, corsairs carry loot, ransack ignores cargo room and needs a rest", () => {
    const c = planet(3);
    const flight = (p?: PathId) => { const { s, at } = land(run(p), c, { escort: 40, striker: 30 }); return F.chooseLanding(s, s.fleets[0].id, "leave", at).fleets[0].returnsAt! - at; };
    expect(flight("privateer")).toBe(flight() / 2);

    const base = run("privateer");
    base.ships.corsair = 20;
    const { s, at } = land(base, c, { escort: 40, striker: 30, corsair: 5 });
    const f = s.fleets[0], opts = F.landingOptions(s, f, at);
    expect(opts.find((o) => o.id === "plunder")!.ok).toBe(true);
    const loot = F.lootNow(s, c, at), heat = F.heatNow(s, at);
    const t = F.chooseLanding(s, f.id, "ransack", at);
    expect(t.fleets[0].cargo).toEqual(loot);
    expect(F.lootNow(t, c, at).metals).toBe(0);
    // A raid launches at heat 4 and takes 3 off, so count both.
    expect(F.heatNow(t, at) + (t.incoming && !s.incoming ? 3 : 0)).toBeCloseTo(heat + 4);
    expect(t.path!.readyAt).toBe(at + 48 * H);
    expect(F.landingOptions(run("warden"), f, at).some((o) => o.id === "ransack")).toBe(false);
  });

  it("Warden: two extra turrets per colony, and Call to Arms doubles them for one raid", () => {
    const c = planet(1, "wild");
    const s = run("warden"), plain = run();
    s.colonies[c] = colony(c); plain.colonies[c] = colony(c);
    expect(turretsAt(s, c)).toBe(turretsAt(plain, c) + 2);
    expect(() => F.callToArms(s, T0)).toThrow(/No raid/);
    s.incoming = { id: "x", launchedAt: T0, arrivesAt: T0 + 8 * H, force: { drone: 10, raider: 2 }, seed: 7, target: c };
    const t = F.callToArms(s, T0);
    expect(F.defenceAgainst(t, t.incoming!).turret).toBe(2 * turretsAt(t, c));
    expect(() => F.callToArms(t, T0 + H)).toThrow(/ready again/);
    const lost = (x: F.FSave) => { const r = F.advance(x, T0 + 9 * H).reports.find((q) => q.kind === "raid")!; return (r.killed?.drone ?? 0) + (r.killed?.raider ?? 0); };
    expect(lost(t)).toBeGreaterThan(lost(s));
    expect(F.advance(t, T0 + 9 * H).incoming).toBeNull();
  });

  it("Shade: cheap scans, and a fleet of only Phantoms leaves no trace", () => {
    const c = planet(3), s = run("shade");
    expect(F.scanCost(s, "defence", c).data).toBe(Math.ceil(F.scanCost(run(), "defence", c).data! / 2));
    s.ships.phantom = 40;
    for (let seed = 1; seed < 40; seed++) expect(F.launch(s, c, { phantom: 40 }, T0, seed).fleets[0].reinforce).toBeUndefined();
    const { s: t, at } = land(s, c, { phantom: 40 });
    expect(t.fleets[0].phase).toBe("landed");
    expect([F.alertNow(t, c, at), F.heatNow(t, at)]).toEqual([0, 0]);
    const seen = land(s, c, { phantom: 39, escort: 1 });
    expect(F.alertNow(seen.s, c, seen.at)).toBe(1);
  });

  it("Shade: turns a calm world, and fails when it gets alarmed", () => {
    const c = planet(3), s = run("shade");
    expect(() => F.turnWorld(s, c, "mine", T0)).toThrow(/activity scan/);
    s.intel[c] = { activity: { at: T0, alert: 1, reinforce: 0.3 } };
    expect(() => F.turnWorld(s, c, "mine", T0)).toThrow(/alert/);
    s.intel[c] = { activity: { at: T0, alert: 0, reinforce: 0.15 } };
    const slots = F.colonySlotsLeft(s);
    const t = F.turnWorld(s, c, "archive", T0);
    expect(F.colonySlotsLeft(t)).toBe(slots - 1);
    const done = F.advance(t, T0 + 9 * H);
    expect(done.colonies[c]).toMatchObject({ role: "archive", level: 1, occupier: null });
    expect(F.heatNow(done, T0 + 8 * H)).toBeCloseTo(2, 1);
    expect(done.stats.wins).toBe(1);
    t.planets[c] = { alert: 2, alertAt: T0 + 7 * H, lostDrones: 0, lostTurrets: 0, lostAt: T0, taken: 0, takenAt: T0, adapted: 0 };
    const failed = F.advance(t, T0 + 9 * H);
    expect(failed.colonies[c]).toBeUndefined();
    expect(failed.path!.turning).toBeUndefined();
    expect(() => F.turnWorld(failed, c, "mine", T0 + 9 * H)).toThrow(/need/);
  });

  it("Shade: agents free an occupied colony, also when the realm is full", () => {
    const s = run("shade"), c = planet(2);
    for (const p of sector(4242).filter((x) => x.owner !== "home" && x.coord !== c).slice(0, 7)) s.colonies[p.coord] = colony(p.coord);
    s.colonies[c] = { ...colony(c), occupier: { drone: 9, turret: 2 } };
    expect(F.colonySlotsLeft(s)).toBe(0);
    const t = F.turnWorld(s, c, "mine", T0);
    expect(F.colonySlotsLeft(t)).toBe(0);
    const done = F.advance(t, T0 + 9 * H);
    expect(done.colonies[c].occupier).toBeNull();
    expect(done.stats.liberated).toBe(1);
    expect(done.stats.shipsLost).toBe(0);
  });

  it("a save from before paths gets the new ship types at zero everywhere", () => {
    const old = run();
    const c = planet(1, "wild");
    const three = { escort: 3, striker: 2, lander: 1 } as F.Ships;
    old.version = 3;
    old.ships = { ...three };
    old.colonies[c] = { ...colony(c), guard: { ...three } };
    old.fleets = [{ id: "f1", coord: c, ships: { ...three }, seed: 1, launchedAt: T0, arrivesAt: T0, phase: "back", backAt: T0, returnsAt: T0 + H, cargo: { metals: 0, minerals: 0, data: 0 } }];
    delete (old as Partial<F.FSave>).path;
    const s = F.advance(old, T0 + 2 * H);
    expect(s.path).toBeNull();
    expect(s.ships).toEqual(F.fleetSet({ escort: 6, striker: 4, lander: 2 }));
    expect(s.colonies[c].guard).toEqual(F.fleetSet(three));
  });
});
