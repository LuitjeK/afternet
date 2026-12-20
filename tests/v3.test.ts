import { describe, expect, it } from "vitest";
import * as L from "@/game/local";
import { kkey } from "@/game/missions";
import { hourlyRates, rankIndex, type Levels } from "@/game/config";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 21, 12);

/** A game standing at Chapter IV with Null Meridian scanned, the Beacon at stage 3 and three probes home. */
function atMeridian() {
  const s = L.newGame("tester", "", T0, null, 42);
  s.chapter = 3;
  s.objectivesDone = ["o-mine", "o-scan1", "o-disc1", "o-choose1", "o-sa1", "o-signal1", "o-probes2", "o-disc5", "o-spec", "o-frag3", "o-xeno", "o-frag5"];
  s.meridianAt = T0;
  s.knowledge[kkey("system", "meridian")] = "scanned";
  s.knowledge[kkey("planet", "meridian-1")] = "scanned";
  s.levels.relay_beacon = 3;
  s.levels.probe_bay = 3;
  s.probes.push({ id: "px1", name: "P2", status: "docked", type: "surveyor" }, { id: "px2", name: "P3", status: "docked", type: "scout" });
  return s;
}

describe("v3: finale, ending, epilogue", () => {
  it("the Relay stays sealed until three probes listen, then opens 12 of every 24 hours", () => {
    let s = atMeridian();
    expect(() => L.launchMission(s, "survey", "meridian-1", T0, 1)).toThrow(/Listen/);
    s = L.listen(s, T0);
    expect(s.probes.filter((p) => p.status === "in_flight")).toHaveLength(3);
    s = L.advance(s, T0 + 10 * H);
    expect(s.listenedAt).not.toBeNull();
    expect(s.objectivesDone).toContain("o-listen");
    const opened = s.listenedAt!;
    expect(L.relayWindow(s, opened + 2 * H).open).toBe(true);
    expect(L.relayWindow(s, opened + 13 * H).open).toBe(false);
    expect(() => L.launchMission(s, "survey", "meridian-1", opened + 13 * H, 1)).toThrow(/closed/);
    s = L.launchMission(s, "survey", "meridian-1", opened + 1 * H, 5, { risk: "careful" });
    s = L.advance(s, opened + 20 * H);
    expect(s.pendingEnding).toBe(true);
    expect(s.completedAt).toBeNull();
  });

  it("answering the Relay ends the story, opens the epilogue and the systems beyond", () => {
    let s = atMeridian();
    s = L.listen(s, T0);
    s = L.advance(s, T0 + 10 * H);
    s = L.launchMission(s, "survey", "meridian-1", s.listenedAt! + H, 5, { risk: "careful" });
    s = L.advance(s, s.listenedAt! + 20 * H);
    const t = s.listenedAt! + 20 * H;
    s = L.chooseEnding(s, "silence", t);
    expect(s.ending).toBe("silence");
    expect(s.completedAt).toBe(t);
    expect(s.chapter).toBe(4);
    expect(s.knowledge[kkey("system", "threshold")]).toBe("detected");
    const v = L.view(s, t);
    expect(v.moment?.kind).toBe("ending");
    expect(v.journey.ending?.title).toBe("The Silence");
    expect(() => L.chooseEnding(s, "answer", t)).toThrow(L.GameError);
    // Epilogue discoveries use the ending's text.
    s.knowledge[kkey("planet", "threshold-3")] = "scanned";
    s = L.launchMission(s, "survey", "threshold-3", t, 3, { risk: "careful" });
    s = L.advance(s, t + 30 * H);
    const lamp = L.view(s, t + 30 * H).codex.find((c) => c.id === "d-lamplight");
    expect(lamp?.found && lamp.body).toMatch(/listening/);
  });

  it("a v2 save that already landed on the Relay is asked the final question", () => {
    let s = atMeridian();
    s.discoveries.push({ id: "d-relay", at: T0 });
    s.completedAt = T0;
    const old = { ...s, version: 2 } as Record<string, unknown>;
    for (const k of ["moments", "rank", "contractsDone", "traded", "tuned", "history", "listenedAt", "pendingEnding", "ending", "finishedAt"]) delete old[k];
    for (const k of ["trade_post", "deep_array", "decoder_lab", "relay_beacon"]) delete (old.levels as Record<string, number>)[k];
    s = L.advance(old as unknown as L.Save, T0 + H);
    expect(s.version).toBe(L.SAVE_VERSION);
    expect(s.pendingEnding).toBe(true);
    expect(s.levels.trade_post).toBe(0);
    expect(s.objectivesDone).toContain("o-relay");
  });

  it("the Trade Post turns Metals into Minerals, better with each level", () => {
    let s = L.newGame("t", "", T0);
    s.stock.metals = 5000;
    expect(() => L.trade(s, 300, T0)).toThrow(/Trade Post/);
    s.levels.trade_post = 1;
    s = L.trade(s, 300, T0);
    expect(Math.round(s.stock.minerals)).toBe(300 + 100);
    s.levels.trade_post = 5;
    s = L.trade(s, 300, T0);
    expect(Math.round(s.stock.minerals)).toBe(300 + 100 + 150);
  });

  it("chapter buildings stay closed until their chapter", () => {
    const s = L.newGame("t", "", T0);
    s.stock = { metals: 99999, minerals: 99999, data: 99999 };
    expect(() => L.upgradeBuilding(s, "decoder_lab", T0)).toThrow(/Chapter III/);
    s.chapter = 2;
    expect(L.upgradeBuilding(s, "decoder_lab", T0).queues).toHaveLength(1);
  });

  it("planet ranks rise with building levels, add production and show a moment", () => {
    const lv = (n: number) => ({ metal_extractor: n, mineral_refinery: 0, solar_array: 0, data_uplink: 0, storage_depot: 0, probe_bay: 0, trade_post: 0, deep_array: 0, decoder_lab: 0, relay_beacon: 0 }) as Levels;
    expect(rankIndex(lv(5))).toBe(0);
    expect(rankIndex(lv(10))).toBe(1);
    expect(hourlyRates({ ...lv(10), solar_array: 12 }).metals).toBeGreaterThan(hourlyRates({ ...lv(9), solar_array: 12 }).metals);
    let s = L.newGame("t", "", T0);
    s.levels.metal_extractor = 7;
    s.stock = { metals: 99999, minerals: 99999, data: 99999 };
    s = L.upgradeBuilding(s, "metal_extractor", T0);
    s = L.advance(s, T0 + 30 * H);
    expect(s.rank).toBe(1);
    expect(L.view(s, T0 + 30 * H).moment?.kind).toBe("rank");
    expect(s.history.length).toBeGreaterThan(1);
  });

  it("tuning a fragment by hand decodes it without Xenolinguistics and pays a contract", () => {
    let s = L.newGame("t", "", T0);
    s.chapter = 2;
    s.discoveries.push({ id: "d-echo", at: T0 });
    expect(L.view(s, T0).compass.find((c) => c.n === 3)?.decoded).toBeNull();
    s = L.tuneFragment(s, 3, T0);
    expect(L.view(s, T0).compass.find((c) => c.n === 3)?.decoded).toMatch(/tower/);
    expect(s.contractsDone).toContain("k-tune");
    expect(() => L.tuneFragment(s, 3, T0)).toThrow(L.GameError);
  });
});
