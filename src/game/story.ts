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
  // v3
  listened: boolean;
  ending: boolean;
  beyondScans: number;
  beyondDiscoveries: number;
  lastHeard: boolean;
  renamed: boolean;
  settledScanned: number;
  coldSurveyed: number;
  traded: number;
  preserved: number;
  hazardsSurvived: number;
  tunedByHand: number;
  frontierScanned: number;
  frontierTotal: number;
}

/** Where the "next step" button goes (C2). */
export interface StepDef { view: "command" | "planet" | "research" | "galaxy" | "explore" | "codex"; focus?: string; build?: string; research?: string; listen?: boolean }
export interface ObjectiveDef { id: string; text: string; hint: string; why: string; unlocks?: string; reward: Cost; done: (f: Facts) => boolean; step: StepDef }
export interface ChapterDef { id: string; title: string; short: string; intro: string; scene: string; news: string[]; objectives: ObjectiveDef[] }

export const CHAPTERS: ChapterDef[] = [
  {
    id: "c1", title: "Chapter I · Landfall", short: "Landfall", scene: "landfall",
    intro: "You have a planet, one probe and a sky full of names nobody has said out loud. Start small.",
    news: ["Your home world and one probe", "Three neighbouring systems on your charts"],
    objectives: [
      { id: "o-mine", text: "Upgrade the Metal Extractor", hint: "Planet → Metal Extractor → Upgrade", why: "Everything out there costs metal. Start digging.", reward: { minerals: 100 }, done: (f) => (f.levels.metal_extractor ?? 0) >= 1, step: { view: "planet", build: "metal_extractor" } },
      { id: "o-scan1", text: "Scan a neighbouring system", hint: "Map → tap a dim system → Scan", why: "You can't visit what you haven't charted.", unlocks: "New planets to survey", reward: { data: 50 }, done: (f) => f.scans >= 1, step: { view: "galaxy" } },
      { id: "o-disc1", text: "Make your first discovery", hint: "Survey a planet in a scanned system", why: "Cinder, next door, has been waiting a long time.", reward: { metals: 200 }, done: (f) => f.discoveries >= 1, step: { view: "galaxy", focus: "halcyon" } },
      { id: "o-choose1", text: "Decide what to do with a discovery", hint: "Study, harvest or leave it untouched", why: "What you do with a find says who you are. The universe keeps count.", reward: { data: 60 }, done: (f) => f.choices >= 1, step: { view: "command" } },
    ],
  },
  {
    id: "c2", title: "Chapter II · The Listening", short: "The Listening", scene: "listening",
    intro: "The universe is not silent. Somewhere out there, something is broadcasting, and it has been for a long time.",
    news: ["Trade Post: swap spare Metals for Minerals", "Deep Array: hear signals better", "Side contracts"],
    objectives: [
      { id: "o-sa1", text: "Research Signal Analysis", hint: "Research → Signal Analysis", why: "Without it, signals are just noise.", unlocks: "Signals of strength 1", reward: { data: 100 }, done: (f) => (f.tech.signal_analysis ?? 0) >= 1, step: { view: "research", research: "signal_analysis" } },
      { id: "o-signal1", text: "Investigate a signal", hint: "Scan systems until a gold signal appears, then investigate it", why: "Someone made these. Find out who.", reward: { data: 150 }, done: (f) => f.signals >= 1, step: { view: "galaxy" } },
      { id: "o-probes2", text: "Have two probes", hint: "Upgrade the Probe Bay, then build a probe in Exploration", why: "One probe can only be in one place.", reward: { metals: 250, minerals: 150 }, done: (f) => f.probes >= 2, step: { view: "explore" } },
      { id: "o-disc5", text: "Make 5 discoveries", hint: "Survey planets and investigate signals", why: "The more you find, the clearer the pattern.", unlocks: "Planet specialisation", reward: { metals: 300, minerals: 250 }, done: (f) => f.discoveries >= 5, step: { view: "galaxy" } },
    ],
  },
  {
    id: "c3", title: "Chapter III · Fragments", short: "Fragments", scene: "fragments",
    intro: "Some of the signals are pieces of one message. Someone wanted to be found, and left a trail across the stars.",
    news: ["Fragment compass: see which pieces are missing", "Decoder Lab: faster research", "Tune fragments by hand"],
    objectives: [
      { id: "o-spec", text: "Choose what your planet becomes", hint: "Planet → Specialisation (after 14 building levels)", why: "You can't be everything. Pick what you're for.", reward: { metals: 300, minerals: 300 }, done: (f) => f.spec, step: { view: "planet" } },
      { id: "o-frag3", text: "Recover 3 Relay fragments", hint: "Follow the fragment compass. Some need Signal Analysis 2 or 3", why: "Three pieces make a sentence.", reward: { data: 200 }, done: (f) => f.fragments >= 3, step: { view: "command" } },
      { id: "o-xeno", text: "Research Xenolinguistics", hint: "Research → Xenolinguistics decodes the fragments", why: "You have the words. Now learn the language.", unlocks: "Decoded fragments", reward: { data: 150 }, done: (f) => (f.tech.xenolinguistics ?? 0) >= 1, step: { view: "research", research: "xenolinguistics" } },
      { id: "o-frag5", text: "Recover 5 Relay fragments", hint: "Five fragments open the way to something new", why: "Every fragment points the same way.", unlocks: "Null Meridian", reward: { metals: 400, minerals: 400, data: 200 }, done: (f) => f.fragments >= 5, step: { view: "command" } },
    ],
  },
  {
    id: "c4", title: "Chapter IV · Null Meridian", short: "Null Meridian", scene: "meridian",
    intro: "A new lane has opened beyond Corva and the Sorrow. Every fragment pointed here.",
    news: ["Null Meridian on your map", "Relay Beacon: a five-stage megaproject"],
    objectives: [
      { id: "o-meridian", text: "Scan Null Meridian", hint: "Map → Null Meridian → Scan", why: "Where the lanes end, something is waiting.", reward: { data: 200 }, done: (f) => f.meridianScanned, step: { view: "galaxy", focus: "meridian" } },
      { id: "o-beacon", text: "Raise the Relay Beacon to stage 3", hint: "Planet → Relay Beacon. It eats Metals", why: "To talk to something that big, you need a big voice.", reward: { minerals: 600, data: 300 }, done: (f) => (f.levels.relay_beacon ?? 0) >= 3, step: { view: "planet", build: "relay_beacon" } },
      { id: "o-listen", text: "Listen with all of you at once", hint: "Send 3 docked probes to Null Meridian together", why: "Fragment 5 said it: listen with all of you at once.", unlocks: "The Relay opens", reward: { data: 300 }, done: (f) => f.listened, step: { view: "command", listen: true } },
      { id: "o-relay", text: "Land on The Relay while it is open", hint: "It opens for 12 hours, then closes for 12", why: "It has been listening for a very long time.", reward: {}, done: (f) => f.relayFound, step: { view: "galaxy", focus: "meridian" } },
      { id: "o-answer", text: "Decide what to say", hint: "Answer, stay silent, or switch it off", why: "Everything you did led here.", reward: {}, done: (f) => f.ending, step: { view: "command" } },
    ],
  },
  {
    id: "c5", title: "Epilogue · After the Answer", short: "Epilogue", scene: "beyond",
    intro: "The Relay has changed the map. Three systems nobody has ever seen are on your charts, past the place where the lanes used to end.",
    news: ["Three new systems beyond the Relay"],
    objectives: [
      { id: "o-beyond", text: "Scan the three systems beyond", hint: "Map → beyond Null Meridian", why: "The map is bigger than you thought.", reward: { metals: 800, minerals: 800 }, done: (f) => f.beyondScans >= 3, step: { view: "galaxy", focus: "threshold" } },
      { id: "o-beyond3", text: "Make 3 discoveries beyond the Relay", hint: "Survey and investigate past Null Meridian", why: "What answered you lives out here.", reward: { data: 500 }, done: (f) => f.beyondDiscoveries >= 3, step: { view: "galaxy", focus: "threshold" } },
      { id: "o-last", text: "Hear the last transmission", hint: "A signal in The Far Choir", why: "One more voice, and then the story is yours.", reward: {}, done: (f) => f.lastHeard, step: { view: "galaxy", focus: "farchoir" } },
    ],
  },
];

/** The chapter index from which the epilogue runs. */
export const EPILOGUE = 4;

// ---------- side contracts (C5) ----------

export interface ContractDef { id: string; chapter: number; text: string; hint: string; badge: string; reward: Cost; done: (f: Facts) => boolean }
export const CONTRACTS: ContractDef[] = [
  { id: "k-settled", chapter: 0, text: "Chart the settled worlds", hint: "Scan Ostra and Pell", badge: "Neighbour", reward: { minerals: 200 }, done: (f) => f.settledScanned >= 2 },
  { id: "k-name", chapter: 0, text: "Give your world a name", hint: "Planet → Rename", badge: "Founder", reward: { data: 80 }, done: (f) => f.renamed },
  { id: "k-cold", chapter: 1, text: "Survey 3 cold worlds", hint: "Frozen, icy or cold bodies", badge: "Ice Reader", reward: { minerals: 350 }, done: (f) => f.coldSurveyed >= 3 },
  { id: "k-trade", chapter: 1, text: "Trade 600 Metals", hint: "Build a Trade Post on your planet", badge: "Broker", reward: { data: 150 }, done: (f) => f.traded >= 600 },
  { id: "k-preserve", chapter: 2, text: "Leave 3 sites untouched", hint: "Choose \"Leave it untouched\" three times", badge: "Gardener", reward: { data: 300 }, done: (f) => f.preserved >= 3 },
  { id: "k-hazard", chapter: 2, text: "Survive a hazard", hint: "Probe Shielding or a Lander keeps a probe alive", badge: "Storm Walker", reward: { metals: 500 }, done: (f) => f.hazardsSurvived >= 1 },
  { id: "k-tune", chapter: 2, text: "Tune a fragment by hand", hint: "Codex → a fragment → Tune", badge: "Tuner", reward: { data: 200 }, done: (f) => f.tunedByHand >= 1 },
  { id: "k-chart", chapter: 3, text: "Chart the whole frontier", hint: "Scan every frontier system", badge: "Cartographer", reward: { metals: 600, minerals: 600, data: 300 }, done: (f) => f.frontierScanned >= f.frontierTotal },
];

// ---------- fragment compass (C3) ----------

/** A vague pointer to where each Relay fragment is, before you find it. */
export const FRAGMENT_HINTS: Record<number, string> = {
  1: "Many voices near a blue star. They will not sing forever.",
  2: "Something under an ocean, close to home.",
  3: "Your own voice, coming back from the far west.",
  4: "Someone counting, north of Ostra.",
  5: "A silence in the far north-east.",
  6: "A very faint map, near the white star by the Sorrow.",
};

// ---------- the ending (D3) ----------

export type Ending = "answer" | "silence" | "shutdown";
export const ENDINGS: Record<Ending, { label: string; help: string; title: string; text: string }> = {
  answer: {
    label: "Answer it", help: "Tell the Relay who you are.", title: "The Answer",
    text: "You send your name, your planet, and every log you kept. For a long time nothing happens. Then the Relay repeats it back, in the voice of the Choir, to every star it can reach. Somewhere far away, someone writes it down.",
  },
  silence: {
    label: "Stay silent", help: "Listen, and keep listening.", title: "The Silence",
    text: "You say nothing. The Relay waits with you. Then it does something it has never done: it stops broadcasting and listens too. For a moment the whole galaxy is quiet, and in the quiet you hear the faint sound of many others, listening.",
  },
  shutdown: {
    label: "Switch it off", help: "End the signal. Keep your world hidden.", title: "The Last Switch",
    text: "You find the old control, exactly where the fragments said it would be. The light the Precursors left on goes out. The Choir stops. Whatever was coming, it will have to find you without directions now.",
  },
};

/** One more line for the ending, by how you treated what you found. */
export const ENDING_LINES: Record<Choice | "balanced", string> = {
  study: "Your notes, every page of them, are now part of the Relay's memory.",
  harvest: "The metal of a hundred old wonders is in your walls. The Relay does not seem to mind.",
  preserve: "Every site you left untouched answers at the same moment, like a chord.",
  balanced: "You took each wonder as it came. The Relay keeps a little of each.",
};

// ---------- the world remembers your choices (D5) ----------

export const CHOICE_ECHOES: Record<Choice, string> = {
  study: "Your archive is the largest in the sector now. Other probes have started to copy it.",
  harvest: "From orbit, the sites you harvested look like old scars. Your stores have never been fuller.",
  preserve: "The places you left alone are warmer than they should be. Your instruments call it gratitude.",
};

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
