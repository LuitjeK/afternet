// The main mission (Plan 6, 2.1): one line through the season, told in eleven chapters. Each has a reason, a place
// and steps you can see. The objectives in engine.ts are side goals next to it.
// Everything is read from what you really did. `Story` only remembers which chapters are closed.

import type { Cost } from "../config";
import { activeColonies, suppliedSystems, systemOf } from "./colonies";
import { knownOwner, power, type FSave } from "./engine";
import { factionAt } from "./factions";
import { sightOf } from "./fog";
import { sector } from "./sector";

const MIN = 60_000;
export type ScoutEnd = "shot" | "followed" | "hid" | "none";
export interface Story {
  /** Closed chapters, in order, and when. */
  done: { id: string; at: number }[];
  /** When the damaged scout drifts in; gone once it did. */
  scoutAt?: number;
  scout?: ScoutEnd;
  /** When a search party leaves, after you shot the scout down. */
  huntAt?: number;
}
export const SCOUT_MIN = 1;
export const HUNT_H = 5;

export type Go = { target: string } | { view: "base" | "fleet" | "factions" | "projects" | "research" | "sector" | "command" } | { event: true };
export interface Step { text: string; done: (s: FSave) => boolean }
export interface Mission {
  id: string;
  chapter: string;
  title: string;
  /** Why this, why now. */
  why: string;
  steps: Step[];
  reward: Cost;
  /** What you learn when it is done. */
  after: string;
  /** Where it happens. */
  place?: (s: FSave) => string | undefined;
  go: (s: FSave) => Go;
  button: string;
}

const landed = (s: FSave, k: "archives") => s.stats.landings?.[k] ?? 0;
const free = (s: FSave, c: string) => !s.colonies[c] && !factionAt(s, c);
const firstWild = (s: FSave) => sector(s.seed).find((p) => p.system === 1 && p.owner === "wild" && free(s, p.coord))?.coord;
/** A planet you can scan in a system you haven't opened. */
const unknownNext = (s: FSave) => { const see = sightOf(s); return sector(s.seed).find((p) => see[p.system - 1] === "near" && free(s, p.coord))?.coord; };
/** The weakest Remnant world you know, or else one you could look at. */
function weakest(s: FSave) {
  const see = sightOf(s);
  const known = sector(s.seed).filter((p) => p.system > 1 && see[p.system - 1] === "open" && free(s, p.coord) && knownOwner(s, p.coord) === "remnant");
  return [...known].sort((a, b) => power({ drone: a.drones, turret: a.turrets }) - power({ drone: b.drones, turret: b.turrets }))[0]?.coord
    ?? sector(s.seed).find((p) => p.system > 1 && see[p.system - 1] !== "dark" && free(s, p.coord) && !s.intel[p.coord])?.coord;
}
const to = (coord: string | undefined, view: "sector" | "base" = "sector"): Go => (coord ? { target: coord } : { view });
const bastion = (s: FSave) => { const n = sector(s.seed).find((p) => p.system === 9)!; return sightOf(s)[8] === "dark" ? undefined : n.coord; };

export const MISSIONS: Mission[] = [
  { id: "scout", chapter: "Arrival", title: "A light where none should be",
    why: "Something is drifting past your base with one engine burning. It isn't one of yours, and it has seen your lights.",
    steps: [{ text: "Decide what happens to the damaged scout", done: (s) => !!s.story?.scout }],
    reward: { metals: 150 }, place: () => "7:1:1", go: () => ({ event: true }), button: "Look at it",
    after: "Its log holds one line, over and over: \"Catalogue, seal, keep.\" Whoever sent it has been doing this for ninety years. They call themselves the Remnant." },
  { id: "home", chapter: "Arrival", title: "Lights on a second world",
    why: "One base is easy to put on a shelf. A people that lives on two worlds is not. There is quiet ground in your own system.",
    steps: [
      { text: "Send a lander to an unclaimed world next door", done: (s) => (s.stats.claimed ?? 0) >= 1 || s.fleets.some((f) => systemOf(f.coord) === 1 && f.ships.lander > 0 && f.phase !== "back") },
      { text: "Hold it until the outpost stands", done: (s) => (s.stats.claimed ?? 0) >= 1 },
    ],
    reward: { metals: 300, minerals: 200 }, place: firstWild, go: (s) => to(firstWild(s)), button: "Show me the place",
    after: "Under the landing site your crew found foundations. Someone lived here before. Every door had been closed from the outside, neatly, and numbered." },
  { id: "beyond", chapter: "Arrival", title: "Past the edge of the map",
    why: "Two signals reach you from beyond your system, and nothing else does. You can't defend against what you can't see.",
    steps: [
      { text: "Scan a planet in a neighbouring system", done: (s) => sightOf(s).filter((x) => x === "open").length >= 2 },
      { text: "Open the other neighbour too", done: (s) => sightOf(s).slice(1, 3).every((x) => x === "open") },
    ],
    reward: { data: 120, minerals: 200 }, place: unknownNext, go: (s) => to(unknownNext(s)), button: "Pick a signal",
    after: "The scans show garrisons without cities. Drones that guard warehouses. Nobody seems to live on the worlds the Remnant holds. They only watch them." },
  { id: "shelves", chapter: "Arrival", title: "What are they guarding?",
    why: "Rows of sealed halls, and guns around them. You will only find out what is inside by standing in one.",
    steps: [
      { text: "Run a defence scan, so you know what waits", done: (s) => s.stats.defenceScans >= 1 },
      { text: "Win a landing on a Remnant world", done: (s) => s.stats.wins >= 1 },
    ],
    reward: { metals: 500, minerals: 300 }, place: weakest, go: (s) => to(weakest(s)), button: "Show the weakest one",
    after: "Seeds. Songs. Children's shoes, in pairs, with labels. The halls hold everything the people here ever owned. The people themselves sleep in the last hall, and the labels say: \"Safe.\"" },
  { id: "voices", chapter: "Build-up", title: "The ones who said no",
    why: "Three peoples have lived beside the Remnant without being catalogued. They know things you need, and none of them trusts a stranger.",
    steps: [
      { text: "Choose what kind of commander you are", done: (s) => !!s.path },
      { text: "Win the trust of one people (30)", done: (s) => !!s.factions && Object.values(s.factions.of).some((f) => f.trust >= 30) },
    ],
    reward: { data: 200, metals: 400 }, go: (s) => ({ view: s.path ? "factions" : "command" }), button: "Meet them",
    after: "They all tell the same story. The first explorers had a home once, far from here. It burned in a week, with everything on it. The ones who were away are the Remnant." },
  { id: "ledger", chapter: "Build-up", title: "The catalogue",
    why: "If they write everything down, then somewhere they wrote down why. Their archives can be copied by a fleet that lands and takes nothing else.",
    steps: [{ text: "Copy the archives of a Remnant world", done: (s) => landed(s, "archives") >= 1 }],
    reward: { data: 300 }, place: weakest, go: (s) => to(weakest(s)), button: "Pick a world",
    after: "Page one is a list of what burned. It has eleven million entries. Page two is a promise: \"Nothing will be lost again.\" Your home world is on page nine thousand, marked \"pending\"." },
  { id: "realm", chapter: "Build-up", title: "Too alive to file",
    why: "They seal worlds that are weak and alone. A realm with lit roads between its worlds has never fit on their shelves.",
    steps: [
      { text: "Hold 4 worlds next to your base", done: (s) => activeColonies(s).length >= 4 },
      { text: "Keep 3 of them connected to home", done: (s) => { const on = suppliedSystems(s); return activeColonies(s).filter((c) => on.has(systemOf(c.coord))).length >= 3; } },
    ],
    reward: { metals: 1200, minerals: 800 }, go: () => ({ view: "sector" }), button: "Look at the map",
    after: "A message, unsigned, on a Remnant channel: \"You do not close your doors at night. How do you know what you still have in the morning?\"" },
  { id: "hold", chapter: "War", title: "They come for the first page",
    why: "Your entry says \"pending\". They have begun to close it. Show them what it costs.",
    steps: [{ text: "Destroy a whole raid, or stop a Remnant plan, 3 times", done: (s) => s.stats.raidsRepelled + (s.stats.foiled ?? 0) >= 3 }],
    reward: { metals: 2500, minerals: 1500 }, go: () => ({ view: "command" }), button: "See the threats",
    after: "Among the wrecks was a drone that had never fired. It was carrying a crate of empty labels, with your people's names already on them." },
  { id: "dark", chapter: "War", title: "Where the shelves end",
    why: "Every raid flies home to the same dark corner. Nobody who went there has drawn a map of it.",
    steps: [
      { text: "Find The Bastion behind the fog", done: (s) => sightOf(s)[8] !== "dark" },
      { text: "Scan one of its worlds", done: (s) => sightOf(s)[8] === "open" },
    ],
    reward: { data: 1200 }, place: bastion, go: (s) => to(bastion(s) ?? unknownNext(s)), button: "Follow them",
    after: "It is not a fortress. It is an archive with a fortress around it. And in the middle, very faint, one voice that reads names aloud, day and night. The Curator has not stopped in ninety years." },
  { id: "answer", chapter: "War", title: "Something worth more than safety",
    why: "They will put everything they have between you and that door. Before the last act you need one great work, and full stores.",
    steps: [
      { text: "Finish a grand project", done: (s) => !!s.war?.projects.some((p) => p.done >= 3) },
      { text: "Fill 3 stages of the war stockpile", done: (s) => (s.war?.chest ?? 0) >= 3 },
    ],
    reward: { metals: 6000, minerals: 4000 }, go: () => ({ view: "projects" }), button: "Go to Projects",
    after: "The Curator added a line to your page. Under \"purpose\" it used to say \"unknown\". Now it says: \"They build things that can be lost. On purpose.\"" },
  { id: "door", chapter: "Reckoning", title: "The last question",
    why: "The Bastion is awake. You can break its rings, or, if you have been gentle, ask it to open. You can also simply still be here on day 28.",
    steps: [{ text: "Break a ring, open a channel, or hold out", done: (s) => (s.war?.siege.ring ?? 0) >= 1 || !!s.war?.talks || !!s.ending }],
    reward: { metals: 5000, minerals: 5000, data: 2000 }, place: bastion, go: () => ({ view: "command" }), button: "Go to the siege",
    after: "Somewhere behind the first door, for the first time in ninety years, the reading stopped. Somebody was listening instead." },
];
export const missionDef = (id: string) => MISSIONS.find((m) => m.id === id)!;

export const newStory = (at: number): Story => ({ done: [], scoutAt: at + SCOUT_MIN * MIN });
const closed = (s: FSave, id: string) => !!s.story?.done.some((d) => d.id === id);
/** A season that began before there was a story joins where it stands: what is done is done, without a reward. */
export function joinStory(s: FSave, at: number) {
  s.story = { done: [], scout: "none" };
  for (const m of MISSIONS) if (m.steps.every((x) => x.done(s))) s.story.done.push({ id: m.id, at }); else break;
}

/** The chapter you are in, or null when the story is told. The last act waits for nobody. */
export function missionNow(s: FSave): Mission | null {
  if (s.season.act >= 4 && !closed(s, "door")) return missionDef("door");
  return MISSIONS.find((m) => !closed(s, m.id)) ?? null;
}

/** Close the chapters that are done. Returns them, so the engine can pay and tell. */
export function closeMissions(s: FSave, at: number): Mission[] {
  const out: Mission[] = [];
  for (let m = missionNow(s); m && m.steps.every((x) => x.done(s)); m = missionNow(s)) {
    s.story!.done.push({ id: m.id, at });
    out.push(m);
  }
  return out;
}
