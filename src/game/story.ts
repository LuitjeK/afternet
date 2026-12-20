// Story structure for singleplayer: chapters with objectives (1.1, 3.2), discovery choices (2.1),
// and random events with a choice (4.2). Pure data; the engine in local.ts applies it.

import type { Cost } from "./config";

/** Facts about a save that objectives are checked against (computed by the engine). */
export interface Facts {
  levels: Record<string, number>;
  tech: Record<string, number>;
  scans: number;
  discoveries: number;
  choices: number;
  signals: number;
  probes: number;
  fragments: number;
  spec: boolean;
  meridianScanned: boolean;
  relayFound: boolean;
}

export interface ObjectiveDef { id: string; text: string; hint: string; reward: Cost; done: (f: Facts) => boolean }
export interface ChapterDef { id: string; title: string; intro: string; objectives: ObjectiveDef[] }

export const CHAPTERS: ChapterDef[] = [
  {
    id: "c1", title: "Chapter I · Landfall",
    intro: "You have a planet, one probe and a sky full of names nobody has said out loud. Start small.",
    objectives: [
      { id: "o-mine", text: "Upgrade the Metal Extractor", hint: "Planet → Metal Extractor → Upgrade", reward: { minerals: 100 }, done: (f) => (f.levels.metal_extractor ?? 0) >= 1 },
      { id: "o-scan1", text: "Scan a neighbouring system", hint: "Map → tap a dim system → Scan", reward: { data: 50 }, done: (f) => f.scans >= 1 },
      { id: "o-disc1", text: "Make your first discovery", hint: "Survey a planet in a scanned system", reward: { metals: 200 }, done: (f) => f.discoveries >= 1 },
      { id: "o-choose1", text: "Decide what to do with a discovery", hint: "Study, harvest or leave it untouched", reward: { data: 60 }, done: (f) => f.choices >= 1 },
    ],
  },
  {
    id: "c2", title: "Chapter II · The Listening",
    intro: "The universe is not silent. Somewhere out there, something is broadcasting, and it has been for a long time.",
    objectives: [
      { id: "o-sa1", text: "Research Signal Analysis", hint: "Research → Signal Analysis", reward: { data: 100 }, done: (f) => (f.tech.signal_analysis ?? 0) >= 1 },
      { id: "o-signal1", text: "Investigate a signal", hint: "Scan systems until a gold signal appears, then investigate it", reward: { data: 150 }, done: (f) => f.signals >= 1 },
      { id: "o-probes2", text: "Have two probes", hint: "Upgrade the Probe Bay, then build a probe in Exploration", reward: { metals: 250, minerals: 150 }, done: (f) => f.probes >= 2 },
      { id: "o-disc5", text: "Make 5 discoveries", hint: "Survey planets and investigate signals", reward: { metals: 300, minerals: 250 }, done: (f) => f.discoveries >= 5 },
    ],
  },
  {
    id: "c3", title: "Chapter III · Fragments",
    intro: "Some of the signals are pieces of one message. Someone wanted to be found, and left a trail across the stars.",
    objectives: [
      { id: "o-spec", text: "Choose what your planet becomes", hint: "Planet → Specialisation (after 14 building levels)", reward: { metals: 300, minerals: 300 }, done: (f) => f.spec },
      { id: "o-frag3", text: "Recover 3 Relay fragments", hint: "Fragments come from signals. Some need Signal Analysis 2 or 3", reward: { data: 200 }, done: (f) => f.fragments >= 3 },
      { id: "o-xeno", text: "Research Xenolinguistics", hint: "Research → Xenolinguistics decodes the fragments", reward: { data: 150 }, done: (f) => (f.tech.xenolinguistics ?? 0) >= 1 },
      { id: "o-frag5", text: "Recover 5 Relay fragments", hint: "Five fragments open the way to something new", reward: { metals: 400, minerals: 400, data: 200 }, done: (f) => f.fragments >= 5 },
    ],
  },
  {
    id: "c4", title: "Chapter IV · Null Meridian",
    intro: "A new lane has opened beyond Corva and the Sorrow. Every fragment pointed here.",
    objectives: [
      { id: "o-meridian", text: "Scan Null Meridian", hint: "Map → Null Meridian → Scan", reward: { data: 200 }, done: (f) => f.meridianScanned },
      { id: "o-relay", text: "Survey The Relay", hint: "Survey the only body in Null Meridian", reward: {}, done: (f) => f.relayFound },
    ],
  },
];

export const ALL_OBJECTIVES = CHAPTERS.flatMap((c) => c.objectives);

// ---------- discovery choices (2.1) ----------

export type Choice = "study" | "harvest" | "preserve";
export const CHOICE_LABELS: Record<"planet" | "signal", Record<Choice, { label: string; help: string }>> = {
  planet: {
    study: { label: "Study it", help: "Mostly Data. You learn what it is." },
    harvest: { label: "Harvest it", help: "Lots of Metals and Minerals. The site is damaged for good." },
    preserve: { label: "Leave it untouched", help: "Nothing now. In a day and a half, the site may answer." },
  },
  signal: {
    study: { label: "Decode it", help: "Mostly Data. You learn what it says." },
    harvest: { label: "Trace the source", help: "Strip the transmitter for parts: Metals and Minerals." },
    preserve: { label: "Listen quietly", help: "Nothing now. In a day and a half, it may say more." },
  },
};

export const PRESERVE_HOURS = 36;

/** What an untouched site says when it answers (picked by discovery id). */
export const PRESERVE_ECHOES = [
  "You left it alone, and it noticed. A small gift was waiting at the edge of the site.",
  "Something at the site has rearranged itself to face your home world.",
  "The site has grown, very slightly, in the direction your probe left.",
  "A short burst of data came from the site, addressed to no one. It used your probe's call sign.",
  "The site is warmer than it was. Your instruments call it a greeting. They are probably wrong.",
];

/** Titles for the journey report (3.4), by which choice the player made most. */
export const JOURNEY_TITLES: Record<Choice | "balanced", { title: string; line: string }> = {
  study: { title: "The Scholar", line: "You wanted to understand, and you wrote everything down." },
  harvest: { title: "The Prospector", line: "You built a future out of what the past left behind." },
  preserve: { title: "The Listener", line: "You left the universe as you found it, and it answered you." },
  balanced: { title: "The Wanderer", line: "You took each wonder as it came, and never the same way twice." },
};

// ---------- events with a choice (4.2) ----------

export type Effect =
  | { kind: "stock"; delta: Cost }
  | { kind: "lose"; share: Partial<Record<"metals" | "minerals" | "data", number>> }
  | { kind: "probe" }
  | { kind: "research"; hours: number }
  | { kind: "missions"; share: number }
  | { kind: "gamble"; win: Cost; lose: Cost };

export interface EventOption { label: string; help: string; cost?: Cost; effects: Effect[] }
export interface ChoiceEventDef { id: string; title: string; body: string; options: [EventOption, EventOption] }

/** Second option is what happens if you don't answer in time. */
export const CHOICE_EVENTS: ChoiceEventDef[] = [
  {
    id: "derelict", title: "A derelict drifts by", body: "An old freighter, no lights, no crew, tumbling slowly past your planet. It will be out of reach in a day.",
    options: [
      { label: "Salvage the hull", help: "+400 Metals, +100 Minerals", effects: [{ kind: "stock", delta: { metals: 400, minerals: 100 } }] },
      { label: "Copy its logs", help: "+120 Data", effects: [{ kind: "stock", delta: { data: 120 } }] },
    ],
  },
  {
    id: "flare", title: "Solar flare warning", body: "Your star is about to flare. Unshielded storage will lose part of its minerals to the surge.",
    options: [
      { label: "Reinforce the grid", help: "Costs 200 Metals. Nothing is lost.", cost: { metals: 200 }, effects: [] },
      { label: "Ride it out", help: "Lose 25% of your Minerals", effects: [{ kind: "lose", share: { minerals: 0.25 } }] },
    ],
  },
  {
    id: "stray", title: "A stray probe pings home", body: "A probe of unknown make is asking for permission to dock. Its handshake is in your own protocol, but older.",
    options: [
      { label: "Let it dock", help: "+1 probe if you have a free slot, otherwise +250 Metals for parts", effects: [{ kind: "probe" }] },
      { label: "Log it and move on", help: "+60 Data", effects: [{ kind: "stock", delta: { data: 60 } }] },
    ],
  },
  {
    id: "hunch", title: "A hunch in the lab", body: "One of your researchers thinks there is a shortcut in the current project. It will cost data to try.",
    options: [
      { label: "Try the shortcut", help: "Costs 100 Data. Current research finishes 2 hours sooner.", cost: { data: 100 }, effects: [{ kind: "research", hours: 2 }] },
      { label: "Stay on plan", help: "+40 Data", effects: [{ kind: "stock", delta: { data: 40 } }] },
    ],
  },
  {
    id: "meteors", title: "Micrometeor shower", body: "A thin stream of debris crosses your probes' routes. You can burn harder to get through it quickly.",
    options: [
      { label: "Burn harder", help: "Costs 150 Minerals. Probes in flight arrive 25% sooner.", cost: { minerals: 150 }, effects: [{ kind: "missions", share: 0.25 }] },
      { label: "Hold course", help: "Nothing changes", effects: [] },
    ],
  },
  {
    id: "visitor", title: "Something parks in orbit", body: "A small, smooth object has settled into orbit around your planet. It hums at the same pitch as your Data Uplink.",
    options: [
      { label: "Hum back", help: "A gamble: +300 Data, or lose 100 Data", effects: [{ kind: "gamble", win: { data: 300 }, lose: { data: -100 } }] },
      { label: "Stay quiet", help: "It leaves. +20 Data from the recording.", effects: [{ kind: "stock", delta: { data: 20 } }] },
    ],
  },
  {
    id: "vein", title: "A rich mineral vein", body: "Your extractor crews hit a vein of crystal far below the usual depth.",
    options: [
      { label: "Drill deep", help: "Costs 150 Metals. +600 Minerals.", cost: { metals: 150 }, effects: [{ kind: "stock", delta: { minerals: 600 } }] },
      { label: "Skim the top", help: "+200 Minerals", effects: [{ kind: "stock", delta: { minerals: 200 } }] },
    ],
  },
  {
    id: "convoy", title: "A trade convoy passes", body: "Three automated haulers are passing through, offering to trade. They don't wait long.",
    options: [
      { label: "Trade Metals for Data", help: "300 Metals → 150 Data", cost: { metals: 300 }, effects: [{ kind: "stock", delta: { data: 150 } }] },
      { label: "Let them pass", help: "Nothing changes", effects: [] },
    ],
  },
];

export const EVENT_FIRST_HOURS = 6;
export const EVENT_MIN_HOURS = 14;
export const EVENT_SPREAD_HOURS = 12;
export const EVENT_EXPIRE_HOURS = 24;
