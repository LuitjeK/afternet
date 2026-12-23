// Three generals of the Remnant (Plan 6, 3.4). Each has a way of fighting and a weak spot. Meet them twice, or look
// into their orders, and you know it. They remember: a beaten general comes back with more.

import { rand } from "../rand";
import type { Force } from "./combat";
import { addLog, type FSave, type Raid } from "./engine";
import type { PlanKind } from "./plans";
import { MAX_MESSAGES } from "./leaders";
import { raidFormation } from "./tactics";

export type GeneralId = "hammer" | "thief" | "mason";
export interface GeneralState { /** what you know of them; from KNOWN_AT the weak spot */ insight: number; beaten: number; won: number }
export const KNOWN_AT = 2;
/** They come back this much stronger per defeat, three times at most. */
export const GRUDGE = 0.08;
export const MAX_GRUDGE = 3;
export const HAMMER_OPEN = 1.35;
export const MASON_BLIND = 0.6;

interface GeneralDef { id: GeneralId; name: string; nick: string; style: string; weak: string; does: string; plans: PlanKind[]; hello: string; loses: string; wins: string }
export const GENERALS: GeneralDef[] = [
  { id: "hammer", name: "Marshal Oda Vann", nick: "The Hammer", style: "Attacks colonies with as many drones as will fly. Slow, and never subtle.", weak: "She guards the front only. Ships that catch her raids on their way hit 35% harder.", does: "Raids with more drones, two hours slower", plans: ["retake"],
    hello: "I am Vann. I take back what was taken, in the order it was taken. You are on the list, commander, and I do not skip.", loses: "You broke my line. Good. I was told you were an administrator. I will bring more, and I will look forward to it.", wins: "It is done. It was never personal. It is a list." },
  { id: "thief", name: "Captain Sil Toller", nick: "The Magpie", style: "Comes fast with empty holds, for your stock and your friends.", weak: "He only fights when it is easy. Hold his raid up once and he turns around.", does: "Raids with more raiders, two hours faster", plans: ["strike"],
    hello: "Lovely base. Really. Which of these doors is the storage? Never mind, I'll find it.", loses: "Ow. All right. You could simply have asked me to leave. I will be back when you are busy.", wins: "I left you the furniture. You'll thank me when you have to move." },
  { id: "mason", name: "Archivist Keel", nick: "The Mason", style: "Builds. Foundries, blockades and settlements, and always one move ahead.", weak: "He trusts his plans of the building. Where his ships gather, 40% of the guns point the wrong way.", does: "Leads their foundries, blockades and settlements", plans: ["encircle", "push", "forge"],
    hello: "You act, commander. I prepare. In ninety years, preparing has won every time but one, and we do not discuss that one.", loses: "Interesting. That was a sound plan. I shall have to find out which of the two of us was careless.", wins: "Another stone in its place. You did not even look up." },
];
export const generalDef = (id: GeneralId) => GENERALS.find((g) => g.id === id)!;
const fresh = (): GeneralState => ({ insight: 0, beaten: 0, won: 0 });
export const generalState = (s: FSave, id: GeneralId): GeneralState => s.generals?.[id] ?? fresh();
const edit = (s: FSave, id: GeneralId) => ((s.generals ??= {})[id] ??= fresh());
export const knowsWeakness = (s: FSave, id: GeneralId | undefined) => !!id && generalState(s, id).insight >= KNOWN_AT;
export const planGeneral = (k: PlanKind) => GENERALS.find((g) => g.plans.includes(k))!.id;

function say(s: FSave, id: GeneralId, text: string, at: number) {
  const w = s.world!, g = generalDef(id);
  w.messages.unshift({ from: "remnant", who: { name: g.name, title: g.nick }, at, text });
  w.messages = w.messages.slice(0, MAX_MESSAGES);
  w.unread++;
}
/** The first time you deal with one of them. */
export function meetGeneral(s: FSave, id: GeneralId, at: number) {
  if (s.generals?.[id]) return;
  edit(s, id);
  say(s, id, generalDef(id).hello, at);
}
export function learnGeneral(s: FSave, id: GeneralId, at: number) {
  const g = edit(s, id);
  if (g.insight >= KNOWN_AT) return;
  g.insight++;
  const d = generalDef(id);
  if (g.insight === KNOWN_AT) addLog(s, "season", `You know the weak spot of ${d.name}, ${d.nick}. ${d.weak}`, at);
}
/** An encounter is over. You learn from it either way, and so do they. */
export function generalMet(s: FSave, id: GeneralId | undefined, beaten: boolean, at: number) {
  if (!id) return;
  const g = edit(s, id);
  if (beaten) { if (++g.beaten === 1) say(s, id, generalDef(id).loses, at); } else if (++g.won === 1) say(s, id, generalDef(id).wins, at);
  learnGeneral(s, id, at);
}

export const grudge = (s: FSave, id: GeneralId | undefined) => (id ? 1 + GRUDGE * Math.min(MAX_GRUDGE, generalState(s, id).beaten) : 1);
/** Who leads a raid that heat brought on. */
export const raidLeader = (seed: number): GeneralId => (rand(seed) < 0.5 ? "hammer" : "thief");
/** The last raid belongs to whoever has done best against you. */
export const favourite = (s: FSave): GeneralId => (generalState(s, "thief").won > generalState(s, "hammer").won ? "thief" : "hammer");
export function shapeRaid(s: FSave, id: GeneralId, f: Force): Force {
  const k = grudge(s, id), [d, r] = id === "thief" ? [0.85, 1.5] : [1.2, 0.7];
  return { drone: Math.max(1, Math.round((f.drone ?? 0) * d * k)), raider: Math.max(1, Math.round((f.raider ?? 0) * r * k)) };
}
export const raidHaste = (id: GeneralId) => (id === "thief" ? -2 : 2);
/** You read a general's formation once you have dealt with them. */
export const readRaid = (s: FSave, r: Raid) => (r.general && generalState(s, r.general).insight > 0 ? raidFormation(r) : null);
/** Vann's raids, once you know where she doesn't look. */
export const openFlank = (s: FSave, r: Raid) => (r.general === "hammer" && knowsWeakness(s, "hammer") ? HAMMER_OPEN : 1);
