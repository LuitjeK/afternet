// The First Contact universe: hand-made content.
// Server-only in practice: the client receives only what a player has discovered (no spoilers).

import type { Cost } from "./config";
import type { Ending } from "./story";

export type StarClass = "yellow" | "red" | "blue" | "white" | "binary";

export interface SystemDef {
  id: string;
  name: string;
  x: number;
  y: number;
  star: StarClass;
  region: "settled" | "frontier" | "hidden" | "beyond";
}

export interface PlanetDef {
  id: string;
  systemId: string;
  slot: number;
  name: string;
  kind: string;
  discovery: string;
}

export interface SignalDef {
  id: string;
  systemId: string;
  label: string;
  strength: 1 | 2 | 3;
  discovery: string;
  /** Days after universe start when the signal becomes detectable (default 0). */
  fromDay?: number;
  /** Days after universe start when it fades for good. */
  untilDay?: number;
}

export interface DiscoveryDef {
  id: string;
  kind: "planet" | "signal" | "hazard";
  title: string;
  body: string;
  reward: Cost;
  /** Story fragment number (1–6) for the Relay arc. */
  fragment?: number;
  /** Text revealed only with Xenolinguistics ≥ 1. */
  decoded?: string;
  /** Hazards destroy the probe unless Probe Shielding ≥ 1. */
  hazard?: boolean;
  /** Epilogue text that depends on how you answered the Relay (F2). */
  byEnding?: Record<Ending, string>;
}

export const SYSTEMS: SystemDef[] = [
  { id: "halcyon", name: "Halcyon", x: 470, y: 520, star: "yellow", region: "settled" },
  { id: "ostra", name: "Ostra", x: 360, y: 430, star: "white", region: "settled" },
  { id: "pell", name: "Pell", x: 580, y: 440, star: "red", region: "settled" },
  { id: "vey", name: "Vey", x: 690, y: 330, star: "blue", region: "frontier" },
  { id: "anwar", name: "Anwar's Reach", x: 240, y: 300, star: "red", region: "frontier" },
  { id: "kessel", name: "Kessel Drift", x: 560, y: 660, star: "binary", region: "frontier" },
  { id: "tamsin", name: "Tamsin", x: 330, y: 650, star: "yellow", region: "frontier" },
  { id: "corva", name: "Corva", x: 800, y: 520, star: "white", region: "frontier" },
  { id: "lir", name: "Lir", x: 150, y: 480, star: "blue", region: "frontier" },
  { id: "eskar", name: "Eskar", x: 450, y: 210, star: "red", region: "frontier" },
  { id: "sorrow", name: "The Sorrow", x: 760, y: 760, star: "red", region: "frontier" },
  { id: "mirren", name: "Mirren", x: 860, y: 260, star: "yellow", region: "frontier" },
  { id: "meridian", name: "Null Meridian", x: 900, y: 640, star: "white", region: "hidden" },
  // Beyond the Relay (F2): only on the map after the ending.
  { id: "threshold", name: "Threshold", x: 1000, y: 540, star: "white", region: "beyond" },
  { id: "harbour", name: "Quiet Harbour", x: 1010, y: 760, star: "yellow", region: "beyond" },
  { id: "farchoir", name: "The Far Choir", x: 1110, y: 640, star: "blue", region: "beyond" },
];

/** Systems that are not on the map until the story puts them there. */
export const isSecret = (region: SystemDef["region"] | undefined) => region === "hidden" || region === "beyond";

export const LANES: [string, string][] = [
  ["halcyon", "ostra"], ["halcyon", "pell"], ["ostra", "pell"], ["pell", "vey"],
  ["ostra", "anwar"], ["halcyon", "kessel"], ["halcyon", "tamsin"], ["pell", "corva"],
  ["anwar", "lir"], ["ostra", "eskar"], ["vey", "eskar"], ["kessel", "sorrow"],
  ["corva", "sorrow"], ["vey", "mirren"], ["corva", "vey"], ["tamsin", "lir"],
  ["corva", "meridian"], ["sorrow", "meridian"],
  ["meridian", "threshold"], ["meridian", "harbour"], ["threshold", "farchoir"], ["harbour", "farchoir"],
];

/** Home planet slots, assigned in order on registration. */
export const HOME_SLOTS: { systemId: string; slot: number }[] = [
  { systemId: "halcyon", slot: 3 }, { systemId: "ostra", slot: 2 }, { systemId: "pell", slot: 4 },
  { systemId: "halcyon", slot: 5 }, { systemId: "ostra", slot: 4 }, { systemId: "pell", slot: 2 },
  { systemId: "halcyon", slot: 6 }, { systemId: "ostra", slot: 6 }, { systemId: "pell", slot: 6 },
  { systemId: "halcyon", slot: 7 }, { systemId: "ostra", slot: 7 }, { systemId: "pell", slot: 7 },
  { systemId: "halcyon", slot: 8 }, { systemId: "ostra", slot: 8 }, { systemId: "pell", slot: 8 },
];

export const PLANETS: PlanetDef[] = [
  { id: "halcyon-1", systemId: "halcyon", slot: 1, name: "Cinder", kind: "Molten", discovery: "d-cinder" },
  { id: "ostra-5", systemId: "ostra", slot: 5, name: "Ostra V", kind: "Frozen gas dwarf", discovery: "d-ostra5" },
  { id: "pell-1", systemId: "pell", slot: 1, name: "Lantern", kind: "Desert", discovery: "d-lantern" },
  { id: "vey-3", systemId: "vey", slot: 3, name: "Vey-3", kind: "Glass plains", discovery: "d-glass" },
  { id: "vey-6", systemId: "vey", slot: 6, name: "Vey-6", kind: "Gas giant", discovery: "d-eye" },
  { id: "anwar-1", systemId: "anwar", slot: 1, name: "Anwar I", kind: "Tidally locked", discovery: "d-terminator" },
  { id: "anwar-4", systemId: "anwar", slot: 4, name: "Anwar IV", kind: "Ice moon", discovery: "d-vents" },
  { id: "kessel-belt", systemId: "kessel", slot: 1, name: "Outer Belt", kind: "Asteroid belt", discovery: "d-hollow" },
  { id: "kessel-2", systemId: "kessel", slot: 2, name: "Kessel II", kind: "Twilight world", discovery: "d-twin" },
  { id: "tamsin-2", systemId: "tamsin", slot: 2, name: "Tamsin II", kind: "Ocean world", discovery: "d-tides" },
  { id: "tamsin-5", systemId: "tamsin", slot: 5, name: "The Shards", kind: "Debris ring", discovery: "d-shards" },
  { id: "corva-1", systemId: "corva", slot: 1, name: "Corva I", kind: "Iron world", discovery: "d-rain" },
  { id: "corva-3", systemId: "corva", slot: 3, name: "Corva III", kind: "Barren", discovery: "d-tower" },
  { id: "lir-2", systemId: "lir", slot: 2, name: "Lir II", kind: "Blue dunes", discovery: "d-dunes" },
  { id: "lir-4", systemId: "lir", slot: 4, name: "Lir IV", kind: "Storm world", discovery: "h-ion" },
  { id: "eskar-1", systemId: "eskar", slot: 1, name: "Eskar I", kind: "Layered rock", discovery: "d-library" },
  { id: "eskar-3", systemId: "eskar", slot: 3, name: "Eskar III", kind: "Dense core", discovery: "h-shear" },
  { id: "sorrow-2", systemId: "sorrow", slot: 2, name: "Sorrow II", kind: "Scorched", discovery: "d-scars" },
  { id: "sorrow-4", systemId: "sorrow", slot: 4, name: "Sorrow IV", kind: "Cold moon", discovery: "d-warm" },
  { id: "mirren-1", systemId: "mirren", slot: 1, name: "Mirren I", kind: "Temperate", discovery: "d-garden" },
  { id: "mirren-5", systemId: "mirren", slot: 5, name: "Mirren V", kind: "Mirror moon", discovery: "d-mirror" },
  { id: "meridian-1", systemId: "meridian", slot: 1, name: "The Relay", kind: "Artificial", discovery: "d-relay" },
  { id: "threshold-1", systemId: "threshold", slot: 1, name: "Doorstep", kind: "Barren", discovery: "d-doorstep" },
  { id: "threshold-3", systemId: "threshold", slot: 3, name: "Lamplight", kind: "Temperate", discovery: "d-lamplight" },
  { id: "harbour-2", systemId: "harbour", slot: 2, name: "Mooring", kind: "Ocean world", discovery: "d-mooring" },
  { id: "farchoir-4", systemId: "farchoir", slot: 4, name: "The Organ", kind: "Gas giant", discovery: "d-organ" },
];

export const SIGNALS: SignalDef[] = [
  { id: "s-pulse", systemId: "kessel", label: "Repeating pulse, 41.7 s", strength: 1, discovery: "d-pulse" },
  { id: "s-choir", systemId: "vey", label: "The Choir", strength: 2, discovery: "d-choir", untilDay: 8 },
  { id: "s-lullaby", systemId: "tamsin", label: "A slow lullaby", strength: 1, discovery: "d-lullaby", fromDay: 0.5 },
  { id: "s-echo", systemId: "lir", label: "Echo", strength: 2, discovery: "d-echo" },
  { id: "s-count", systemId: "eskar", label: "Counting", strength: 2, discovery: "d-count" },
  { id: "s-silence", systemId: "mirren", label: "A hole in the noise", strength: 1, discovery: "d-silence" },
  { id: "s-corva", systemId: "corva", label: "Unclassified", strength: 3, discovery: "d-unclassified", fromDay: 0.75 },
  { id: "s-distress", systemId: "sorrow", label: "Distress call", strength: 3, discovery: "d-distress" },
  // Short windows (4.4): announced when they open and a day before they close.
  { id: "s-comet", systemId: "anwar", label: "A comet that hums", strength: 1, discovery: "d-comet", fromDay: 3, untilDay: 6 },
  { id: "s-flicker", systemId: "ostra", label: "Flickering beacon", strength: 2, discovery: "d-flicker", fromDay: 5, untilDay: 9 },
  { id: "s-wake", systemId: "kessel", label: "A wake in the dust", strength: 1, discovery: "d-wake", fromDay: 10, untilDay: 13 },
  { id: "s-last", systemId: "farchoir", label: "The last transmission", strength: 1, discovery: "d-last" },
];

const D = (d: DiscoveryDef) => d;

export const DISCOVERIES: DiscoveryDef[] = [
  // planets
  D({ id: "d-cinder", kind: "planet", title: "The Channels of Cinder", body: "Cinder's crust is laced with cooling channels that branch like a river delta. They all drain toward one point on the equator, where the rock is cold.", reward: { metals: 300, minerals: 100 } }),
  D({ id: "d-ostra5", kind: "planet", title: "Ostra V Rings Like a Bell", body: "When your probe's lander touched down, the whole dwarf rang for eleven minutes at a single low frequency. Something inside is hollow, or tuned.", reward: { minerals: 250, data: 30 } }),
  D({ id: "d-lantern", kind: "planet", title: "Lantern's Night Side", body: "Lantern glows faintly on its night side. Not lava, not life. Thermal readings show a grid of warm points, three kilometres apart, perfectly even.", reward: { metals: 200, data: 40 } }),
  D({ id: "d-glass", kind: "planet", title: "Glass Plains of Vey-3", body: "The surface is fused silica laid in perfect hexagons, each 212 metres across. Too regular for geology. Too old for anyone we know. Your probe recorded a faint harmonic when its shadow crossed the seams.", reward: { minerals: 420, data: 60 } }),
  D({ id: "d-eye", kind: "planet", title: "The Eye That Blinks", body: "Vey-6 has a storm the size of three worlds. Every 19 hours it closes completely, for exactly four minutes, then opens again.", reward: { data: 90 } }),
  D({ id: "d-terminator", kind: "planet", title: "Anwar I: The Standing Storm", body: "A wall of wind runs along the line between eternal day and eternal night. Inside the storm, the probe found calm air and a smooth stone road.", reward: { metals: 350, minerals: 150 } }),
  D({ id: "d-vents", kind: "planet", title: "Ring-Makers of Anwar IV", body: "Ice volcanoes are feeding a thin ring around the moon. The vents fire in sequence, like someone keeping the ring topped up.", reward: { minerals: 300, data: 40 } }),
  D({ id: "d-hollow", kind: "planet", title: "Hollow Stones of Kessel", body: "One asteroid in forty in Kessel's outer belt is hollow. The hollow ones are all the same size, and all of them are empty.", reward: { metals: 500 } }),
  D({ id: "d-twin", kind: "planet", title: "Two Shadows of Kessel II", body: "Under two suns, everything on Kessel II casts two shadows. Except a single plateau, where everything casts three.", reward: { minerals: 200, data: 70 } }),
  D({ id: "d-tides", kind: "planet", title: "Tamsin's Bright Tides", body: "Every high tide, the shallows light up blue-green. The light moves against the wind, toward a reef that shows on no scan.", reward: { minerals: 250, data: 50 } }),
  D({ id: "d-shards", kind: "planet", title: "The Shards", body: "A broken ring of debris, but every shard is the same shape: a curved tile, like a piece of a sphere a thousand kilometres wide.", reward: { metals: 450, minerals: 200 } }),
  D({ id: "d-rain", kind: "planet", title: "Iron Rain on Corva I", body: "It rains molten iron at dusk. The droplets cool into tiny perfect spheres that cover the plains like hail.", reward: { metals: 700 } }),
  D({ id: "d-tower", kind: "planet", title: "The Tower on Corva III", body: "A single spire, 4 kilometres tall, on an airless rock. No doors. Its shadow points at Vey regardless of the time of day.", reward: { data: 120 } }),
  D({ id: "d-dunes", kind: "planet", title: "Blue Dunes of Lir II", body: "The dunes are made of crushed sapphire and migrate west at the same speed as the planet's rotation. From orbit, they never move.", reward: { minerals: 600 } }),
  D({ id: "d-library", kind: "planet", title: "The Library Rock", body: "Eskar I's cliffs are layered like pages. Each layer is exactly 2.4 cm thick. Your probe counted the layers in one cliff: 1,048,576.", reward: { data: 140 } }),
  D({ id: "d-scars", kind: "planet", title: "The Scars of Sorrow II", body: "Old impact craters cover the planet, but they are arranged in a spiral. Something was aimed here, slowly, for a very long time.", reward: { metals: 400, data: 60 } }),
  D({ id: "d-warm", kind: "planet", title: "The Warm Moon", body: "Sorrow IV should be frozen solid. One crater stays at 21 °C, day and night. The air above it carries a faint smell of rain, the probe's sensors insist.", reward: { minerals: 300, data: 80 } }),
  D({ id: "d-garden", kind: "planet", title: "Mirren's Garden", body: "Ordered rows of a lichen-like growth, perfectly spaced, cover one continent. The rows bend around something that is no longer there.", reward: { minerals: 350, data: 90 } }),
  D({ id: "d-mirror", kind: "planet", title: "The Mirror Moon", body: "Mirren V's surface is polished to a mirror finish. From the right angle, it reflects a star that is not in our sky.", reward: { data: 160 } }),
  D({ id: "d-relay", kind: "planet", title: "The Relay", body: "It is not a planet. It is a structure the size of a moon, and it is listening. Your probe's signal is being repeated back, slowly, in the voice of the Choir.", reward: { data: 400, metals: 500, minerals: 500 } }),
  // hazards
  D({ id: "h-ion", kind: "hazard", hazard: true, title: "Ion Storm over Lir IV", body: "The storm struck while the probe was descending. Lightning arcs ran along its hull for nine minutes.", reward: { data: 60 } }),
  D({ id: "h-shear", kind: "hazard", hazard: true, title: "Gravitational Shear at Eskar III", body: "Near the dense core, gravity changes direction faster than the probe could correct. Its last telemetry shows it falling sideways.", reward: { data: 80 } }),
  // signals
  D({ id: "d-pulse", kind: "signal", title: "The 41.7 Second Pulse", body: "A beacon buried in Kessel's binary star system, still ticking. It is not a message. It is a clock, and it is counting down. At this rate it reaches zero in about 40,000 years.", reward: { data: 80 } }),
  D({ id: "d-choir", kind: "signal", title: "The Choir", body: "Dozens of voices, layered, wordless. The probe recorded 3 hours before the signal noticed it and stopped.", reward: { data: 150 }, fragment: 1, decoded: "Fragment 1 of the Relay: “We left the light on.”" }),
  D({ id: "d-lullaby", kind: "signal", title: "A Lullaby from Tamsin", body: "A slow repeating melody of four notes, broadcast from beneath Tamsin II's ocean. Each repeat is a fraction slower.", reward: { data: 100 }, fragment: 2, decoded: "Fragment 2 of the Relay: “For whoever comes after.”" }),
  D({ id: "d-echo", kind: "signal", title: "Echo", body: "The signal is your own probe's transmission, returning from Lir. The timestamp says it was sent three days from now.", reward: { data: 130 }, fragment: 3, decoded: "Fragment 3 of the Relay: “Follow the shadow of the tower.”" }),
  D({ id: "d-count", kind: "signal", title: "Counting", body: "Eskar is counting prime numbers, one per hour. It is currently at 7,919. It started before we arrived.", reward: { data: 130 }, fragment: 4, decoded: "Fragment 4 of the Relay: “Beyond the burning one, where the lanes end.”" }),
  D({ id: "d-silence", kind: "signal", title: "A Hole in the Noise", body: "Near Mirren, background radiation drops to zero in a sphere 2 light-minutes wide. Inside, perfect silence. The probe's own hum was the loudest thing there.", reward: { data: 100 }, fragment: 5, decoded: "Fragment 5 of the Relay: “Listen with all of you at once.”" }),
  D({ id: "d-unclassified", kind: "signal", title: "Unclassified", body: "Corva's signal is a map. It shows the lanes you know, and one more, leading out from Corva into the dark.", reward: { data: 200 }, fragment: 6, decoded: "Fragment 6 of the Relay: “Null Meridian.”" }),
  D({ id: "d-comet", kind: "signal", title: "The Humming Comet", body: "A comet is crossing Anwar's Reach, and its tail is singing. The ice crystals ring at one note as they boil off. When the probe matched the note, the comet changed course by four metres.", reward: { minerals: 250, data: 120 } }),
  D({ id: "d-flicker", kind: "signal", title: "The Flickering Beacon", body: "A beacon in Ostra flickers in patterns of three. It is an old navigation light, and it is warning ships away from a lane that no longer exists.", reward: { metals: 300, data: 140 } }),
  D({ id: "d-wake", kind: "signal", title: "A Wake in the Dust", body: "Something large passed through Kessel's dust cloud eleven days ago and left a wake that has not closed. It is still moving. It is moving toward Halcyon.", reward: { data: 200 } }),
  // beyond the Relay (F2)
  D({ id: "d-doorstep", kind: "planet", title: "The Doorstep", body: "A plain of black stone with one path worn into it, leading from nowhere to the edge of a cliff. The path is new. The footprints are exactly the size of your probe's feet.", reward: { metals: 900, minerals: 400 } }),
  D({ id: "d-mooring", kind: "planet", title: "The Moorings", body: "Hundreds of empty docking cradles float in Mooring's upper air, each one sized for a ship like yours. One of them has your planet's registration painted on it, in fresh paint.", reward: { minerals: 900, data: 150 } }),
  D({ id: "d-organ", kind: "planet", title: "The Organ", body: "The gas giant's storms are tuned. Wind runs through bands of cloud like air through pipes, and the planet plays one long chord. Fragment by fragment, it is the Choir's song, slowed down a thousand times.", reward: { data: 400 } }),
  D({
    id: "d-lamplight", kind: "planet", title: "Lamplight", body: "A temperate world with oceans, forests and one city.", reward: { metals: 600, minerals: 600, data: 200 },
    byEnding: {
      answer: "A temperate world, and on its night side a city's worth of lights spelling your planet's name. They switched them on when your answer arrived.",
      silence: "A temperate world, dark and calm. Thousands of small receivers cover its hills, all pointed outward, all listening. Yours would fit right in.",
      shutdown: "A temperate world going dark one district at a time. The last lit window blinks the Choir's four notes, slower each time.",
    },
  }),
  D({
    id: "d-last", kind: "signal", title: "The Last Transmission", body: "One more message from the Relay's makers.", reward: { data: 600 },
    byEnding: {
      answer: "The last transmission is a reply. It is short, and it is in your own protocol: \u201cWe heard you. We are coming to visit. Leave the light on.\u201d",
      silence: "The last transmission is not a message. It is a list of names, thousands of them: everyone who ever kept quiet at a Relay. Yours is at the bottom. The list is still growing.",
      shutdown: "The last transmission is an automatic notice, the final one the Relay will ever send: \u201cSignal ended by request. Whoever you are, you are on your own now. Good luck.\u201d",
    },
  }),
  D({ id: "d-distress", kind: "signal", title: "Distress Call", body: "A call for help in no language we know, repeating from the Sorrow. The source is a probe. Its design is ours. Its serial number has not been issued yet.", reward: { data: 220 } }),
];

/** How many distinct fragments the whole universe must find to reveal Null Meridian. */
export const FRAGMENTS_TO_REVEAL = 5;

export interface WorldEventDef {
  id: string;
  day: number;
  text: string;
  /** Ion storm: missions to this system take +50% while active. */
  storm?: { systemId: string; hours: number };
  /** Signal that becomes detectable for everyone who has scanned its system. */
  revealsSignal?: string;
}

export const WORLD_EVENTS: WorldEventDef[] = [
  { id: "e-corva", day: 0.75, text: "A weak signal has appeared near Corva. Strength 3. Nobody has heard it before.", revealsSignal: "s-corva" },
  { id: "e-lullaby", day: 0.5, text: "Something under Tamsin's ocean has started to sing.", revealsSignal: "s-lullaby" },
  { id: "e-storm", day: 4, text: "An ion storm is building over Corva. Missions there will take half again as long for a day.", storm: { systemId: "corva", hours: 24 } },
  { id: "e-choir-fading", day: 6, text: "The Choir in Vey is fading. Estimated silence in 2 days." },
  { id: "e-anomaly", day: 8, text: "Archive record 0x00F1 was edited. No author. No timestamp." },
  { id: "e-choir-gone", day: 8, text: "The Choir has gone silent." },
  { id: "e-comet", day: 3, text: "A comet is crossing Anwar's Reach. It hums. It will be in range for 3 days.", revealsSignal: "s-comet" },
  { id: "e-comet-fading", day: 5, text: "The humming comet leaves Anwar's Reach tomorrow." },
  { id: "e-flicker", day: 5, text: "An old beacon in Ostra has started to flicker. Its power cell will last about 4 days.", revealsSignal: "s-flicker" },
  { id: "e-flicker-fading", day: 8, text: "The Ostra beacon is almost out of power. One day left." },
  { id: "e-wake", day: 10, text: "Something has disturbed the dust in Kessel Drift. The wake will settle in 3 days.", revealsSignal: "s-wake" },
  { id: "e-wake-fading", day: 12, text: "The wake in Kessel's dust is closing. One day left." },
];

/** Traces of earlier explorers (6.3): found when you first scan a system. */
export interface TraceDef { id: string; systemId: string; author: string; ago: string; text: string }
export const TRACES: TraceDef[] = [
  { id: "t-halcyon", systemId: "halcyon", author: "Surveyor Imre Vass", ago: "211 years ago", text: "Halcyon is quiet. Too quiet for a yellow star with this many planets. I am leaving a buoy here so the next one knows they are not the first." },
  { id: "t-ostra", systemId: "ostra", author: "Unit TALLIS-4", ago: "unknown", text: "LOG 0091: OSTRA V RESONANCE NOTED. CREW REQUESTED I STOP RECORDING IT. CREW NO LONGER ABOARD. CONTINUING TO RECORD." },
  { id: "t-pell", systemId: "pell", author: "M. Okonkwo", ago: "140 years ago", text: "We named the bright one Lantern because it kept us company at night. The grid of lights came later. Or maybe we only noticed later." },
  { id: "t-vey", systemId: "vey", author: "Surveyor Imre Vass", ago: "209 years ago", text: "Glass on Vey-3. I walked one hexagon from edge to edge. 212 metres. The next one too. I stopped counting at forty." },
  { id: "t-anwar", systemId: "anwar", author: "Pilot Sunniva Brand", ago: "96 years ago", text: "Do not trust the calm inside the storm on Anwar I. The road leads somewhere. I did not have the fuel to find out where." },
  { id: "t-kessel", systemId: "kessel", author: "Unit TALLIS-4", ago: "unknown", text: "LOG 0244: PULSE AT 41.7 SECONDS. DEVIATION ZERO. I HAVE ADJUSTED MY OWN CLOCK TO MATCH IT. IT FEELS CORRECT." },
  { id: "t-tamsin", systemId: "tamsin", author: "M. Okonkwo", ago: "138 years ago", text: "My daughter swears the ocean on Tamsin II sings at night. I told her it was the hull settling. It was not the hull." },
  { id: "t-corva", systemId: "corva", author: "Pilot Sunniva Brand", ago: "95 years ago", text: "The tower on Corva III points at Vey. I checked at noon, at dusk, at midnight. Whoever built it wanted us to look there." },
  { id: "t-lir", systemId: "lir", author: "Anonymous", ago: "date corrupted", text: "If you are reading this, I sent it three days from now. Do not land on Lir IV without shielding. You did not listen last time." },
  { id: "t-eskar", systemId: "eskar", author: "Surveyor Imre Vass", ago: "205 years ago", text: "Eskar counts. One prime an hour. I asked it what it is counting toward. It skipped a number. I am choosing to believe that was an answer." },
  { id: "t-sorrow", systemId: "sorrow", author: "M. Okonkwo", ago: "131 years ago", text: "The craters on Sorrow II make a spiral. At its centre the ground is warm. We buried our probe there. It seemed right." },
  { id: "t-mirren", systemId: "mirren", author: "Pilot Sunniva Brand", ago: "90 years ago", text: "In the mirror moon I saw a star I could not find in any catalogue. Then I saw a ship beside it. Then I saw it was mine." },
  { id: "t-meridian", systemId: "meridian", author: "All of them", ago: "now", text: "Vass, TALLIS, Okonkwo, Brand. Every trace you found was copied here, in order, in the Relay's memory. Your own log is the last entry. It is still being written." },
];
export const traceForSystem = (systemId: string) => TRACES.find((t) => t.systemId === systemId);

export const systemById = (id: string) => SYSTEMS.find((s) => s.id === id);
export const planetById = (id: string) => PLANETS.find((p) => p.id === id);
export const signalById = (id: string) => SIGNALS.find((s) => s.id === id);
export const discoveryById = (id: string) => DISCOVERIES.find((d) => d.id === id);
