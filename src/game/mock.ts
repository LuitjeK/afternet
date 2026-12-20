// Sample universe for the Phase 2 visual prototype.
// Shapes mirror docs/DATABASE_SCHEMA.md so the real data layer can replace this file.

import type { BuildingId, Levels } from "./config";

export type Knowledge = "unknown" | "detected" | "scanned" | "surveyed";

export interface StarSystem {
  id: string;
  name: string;
  x: number;
  y: number;
  star: "yellow" | "red" | "blue" | "white" | "binary";
  region: "settled" | "frontier" | "hidden";
  knowledge: Knowledge;
  note?: string;
}

export interface Planet {
  id: string;
  systemId: string;
  slot: number;
  name: string;
  kind: string;
  owner?: string;
  knowledge: Knowledge;
}

export interface Signal {
  id: string;
  systemId: string;
  label: string;
  strength: 1 | 2 | 3;
  fading?: boolean;
}

export const SYSTEMS: StarSystem[] = [
  { id: "halcyon", name: "Halcyon", x: 470, y: 520, star: "yellow", region: "settled", knowledge: "scanned", note: "Home system" },
  { id: "ostra", name: "Ostra", x: 360, y: 430, star: "white", region: "settled", knowledge: "scanned" },
  { id: "pell", name: "Pell", x: 580, y: 440, star: "red", region: "settled", knowledge: "scanned" },
  { id: "vey", name: "Vey", x: 690, y: 330, star: "blue", region: "frontier", knowledge: "surveyed" },
  { id: "anwar", name: "Anwar's Reach", x: 240, y: 300, star: "red", region: "frontier", knowledge: "scanned" },
  { id: "kessel", name: "Kessel Drift", x: 560, y: 660, star: "binary", region: "frontier", knowledge: "detected" },
  { id: "tamsin", name: "Tamsin", x: 330, y: 650, star: "yellow", region: "frontier", knowledge: "detected" },
  { id: "corva", name: "Corva", x: 800, y: 520, star: "white", region: "frontier", knowledge: "detected" },
  { id: "lir", name: "Lir", x: 150, y: 480, star: "blue", region: "frontier", knowledge: "unknown" },
  { id: "eskar", name: "Eskar", x: 450, y: 210, star: "red", region: "frontier", knowledge: "unknown" },
  { id: "sorrow", name: "The Sorrow", x: 760, y: 760, star: "red", region: "frontier", knowledge: "unknown" },
  { id: "mirren", name: "Mirren", x: 860, y: 260, star: "yellow", region: "frontier", knowledge: "unknown" },
];

export const LANES: [string, string][] = [
  ["halcyon", "ostra"], ["halcyon", "pell"], ["ostra", "pell"], ["pell", "vey"],
  ["ostra", "anwar"], ["halcyon", "kessel"], ["halcyon", "tamsin"], ["pell", "corva"],
  ["anwar", "lir"], ["ostra", "eskar"], ["vey", "eskar"], ["kessel", "sorrow"],
  ["corva", "sorrow"], ["vey", "mirren"], ["corva", "vey"], ["tamsin", "lir"],
];

export const PLANETS: Planet[] = [
  { id: "p-halcyon-3", systemId: "halcyon", slot: 3, name: "Kestrel", kind: "Temperate rock", owner: "nightjar", knowledge: "surveyed" },
  { id: "p-halcyon-5", systemId: "halcyon", slot: 5, name: "Brine", kind: "Ocean world", owner: "solace", knowledge: "surveyed" },
  { id: "p-halcyon-1", systemId: "halcyon", slot: 1, name: "Cinder", kind: "Molten", knowledge: "scanned" },
  { id: "p-ostra-2", systemId: "ostra", slot: 2, name: "Ostra II", kind: "Tundra", owner: "m0th", knowledge: "surveyed" },
  { id: "p-pell-4", systemId: "pell", slot: 4, name: "Lantern", kind: "Desert", owner: "quietcartographer", knowledge: "surveyed" },
  { id: "p-vey-3", systemId: "vey", slot: 3, name: "Vey-3", kind: "Glass plains", knowledge: "surveyed" },
  { id: "p-vey-6", systemId: "vey", slot: 6, name: "Vey-6", kind: "Gas giant", knowledge: "scanned" },
  { id: "p-anwar-1", systemId: "anwar", slot: 1, name: "Anwar I", kind: "Tidally locked", knowledge: "scanned" },
  { id: "p-anwar-4", systemId: "anwar", slot: 4, name: "Anwar IV", kind: "Ice moon", knowledge: "scanned" },
];

export const SIGNALS: Signal[] = [
  { id: "sig-choir", systemId: "vey", label: "The Choir", strength: 2, fading: true },
  { id: "sig-kessel", systemId: "kessel", label: "Repeating pulse, 41.7 s", strength: 1 },
  { id: "sig-corva", systemId: "corva", label: "Unclassified", strength: 3 },
];

export const HOME_SYSTEM = "halcyon";

export const PLAYER = {
  alias: "nightjar",
  title: "Surveyor",
  reputation: 34,
  joined: "2026-12-14",
  bio: "Mapping the quiet parts. If you hear the Choir, ping me.",
  org: { tag: "VRD", name: "Verdant Relay" },
  planet: { id: "p-halcyon-3", name: "Kestrel", system: "Halcyon", slot: 3, kind: "Temperate rock", diameter: "11,204 km", temperature: "−4 °C to 31 °C" },
};

export const LEVELS: Levels = {
  metal_extractor: 5,
  mineral_refinery: 4,
  solar_array: 5,
  data_uplink: 2,
  storage_depot: 1,
  probe_bay: 2,
};

export const STOCK = { metals: 3412, minerals: 1876, data: 241 };
export const RESEARCH: Record<string, number> = { survey_optics: 1, signal_analysis: 1, efficient_extraction: 1 };

// Times are minutes from "now" so the prototype always shows live countdowns.
export const BUILD_QUEUE = { building: "data_uplink" as BuildingId, targetLevel: 3, endsInMin: 7.5, totalMin: 14 };
export const RESEARCH_QUEUE = { tech: "deep_scanning", targetLevel: 1, endsInMin: 38, totalMin: 60 };

export interface Mission {
  id: string;
  kind: "Scan" | "Survey" | "Investigate";
  target: string;
  systemId: string;
  probe: string;
  endsInMin: number;
  totalMin: number;
}

export const MISSIONS: Mission[] = [
  { id: "m1", kind: "Investigate", target: "The Choir", systemId: "vey", probe: "Probe KS-2", endsInMin: 143, totalMin: 180 },
  { id: "m2", kind: "Scan", target: "Kessel Drift", systemId: "kessel", probe: "Probe KS-1", endsInMin: 21, totalMin: 25 },
];

export interface Report {
  id: string;
  title: string;
  location: string;
  when: string;
  body: string;
  reward: string;
  first: boolean;
}

export const REPORTS: Report[] = [
  {
    id: "r1",
    title: "Glass Plains of Vey-3",
    location: "Vey · planet 3",
    when: "Yesterday, 22:14",
    body: "The surface is fused silica laid in perfect hexagons, each 212 metres across. Too regular for geology. Too old for anyone we know. Your probe recorded a faint harmonic when its shadow crossed the seams.",
    reward: "+420 Minerals · +60 Data",
    first: true,
  },
  {
    id: "r2",
    title: "Anwar's Reach scanned",
    location: "Anwar's Reach",
    when: "Yesterday, 17:40",
    body: "Two bodies: a tidally locked rock with a permanent storm on its terminator, and an ice moon venting water into a thin ring.",
    reward: "+35 Data",
    first: false,
  },
];

export interface ArchiveEntry {
  when: string;
  text: string;
  kind: "first" | "event" | "org" | "system";
}

export const ARCHIVE: ArchiveEntry[] = [
  { when: "08:02", kind: "event", text: "A weak signal has appeared near Corva. Strength 3. Nobody has heard it before." },
  { when: "06:51", kind: "first", text: "quietcartographer was first to scan Kessel's outer belt." },
  { when: "Yesterday 23:30", kind: "org", text: "Verdant Relay [VRD] welcomed m0th." },
  { when: "Yesterday 22:14", kind: "first", text: "nightjar was first to survey Vey-3: Glass Plains." },
  { when: "Yesterday 19:05", kind: "event", text: "The Choir in Vey is fading. Estimated silence in 2 days." },
  { when: "Yesterday 12:00", kind: "system", text: "Archive record 0x00F1 was edited. No author. No timestamp." },
];

export interface Player {
  alias: string;
  status: "online" | "away" | "offline";
  org?: string;
  rep: number;
}

export const PLAYERS: Player[] = [
  { alias: "nightjar", status: "online", org: "VRD", rep: 34 },
  { alias: "quietcartographer", status: "online", org: "VRD", rep: 51 },
  { alias: "solace", status: "away", rep: 12 },
  { alias: "m0th", status: "online", org: "VRD", rep: 18 },
  { alias: "halfling_static", status: "offline", rep: 7 },
  { alias: "Ever", status: "offline", rep: 22 },
];

export interface ChatLine {
  at: string;
  from?: string;
  text: string;
  card?: { title: string; location: string };
}

export const CHANNELS: { id: string; label: string; kind: "public" | "org" | "dm"; unread?: number }[] = [
  { id: "universe", label: "#universe", kind: "public" },
  { id: "vrd", label: "#vrd", kind: "org", unread: 2 },
  { id: "dm-qc", label: "quietcartographer", kind: "dm" },
];

export const MESSAGES: Record<string, ChatLine[]> = {
  universe: [
    { at: "07:58", text: "Ever has quit (sleep)" },
    { at: "08:02", text: "* New signal detected near Corva" },
    { at: "08:04", from: "solace", text: "anyone else get that corva ping? my uplink lit up" },
    { at: "08:05", from: "quietcartographer", text: "strength 3. none of us can read that yet. signal analysis 3 minimum" },
    { at: "08:07", from: "m0th", text: "so whoever researches it first gets corva. noted" },
    { at: "08:11", from: "nightjar", text: "sharing what I found on vey-3 last night, the hexagons are not natural", card: { title: "Glass Plains of Vey-3", location: "Vey · planet 3" } },
    { at: "08:12", from: "solace", text: "212 metres each?? that's a grid" },
    { at: "08:14", from: "quietcartographer", text: "the choir is in the same system. I don't think that's a coincidence" },
  ],
  vrd: [
    { at: "Yesterday", from: "quietcartographer", text: "plan: I take kessel, nightjar takes the choir before it fades" },
    { at: "06:52", from: "m0th", text: "kessel belt is done, it's on the archive" },
    { at: "06:53", from: "quietcartographer", text: "nice. my journal is shared with the org, check the binary star notes" },
  ],
  "dm-qc": [
    { at: "Yesterday", from: "quietcartographer", text: "your probe to the choir, how long?" },
    { at: "Yesterday", from: "nightjar", text: "about 3h. I'll post the report here first" },
  ],
};

export const ORG = {
  tag: "VRD",
  name: "Verdant Relay",
  founded: "2026-12-15",
  founder: "quietcartographer",
  description: "We map what others skip. Shared journals, no secrets inside the relay.",
  members: ["quietcartographer", "nightjar", "m0th"],
};
