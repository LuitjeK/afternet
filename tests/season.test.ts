import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { BREAKTHROUGHS, HEAVY, breakDef, makeOffer, type BreakId } from "@/game/frontier/breakthroughs";
import { economyExtra, turretsAt, type Colony } from "@/game/frontier/colonies";
import { buildingNeeds, flightNeeds, missing } from "@/game/frontier/needs";
import { RACES, type RaceId } from "@/game/frontier/races";
import { ACTS, actAt, dayNumber } from "@/game/frontier/season";
import { sector } from "@/game/frontier/sector";
import { lifted } from "./help";
import { SPECS, specsOpen, type SpecBuilding, type SpecId } from "@/game/frontier/specs";

const H = 3_600_000, DAY = 24 * H;
const T0 = Date.UTC(2026, 11, 22, 12);
const run = (race: RaceId = "hearthborn", seed = 4242) => {
  const s = F.newFrontier("tester", "", T0, seed, race);
  s.stock = { metals: 90_000, minerals: 90_000, data: 90_000 };
  return s;
};
const planet = (sys: number, owner = "remnant", seed = 4242) => sector(seed).find((p) => p.system === sys && p.owner === owner)!.coord;
const colony = (coord: string): Colony => ({ coord, role: "mine", level: 1, bulwark: 1, since: T0, guard: F.fleetSet({}), queue: [], occupier: null });

describe("Season", () => {
  it("runs four acts on the calendar, also while you are away", () => {
    const s = run();
    expect([0, 5, 14, 22, 27.9].map((d) => actAt(s, T0 + d * DAY).id)).toEqual([1, 2, 3, 4, 4]);
    expect([dayNumber(s, T0), dayNumber(s, T0 + 6.5 * DAY), dayNumber(s, T0 + 40 * DAY)]).toEqual([1, 7, 28]);
    const away = F.advance(s, T0 + 23 * DAY);
    expect(away.season.act).toBe(4);
    expect(away.log.filter((l) => /^Act \d/.test(l.text))).toHaveLength(3);
    let step = s;
    for (let d = 1; d <= 23; d++) step = F.advance(step, T0 + d * DAY);
    expect(step.log.filter((l) => l.kind === "season")).toEqual(away.log.filter((l) => l.kind === "season"));
  });

  it("the Remnant grows with every act, but calm never means a raid by itself", () => {
    const s = run(), c = planet(5);
    const drones = ACTS.map((a) => F.garrisonNow(s, c, T0 + (a.from + 0.1) * DAY).drones);
    expect([...drones].sort((a, b) => a - b)).toEqual(drones);
    expect(drones[3]).toBeGreaterThan(drones[0] * 1.8);
    expect(F.heatNow(s, T0 + 1 * DAY)).toBe(0);
    expect(F.heatNow(s, T0 + 23 * DAY)).toBe(3);
    s.lab.theirs = ["early_warning"];
    expect(F.heatNow(s, T0 + 23 * DAY)).toBeLessThan(F.heatLimit(s));
  });

  it("runs from before the seasons have ended", () => {
    expect(F.isFSave(run())).toBe(true);
    expect(F.isFSave({ ...run(), version: 8 })).toBe(false);
  });
});

describe("Races", () => {
  it("Hearthborn build two things at once, but one building goes level by level", () => {
    const times = (race: RaceId, ids: string[]) => { let s = run(race); for (const id of ids) s = F.upgrade(s, id, T0); return s.queues.map((q) => q.startedAt - T0); };
    const [a, b, c] = times("hearthborn", ["metal_extractor", "solar_array", "data_uplink"]);
    expect([a, b]).toEqual([0, 0]);
    expect(c).toBeGreaterThan(0);
    expect(times("hearthborn", ["metal_extractor", "metal_extractor"])[1]).toBeGreaterThan(0);
    expect(times("ixen", ["metal_extractor", "solar_array"])[1]).toBeGreaterThan(0);
    let s = run("hearthborn");
    for (const id of ["metal_extractor", "metal_extractor", "solar_array"]) s = F.upgrade(s, id, T0);
    s = F.advance(s, T0 + 2 * DAY);
    expect([s.levels.metal_extractor, s.levels.solar_array]).toEqual([4, 4]);
    expect(makeOffer(run("hearthborn"))).toHaveLength(2);
    expect(makeOffer(run("vael"))).toHaveLength(3);
  });

  it("Vael get two escorts for one, and no shield", () => {
    const built = (race: RaceId, ship: "escort" | "lander") => { const s = run(race); s.levels.shipyard = 2; const t = F.buildShips(s, ship, 3, T0); return [t.queues[0].count, 90_000 - t.stock.metals]; };
    expect(built("vael", "escort")).toEqual([6, built("ixen", "escort")[1]]);
    expect(built("vael", "lander")).toEqual(built("ixen", "lander"));
    const s = run("vael"); s.levels.gun_platform = 5;
    expect(() => F.upgrade(s, "shield_generator", T0)).toThrow(/don't build shields/);
  });

  it("Ixen know what a study brings and can look further, but can't buy trust", () => {
    const s = run("ixen"), seen = F.foresight(s)!;
    expect(F.foresight(run("vael"))).toBeNull();
    const done = F.advance(F.startStudy(s, T0), T0 + 6 * H);
    expect(done.lab.offer).toEqual(seen);
    const other = F.lookFurther(s, T0);
    expect(F.foresight(other)).not.toEqual(seen);
    expect(other.stock.data).toBeLessThan(s.stock.data);
    expect(() => F.lookFurther(run("vael"), T0)).toThrow(/Ixen/);
    s.stats.wins = 1;
    expect(() => D.giveGift(F.advance(s, T0), "drift", T0)).toThrow(/Gifts/);
  });

  it("everyone starts with one faction that trusts them and one that doesn't", () => {
    for (const r of RACES) {
      const s = run(r.id); s.stats.wins = 1;
      const of = F.advance(s, T0).factions!.of;
      expect([of[r.friend].trust, of[r.foe].trust]).toEqual([25, -25]);
      expect(Object.values(of).filter((f) => f.trust === 0)).toHaveLength(1);
    }
  });
});

describe("Requirements", () => {
  it("say what is missing, and disappear once you have it", () => {
    const s = lifted(run()), far = planet(6, "wild");
    s.ships = F.fleetSet({ escort: 5 });
    expect(() => F.buildShips(s, "striker", 1, T0)).toThrow("Needs Shipyard 3.");
    expect(() => F.launch(s, far, { escort: 1 }, T0)).toThrow("Needs Shipyard 5 and a breakthrough in Fleet.");
    s.levels.shipyard = 5; s.lab.mine = ["lifeboats"];
    expect(missing(s, flightNeeds(s, far))).toBeNull();
    expect(F.launch(s, far, { escort: 1 }, T0).fleets).toHaveLength(1);
    expect(F.buildShips(s, "striker", 1, T0).queues).toHaveLength(1);
    s.colonies[far] = colony(far); s.lab.mine = [];
    expect(flightNeeds(s, far)).toEqual([]);
  });

  it("never ask for more than two things", () => {
    const s = run();
    for (const id of ["shipyard", "gun_platform", "scanner_array", "shield_generator", "metal_extractor", "mineral_refinery"]) for (let l = 1; l <= 12; l++) expect(buildingNeeds(s, id, l).length).toBeLessThanOrEqual(2);
    for (const p of sector(4242)) expect(flightNeeds(s, p.coord).length).toBeLessThanOrEqual(2);
  });

  it("an area you still miss is on offer at least every second study, for every race and seed", () => {
    for (const race of ["hearthborn", "vael", "ixen"] as const) for (let seed = 1; seed < 60; seed++) {
      const s = run(race, seed); s.levels.research_lab = 5;
      const since: Record<string, number> = { fleet: 0, defence: 0, realm: 0, intel: 0 };
      for (let i = 0; i < 6; i++) {
        const offer = makeOffer(s), areas = offer.map((id) => breakDef(id).area);
        for (const a of Object.keys(since)) since[a] = areas.includes(a as never) ? 0 : since[a] + 1;
        // Always pick from the first area, so the others stay missing.
        const pick = offer.find((id) => breakDef(id).area === "realm") ?? offer[0];
        s.lab.mine.push(pick); s.lab.theirs.push(offer.find((x) => x !== pick)!); s.lab.seen = areas;
        for (const a of Object.keys(since)) if (!s.lab.mine.some((id) => breakDef(id).area === a)) expect(since[a]).toBeLessThan(2);
      }
    }
  });
});

describe("Research Lab", () => {
  it("opens later studies and the heavier breakthroughs", () => {
    const s = run(); s.lab.mine = ["jammers", "decoys"];
    expect(() => F.startStudy(s, T0)).toThrow("Needs Research Lab 2.");
    s.levels.research_lab = 2;
    expect(F.startStudy(s, T0).lab.study).not.toBeNull();
    const heavy = (lab: number) => { let n = 0; for (let seed = 1; seed < 40; seed++) { const t = run("vael", seed); t.levels.research_lab = lab; n += makeOffer(t).filter((id) => HEAVY.includes(id)).length; } return n; };
    expect(heavy(2)).toBe(0);
    expect(heavy(3)).toBeGreaterThan(10);
    expect(new Set(HEAVY.map((id) => breakDef(id).area)).size).toBe(4);
    expect(BREAKTHROUGHS.length - HEAVY.length).toBe(16);
  });
});

describe("Specialisation", () => {
  const made = (b: SpecBuilding, id: SpecId, more: (s: F.FSave) => void = () => {}) => { const s = run(); s.levels[b] = 5; more(s); return F.specialise(s, b, id, T0); };

  it("comes at level 5, once, and stays", () => {
    const s = run();
    expect(() => F.specialise(s, "shipyard", "mass_yard", T0)).toThrow(/level 5/);
    s.levels.shipyard = 5;
    expect(specsOpen(s)).toEqual(["shipyard"]);
    const t = F.specialise(s, "shipyard", "elite_yard", T0);
    expect(specsOpen(t)).toEqual([]);
    expect(() => F.specialise(t, "shipyard", "mass_yard", T0)).toThrow(/already/);
    expect(() => F.specialise(s, "shipyard", "deep_core", T0)).toThrow(/Unknown/);
  });

  it("every choice does what it says", () => {
    const plain = run(); plain.levels.shipyard = 5;
    const mass = made("shipyard", "mass_yard"), elite = made("shipyard", "elite_yard");
    expect(F.shipsCost(mass, "striker", 10).metals).toBeLessThan(F.shipsCost(plain, "striker", 10).metals!);
    expect(F.shipsCost(elite, "striker", 10).metals).toBeGreaterThan(F.shipsCost(plain, "striker", 10).metals!);
    expect([F.shipEdge(mass), F.shipEdge(plain), F.shipEdge(elite)].map((n) => +n.toFixed(2))).toEqual([1.02, 1.12, 1.37]);

    const open = made("research_lab", "open_institute"), black = made("research_lab", "black_lab");
    expect(F.nextStudy(open).seconds).toBeLessThan(F.nextStudy(black).seconds);
    expect(F.raidEtaHours(open)).toBe(F.raidEtaHours(black) - 2);
    const pick = (s: F.FSave) => { const t = { ...s, lab: { ...s.lab, offer: ["jammers", "decoys", "lifeboats"] as BreakId[] } }; return F.chooseBreakthrough(t, "jammers", T0); };
    expect(pick(black).lab.theirs).toHaveLength(1);
    expect(pick({ ...black, lab: { ...black.lab, mine: ["reclaimers"] } }).lab.theirs).toHaveLength(0);

    const system = sector(4242).filter((p) => p.system === 2).map((p) => p.coord), first = planet(2);
    const net = F.advance(F.scan(made("scanner_array", "wide_net"), "surface", first, T0, 1), T0 + 3 * H);
    expect(system.every((c) => net.intel[c]?.surface)).toBe(true);
    const ear = made("scanner_array", "deep_ear"), plainEar = run();
    expect(F.raidWarningHours(ear)).toBe(F.raidWarningHours(plainEar) + 3);
    expect(F.noticeChance(ear, "defence", first)).toBe(F.noticeChance(plainEar, "defence", first) / 2);

    const c = planet(1, "wild"), own = (s: F.FSave) => { s.colonies[c] = colony(c); };
    const flak = made("gun_platform", "flak_ring", own), web = made("gun_platform", "planet_net", own);
    expect([F.homeForce(flak).turret, F.homeForce(web).turret]).toEqual([15, 5]);
    expect([turretsAt(flak, c), turretsAt(web, c)]).toEqual([2, 6]);

    const core = made("metal_extractor", "deep_core"), foundry = made("metal_extractor", "foundry");
    expect(economyExtra(core).mult).toMatchObject({ metals: 1.35, minerals: 0.85, data: 1 });
    const spent = (s: F.FSave) => 90_000 - F.upgrade(s, "solar_array", T0).stock.metals;
    expect(spent(foundry)).toBeLessThan(spent(core));
    const back = F.cancelBuilding(F.upgrade(foundry, "solar_array", T0), T0);
    expect(back.stock.metals).toBeCloseTo(foundry.stock.metals, 0);
    for (const pair of Object.values(SPECS)) for (const d of pair) expect(d.price.length).toBeGreaterThan(10);
  });
});
