// Planets with a character (Plan 7, 2.1 to 2.4). The kind of a planet decides what it is made for and how its ground
// joins a fight, some hide a rare find, and now and then a planet changes for a few days. Every kind has something
// good and something bad, and everything comes back to normal: a change costs days, never a planet.

import { itShuts } from "./leviathan";
import { nowOn } from "./secrets";
import { rand } from "../rand";
import type { Mods } from "./combat";
import { SHIP_IDS, SYSTEM_COUNT, UNITS, roleDef, type RoleId, type UnitId } from "./config";
import { activeColonies } from "./colonies";
import { addLog, coolTo, type FSave } from "./engine";
import { factionAt } from "./factions";
import { sightAt } from "./fog";
import { planetAt, sector } from "./sector";
import type { Approach, ApproachId } from "./tactics";

const H = 3_600_000;

// ---------- what a planet is made for (2.1) ----------

export const APT = 1.4;
export const INEPT = 0.7;
export type Terrain = "magma" | "loose" | "bunker" | "static" | "deep";
export interface KindDef { good: RoleId; bad: RoleId; terrain: Terrain; /** the surface scan */ text: string; /** the activity scan */ life: string }
export const KINDS: Record<string, KindDef> = {
  "Iron world": { good: "mine", bad: "listening", terrain: "magma", text: "Rust-red plains over a crust that is half ore. Compasses point at your own feet here.", life: "Old haul roads, still warm. Somebody was digging here last week." },
  Molten: { good: "mine", bad: "archive", terrain: "magma", text: "Rivers of liquid metal, two hours from the surface to the hold. Nobody would live here by choice. Nobody would dig anywhere else.", life: "Nothing lives on it. A few machines do, on the cooler islands." },
  "Dense core": { good: "mine", bad: "yard", terrain: "magma", text: "Small, dark and far too heavy. The rarest metals sank to where a drill can just reach them, and every launch costs twice the fuel.", life: "The crews walk slowly here, and sleep a lot." },
  "Gas giant": { good: "yard", bad: "mine", terrain: "loose", text: "Fuel for a thousand ships, and not a stone to stand on. Everything hangs from balloons.", life: "Lights drift in the upper clouds, in rows. Platforms, by the look of them." },
  Desert: { good: "yard", bad: "archive", terrain: "loose", text: "Flat, dry and empty to the horizon. You could build a fleet here in the open and never trip over anything.", life: "Tracks in the sand, and the wind already working on them." },
  Barren: { good: "fortress", bad: "archive", terrain: "bunker", text: "No air, no water, no cover. Whoever holds the ridge sees everything that comes.", life: "Three outposts on three ridges. They signal each other every hour." },
  "Layered rock": { good: "fortress", bad: "listening", terrain: "bunker", text: "Stone on stone, with old tunnels in between. An army could hide in one hill.", life: "Something moves between the layers. The echo comes back from too many sides to count it." },
  "Storm world": { good: "listening", bad: "yard", terrain: "static", text: "The sky never closes. Every message in the sector bounces off these clouds sooner or later, and most of them were not meant for you.", life: "Voices, thousands of them, and none of them from here." },
  "Glass plains": { good: "listening", bad: "fortress", terrain: "static", text: "A desert that melted once and set like a mirror. It rings when a ship passes overhead, a whole system away.", life: "One figure on the glass, sweeping. It doesn't look up." },
  "Twilight world": { good: "listening", bad: "mine", terrain: "static", text: "Half day, half night, and it never turns. On the line between them the sector is very quiet, and very clear.", life: "Lamps along the edge of the dark, always the same number." },
  "Ice moon": { good: "archive", bad: "mine", terrain: "deep", text: "Nothing rots here and nothing rusts. Somebody knew that: the ice is full of straight corridors.", life: "Warm air rises from a crack in the ice, at regular hours." },
  "Ocean world": { good: "archive", bad: "fortress", terrain: "deep", text: "One sea, without a coast. Whatever sank here in a thousand years is still down there, in the dark, in order.", life: "Large shapes under the water. They come up when it rains." },
};
const PLAIN: KindDef = { good: "mine", bad: "yard", terrain: "bunker", text: "An ordinary world.", life: "Nothing moves." };
export const kindOf = (s: Pick<FSave, "seed">, coord: string): KindDef => KINDS[planetAt(s.seed, coord)?.kind ?? ""] ?? PLAIN;
export const aptitude = (s: Pick<FSave, "seed">, coord: string, role: RoleId) => { const k = kindOf(s, coord); return k.good === role ? APT : k.bad === role ? INEPT : 1; };
const MADE: Record<RoleId, string> = { mine: "Made for mining", yard: "Made for shipyards", fortress: "Made to be defended", listening: "Made for listening", archive: "Made for archives" };
export const madeFor = (s: Pick<FSave, "seed">, coord: string) => MADE[kindOf(s, coord).good];
const pct = (f: number) => `${Math.round(Math.abs(f - 1) * 100)}%`;
export const aptLine = (role: RoleId, f: number) => `${roleDef(role).name}: ${pct(f)} ${f > 1 ? "stronger" : "weaker"} here`;

// ---------- the ground joins the fight ----------

export const TERRAIN: Record<Terrain, { name: string; text: string }> = {
  magma: { name: "Heavy, broken ground", text: "Landers come down slowly and burn easily: they take 40% more fire." },
  loose: { name: "Nothing to stand on", text: "Their turrets have no firm footing: your ships hit them 25% harder." },
  bunker: { name: "Tunnels and open plains", text: "They sit deep and see you coming: ships in a Storm break 15% sooner." },
  static: { name: "Interference", text: "Aiming is guesswork: Precision hits 10% less hard. A Siege goes almost unnoticed." },
  deep: { name: "Cold and depth", text: "They can't hold out long without supplies: a Siege takes 40% less time." },
};
export const terrainOf = (s: Pick<FSave, "seed">, coord: string) => kindOf(s, coord).terrain;
/** Your guns and armour above this ground. */
export function yourGround(m: Mods, t: Terrain, id: ApproachId | undefined): Mods {
  if (t === "bunker" && id === "storm") return { ...m, hull: m.hull * 0.85 };
  if (t === "static" && id === "precision") return { ...m, attack: m.attack * 0.9 };
  if (t !== "loose") return m;
  const vs = { ...m.vs };
  for (const k of SHIP_IDS) if (UNITS[k].attack > 0) vs[k] = { ...vs[k], turret: 1.25 * (vs[k]?.turret ?? UNITS[k].vs?.turret ?? 1) };
  return { ...m, vs };
}
/** The same for those who live there. */
export function theirGround(m: Mods, t: Terrain): Mods {
  if (t !== "magma") return m;
  const vs = { ...m.vs };
  for (const k of ["drone", "turret"] as UnitId[]) vs[k] = { ...vs[k], lander: 1.4 * (vs[k]?.lander ?? UNITS[k].vs?.lander ?? 1) };
  return { ...m, vs };
}
/** What the ground does to the plan itself. */
export function onGround<T extends Pick<Approach, "wait" | "help">>(a: T, t: Terrain, id: ApproachId | undefined): T {
  if (id !== "siege") return a;
  if (t === "deep") return { ...a, wait: Math.max(1, Math.round(a.wait * 0.6)) };
  return t === "static" ? { ...a, help: 1 + (a.help - 1) * 0.25 } : a;
}

// ---------- rare finds (2.3) ----------

export type FeatureId = "relay" | "oldyard" | "crystals" | "vein" | "caverns" | "people" | "well" | "hush";
export const FEATURES: Record<FeatureId, { name: string; text: string; gives: string }> = {
  relay: { name: "A sunken relay", text: "It still receives Remnant orders. It just stopped passing them on.", gives: "Tells you where one Remnant plan gathers, every time they make new ones" },
  oldyard: { name: "An ancient shipyard", text: "The docks are the right size for your ships. Nobody can explain that.", gives: "All your ships cost 10% less" },
  crystals: { name: "Singing crystals", text: "They hum in patterns. The lab has stopped calling it noise.", gives: "+8 Data an hour" },
  vein: { name: "A vein of pure metal", text: "As thick as a street, and it comes up on the other side of the planet.", gives: "+40 Metals an hour" },
  caverns: { name: "Dry caverns", text: "Large enough for a city, and somebody has already put in the shelves.", gives: "25% more storage" },
  people: { name: "A hidden people", text: "They have lived under the hills for ninety years, and they know every tunnel.", gives: "Defend this planet with 4 extra turrets" },
  well: { name: "A gravity well", text: "Ships that pass it come out faster than they went in.", gives: "All your fleets fly 8% faster" },
  hush: { name: "A zone of silence", text: "No signal gets out of here, and near it the Remnant loses count.", gives: "Heat cools 25% faster" },
};
const FEATURE_IDS = Object.keys(FEATURES) as FeatureId[];
export const FEATURE_CHANCE = 1 / 6;
const own = (coord: string) => { const [, sys, slot] = coord.split(":").map(Number); return sys * 7717 + slot * 1319; };
/** What lies on this planet, whether you know it or not. */
export function featureAt(s: Pick<FSave, "seed">, coord: string): FeatureId | null {
  const p = planetAt(s.seed, coord), k = s.seed + own(coord);
  if (!p || p.owner === "home" || p.system === SYSTEM_COUNT || rand(k) >= FEATURE_CHANCE) return null;
  return FEATURE_IDS[Math.floor(rand(k + 53) * FEATURE_IDS.length)];
}
/** An activity scan finds it, and so does standing on it. */
export const featureKnown = (s: FSave, coord: string): FeatureId | null => (s.colonies[coord] || s.planets[coord]?.landed || s.intel[coord]?.activity ? featureAt(s, coord) : null);
/** You have seen the planet, and there is something on it you can't name yet. */
export const featureHinted = (s: FSave, coord: string) => !!s.intel[coord]?.surface && !featureKnown(s, coord) && !!featureAt(s, coord);

// ---------- planets change (2.4) ----------

export type ShiftId = "eruption" | "dust" | "quake" | "clear" | "freeze";
export interface Shift { coord: string; id: ShiftId; from: number; until: number; on?: boolean }
interface ShiftDef { name: string; soon: string; now: string; hours: number; /** what a colony makes of it */ output: number; best?: [RoleId, number]; /** the garrison meanwhile */ drones: number; turrets: number }
export const SHIFTS: Record<ShiftId, ShiftDef> = {
  eruption: { name: "Eruption", soon: "The crust is thin. When it breaks, a mine brings up 70% more, but nobody can land.", now: "The crust is open. A mine brings up 70% more, and nobody can land.", hours: 48, output: 0.6, best: ["mine", 1.7], drones: 1, turrets: 1 },
  dust: { name: "Dust season", soon: "Dust is rising. It will blind half the Remnant's guns and slow a colony down.", now: "Dust everywhere. Half the Remnant's guns are blind, and a colony makes 30% less.", hours: 72, output: 0.7, drones: 1, turrets: 0.5 },
  quake: { name: "Quakes", soon: "The ground is restless. Remnant hangars will collapse, and work on a colony will slow down.", now: "The ground shakes. 30% of the drones are stuck in their hangars, and a colony makes 30% less.", hours: 60, output: 0.7, drones: 0.7, turrets: 1 },
  clear: { name: "Clear sky", soon: "The sky is about to open. Nothing will carry a call for help, and there will be nothing to listen to.", now: "The sky is clear. Nobody here can call for help. A listening post hears half, anything else works 25% better.", hours: 60, output: 1.25, best: ["listening", 0.5], drones: 1, turrets: 1 },
  freeze: { name: "Deep winter", soon: "The cold is coming down. Drones will freeze to the ground, and only the archives like it.", now: "Deep winter. 30% of the drones are frozen in. An archive makes half as much again, anything else 40% less.", hours: 72, output: 0.6, best: ["archive", 1.5], drones: 0.7, turrets: 1 },
};
const BY_KIND: Record<Terrain, ShiftId> = { magma: "eruption", loose: "dust", bunker: "quake", static: "clear", deep: "freeze" };
export const SHIFT_WARNING_H = 54;
const SHIFT_EVERY_H: [number, number] = [48, 72];
export const FIRST_SHIFT_H = 60;

export const shiftAt = (s: FSave, coord: string) => s.world?.shifts?.find((x) => x.coord === coord);
/** What a planet makes of itself now, for this role. */
export function shiftOutput(s: FSave, coord: string, role: RoleId) {
  const x = shiftAt(s, coord);
  if (!x?.on) return 1;
  const d = SHIFTS[x.id];
  return d.best?.[0] === role ? d.best[1] : d.output;
}
export const shiftForce = (s: FSave, coord: string) => { const x = shiftAt(s, coord); return x?.on ? SHIFTS[x.id] : { drones: 1, turrets: 1 }; };
/** Nobody can land there at that moment. */
export const closedUntil = (s: FSave, coord: string, at: number) => { const it = itShuts(s, coord, at); if (it) return it; const x = shiftAt(s, coord); return x?.id === "eruption" && at >= x.from && at < x.until ? x.until : null; };
export const noCalls = (s: FSave, coord: string) => { if (nowOn(s, "silence")) return true; const x = shiftAt(s, coord); return !!x?.on && x.id === "clear"; };

export const nextShiftAt = (s: FSave) => Math.max(s.stockAt, s.world!.nextShiftAt ?? s.createdAt + FIRST_SHIFT_H * H);
/** Something begins to move on one planet: often one of yours, else one you can see. */
export function stir(s: FSave, at: number) {
  const w = s.world!, n = (w.shiftCount = (w.shiftCount ?? 0) + 1), r = (k: number) => rand(s.seed + n * 1871 + k * 67);
  w.nextShiftAt = at + Math.round(SHIFT_EVERY_H[0] + r(1) * (SHIFT_EVERY_H[1] - SHIFT_EVERY_H[0])) * H;
  const open = sector(s.seed).filter((p) => p.system > 1 && p.system < SYSTEM_COUNT && !shiftAt(s, p.coord) && !factionAt(s, p.coord) && !s.colonies[p.coord] && sightAt(s, p.coord) === "open").map((p) => p.coord);
  const yours = activeColonies(s).map((c) => c.coord).filter((c) => !shiftAt(s, c)), pool = yours.length && (r(2) < 0.45 || !open.length) ? yours : open;
  const coord = pool[Math.floor(r(3) * pool.length)];
  if (!coord) return;
  const id = BY_KIND[terrainOf(s, coord)], from = at + SHIFT_WARNING_H * H;
  (w.shifts ??= []).push({ coord, id, from, until: from + SHIFTS[id].hours * H });
  addLog(s, "event", `${planetAt(s.seed, coord)!.name} is changing: ${SHIFTS[id].name.toLowerCase()} in ${SHIFT_WARNING_H} h. ${SHIFTS[id].soon}`, at);
}
/** What you knew about their defences moves along: you can see the change, so you can do the sum. */
export function recount(s: FSave, coord: string, d: number, t: number) {
  const i = s.intel[coord], pair = ([a, b]: [number, number], f: number): [number, number] => [Math.round(a * f), Math.round(b * f)];
  if (i?.defence) i.defence = { ...i.defence, drones: Math.round(i.defence.drones * d), turrets: Math.round(i.defence.turrets * t) };
  if (i?.surface) i.surface = { ...i.surface, drones: pair(i.surface.drones, d), turrets: pair(i.surface.turrets, t) };
}
export function turnShift(s: FSave, x: Shift, at: number) {
  const d = SHIFTS[x.id], name = planetAt(s.seed, x.coord)!.name;
  coolTo(s, at);
  if (!x.on) {
    x.on = true;
    recount(s, x.coord, d.drones, d.turrets);
    addLog(s, "event", `${d.name} on ${name}. ${d.now}`, at);
  } else {
    s.world!.shifts = s.world!.shifts!.filter((y) => y !== x);
    recount(s, x.coord, 1 / d.drones, 1 / d.turrets);
    addLog(s, "event", `${name} is calm again. The ${d.name.toLowerCase()} is over.`, at);
  }
}
