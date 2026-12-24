// Events that ask something of you (Plan 5, 1.5), every two to three days, and quarrels between factions (1.3).
// Not answering is always allowed: then the last option happens, and that one is safe.

import { othersAt } from "./rivals";
import type { Cost, Stock } from "../config";
import { canPay, pay } from "../economy";
import { rand } from "../rand";
import { MAX_BULWARK } from "./config";
import { activeColonies } from "./colonies";
import { GameError, addHeat, addLog, advance, coolTo, fullIntel, theName, type FSave } from "./engine";
import { FACTIONS, isBetrayed, shiftTrust, trustOf, type FactionId } from "./factions";
import { learnPlan } from "./plans";
import { dayOf } from "./season";
import { HUNT_H } from "./missions";
import { worlds } from "./front";
import { planetAt } from "./sector";
import { theOther } from "./world";

const H = 3_600_000;
export const EVENT_WAIT_H = 24;
export const EVENT_EVERY_H: [number, number] = [48, 72];
export const QUARREL_H = 36;

export interface WorldEvent { key: string; at: number; until: number; /** a colony it is about */ coord?: string; pair?: [FactionId, FactionId]; seed: number }
export interface Quarrel { pair: [FactionId, FactionId]; side: FactionId | null; until: number }

export interface Option { label: string; text: string; cost?: Cost; ships?: number; /** something else you need */ why?: (s: FSave) => string | null; run: (s: FSave, at: number, e: WorldEvent) => string }
interface EventDef { key: string; title: string; text: (s: FSave, e: WorldEvent) => string; when?: (s: FSave) => boolean; options: (s: FSave, e: WorldEvent) => Option[] }

/** Amounts grow with the season, so a choice keeps its weight. */
const scaled = (s: FSave, n: number, at: number) => Math.round((n * (1 + 0.35 * dayOf(s, at))) / 10) * 10;
const gain = (s: FSave, c: Cost) => { for (const [k, n] of Object.entries(c) as [Stock, number][]) s.stock[k] += n; };
const trust = (s: FSave, id: FactionId, n: number) => { if (s.factions) shiftTrust(s, id, n); };
const met = (s: FSave) => !!s.factions;
const place = (s: FSave, e: WorldEvent) => (e.coord ? planetAt(s.seed, e.coord)!.name : s.homeName);
const nothing = (text: string) => () => text;
const Name = (id: FactionId) => theName(id).replace(/^t/, "T");

const EVENTS: EventDef[] = [
  { key: "ark", title: "A dead ship drifts in", text: () => "An old ark, from before the Remnant, tumbles past your base. The hull is sound. Nobody has answered its beacon for ninety years.",
    options: (s, e) => { const m = scaled(s, 500, e.at), c = scaled(s, 250, e.at); return [
      { label: "Strip it", text: `+${m} Metals. The Drift call it grave robbing: −5 trust.`, run: (x) => { gain(x, { metals: m }); trust(x, "drift", -5); return `The ark gave you ${m} Metals.`; } },
      { label: "Make it fly", text: "Four escorts for your fleet.", cost: { minerals: c }, run: (x) => { x.ships.escort += 4; return "The ark's cutters fly again: 4 escorts joined your fleet."; } },
      { label: "Let it pass", text: "Nothing happens. The Drift notice: +3 trust.", run: (x) => { trust(x, "drift", 3); return "The ark drifted on into the dark."; } },
    ]; } },
  { key: "refugees", title: "Forty ships of refugees", text: () => "They fled a Remnant world with what they could carry. Children, engineers, a choir. They ask if there is room.",
    options: (s, e) => { const c = scaled(s, 300, e.at); return [
      { label: "Take them in", text: "Feed and house them. Their engineers raise your lowest production building by a level, and the Combine respects it: +5 trust.", cost: { minerals: c }, run: (x) => { trust(x, "combine", 5); const b = (["metal_extractor", "mineral_refinery", "data_uplink"] as const).filter((k) => !x.queues.some((q) => q.target === k)).sort((p, q) => x.levels[p] - x.levels[q])[0]; if (!b || x.levels[b] >= 15) return "They settled in. Your base sings at night now."; x.levels[b]++; return `They settled in, and their engineers improved your ${b.replace("_", " ")}.`; } },
      { label: "Send them to the Clans", text: "The Clans need hands: +6 trust.", why: (x) => (met(x) ? null : "You know no Clans yet."), run: (x) => { trust(x, "clans", 6); return "The Clans took them in, and thanked you in their own way."; } },
      { label: "Give them a course", text: "Point them to quieter space.", run: nothing("They thanked you, and flew on.") },
    ]; } },
  { key: "defector", title: "A Remnant officer wants to talk", text: () => "One small ship, no weapons. The officer on board says they are tired of guarding things nobody uses.", when: met,
    options: (s, e) => { const d = scaled(s, 60, e.at); return [
      { label: "Hear them out", text: "They tell you what the Remnant is planning, and the lab learns from the rest.", cost: { metals: scaled(s, 200, e.at) }, run: (x, at) => { gain(x, { data: d }); learnPlan(x, at, "The officer told you"); return `The officer talked all night. +${d} Data.`; } },
      { label: "Hand them back", text: "The Remnant calms down: Heat −3. The Clans despise it: −8 trust.", run: (x, at) => { coolTo(x, at); x.heat = Math.max(0, x.heat - 3); trust(x, "clans", -8); return "You handed the officer over. The Remnant sent no thanks, but some patrols left."; } },
      { label: "Send them away", text: "No risk, no gain.", run: nothing("The small ship turned around.") },
    ]; } },
  { key: "storm", title: "A storm on the sun", text: (s) => `In a few hours the sky over ${s.homeName} will burn green. Your uplink could listen to it, if it survives.`,
    options: (s, e) => { const d = scaled(s, 110, e.at), l = scaled(s, 50, e.at); return [
      { label: "Listen to it", text: `Two in three: +${d} Data. Otherwise you lose ${l}.`, run: (x, _, ev) => { if (rand(ev.seed) < 2 / 3) { gain(x, { data: d }); return `The storm had a rhythm. +${d} Data.`; } x.stock.data = Math.max(0, x.stock.data - l); return `The uplink burned through. You lost ${l} Data.`; } },
      { label: "Shut it down", text: "Wait until it is over.", run: nothing("The storm passed. The sky was beautiful.") },
    ]; } },
  { key: "smuggler", title: "A trader without a flag", text: () => "She sells Remnant archives, still warm. She doesn't say where she got them, and she would like you not to mention her to the Combine.", when: met,
    options: (s, e) => { const d = scaled(s, 130, e.at); return [
      { label: "Buy", text: `+${d} Data. The Combine hears everything: −4 trust.`, cost: { metals: scaled(s, 550, e.at) }, run: (x) => { gain(x, { data: d }); trust(x, "combine", -4); return `The archives are real. +${d} Data.`; } },
      { label: "Tell the Combine", text: "They like to know who sells what: +6 trust.", run: (x) => { trust(x, "combine", 6); return "The Combine thanked you. The trader will not be back."; } },
      { label: "Not today", text: "She was never here.", run: nothing("She shrugged, and was gone.") },
    ]; } },
  { key: "dig", title: "Something under the ground", text: (s, e) => `The crew on ${place(s, e)} hit a wall, two kilometres down. It is smooth, and it hums.`, when: (s) => activeColonies(s).length > 0,
    options: (s, e) => { const d = scaled(s, 150, e.at); return [
      { label: "Open it", text: `+${d} Data, but the hum carries far: Heat +2.`, run: (x, at) => { gain(x, { data: d }); addHeat(x, at, 2); return `Behind the wall was a library. +${d} Data. Somewhere, a Remnant relay woke up.`; } },
      { label: "Let the Drift look", text: "It is theirs to remember: +7 trust.", why: (x) => (met(x) ? null : "You know no Drift yet."), run: (x) => { trust(x, "drift", 7); return "The Drift sent an old woman with a lamp. She stayed for hours, and left smiling."; } },
      { label: "Close the shaft", text: "Some walls are there for a reason.", run: nothing("The shaft is closed. At night you can still hear it, a little.") },
    ]; } },
  { key: "duel", title: "A challenge from the Clans", text: () => "A young Korr captain says your pilots fight like clerks, and wants to prove it. Five against five, in front of everyone.", when: met,
    options: () => [
      { label: "Accept", text: "Three in five: +12 trust with the Clans. Otherwise you lose 3 escorts, and still +3 trust for showing up.", ships: 5, run: (x, _, ev) => { if (rand(ev.seed) < 0.6) { trust(x, "clans", 12); return "Your pilots won. The captain bought the drinks. Clans trust +12."; } x.ships.escort -= 3; trust(x, "clans", 3); return "Your pilots lost, and three escorts with it. The Clans cheered for both sides."; } },
      { label: "Decline politely", text: "You have a war to prepare for.", run: nothing("The captain laughed, and let it go.") },
    ] },
  { key: "probe", title: "A Remnant probe in your nets", text: () => "It was mapping your base. It still thinks nobody has seen it.",
    options: (s, e) => { const d = scaled(s, 80, e.at); return [
      { label: "Take it apart", text: `+${d} Data. They will miss it: Heat +1.`, run: (x, at) => { gain(x, { data: d }); addHeat(x, at, 1); return `Your lab took the probe apart. +${d} Data.`; } },
      { label: "Feed it lies", text: "It reports an empty, boring moon: Heat −2.", cost: { data: Math.round(d * 0.6) }, run: (x, at) => { coolTo(x, at); x.heat = Math.max(0, x.heat - 2); return "The probe flew home with a very dull story. Heat −2."; } },
      { label: "Let it go", text: "It has seen nothing important.", run: nothing("The probe blinked, and left.") },
    ]; } },
  { key: "strike", title: "The crews put down their tools", text: (s, e) => `On ${place(s, e)} nobody works today. They want better air, and somebody who listens.`, when: (s) => activeColonies(s).length > 1,
    options: (s, e) => { const m = scaled(s, 350, e.at), l = Math.round(m / 3); return [
      { label: "Give them what they ask", text: "The colony's next level is finished at once, and the Combine hears you treat people well: +4 trust.", cost: { metals: m }, run: (x, at, ev) => { trust(x, "combine", 4); const j = x.colonies[ev.coord!]?.queue[0]; if (j) j.finishesAt = Math.max(j.startedAt, at); return j ? "They finished the job the same evening." : "They went back to work, whistling."; } },
      { label: "Order them back", text: `Free, but word spreads: −5 trust with the Combine and the Drift.`, run: (x) => { trust(x, "combine", -5); trust(x, "drift", -5); return "They went back to work. Nobody whistled."; } },
      { label: "Wait it out", text: `They come back by themselves. You lose ${l} Metals.`, run: (x) => { x.stock.metals = Math.max(0, x.stock.metals - l); return `After two days they came back. You lost ${l} Metals.`; } },
    ]; } },
  { key: "mines", title: "An old minefield", text: () => "Somebody laid it a century ago, across the busiest lane in the sector. Traders fly around it. It costs them a day.", when: met,
    options: (s, e) => { const m = scaled(s, 600, e.at); return [
      { label: "Clear it", text: `Two escorts won't come back. +${m} Metals in salvage and +5 trust with the Combine.`, ships: 2, run: (x) => { x.ships.escort -= 2; gain(x, { metals: m }); trust(x, "combine", 5); return `The lane is open again. +${m} Metals, and two empty chairs at dinner.`; } },
      { label: "Chart it for the Drift", text: "They like to know what others fly around: +5 trust.", run: (x) => { trust(x, "drift", 5); return "The Drift added your chart to theirs."; } },
      { label: "Fly around it", text: "Like everybody else.", run: nothing("The mines are still there.") },
    ]; } },
  { key: "veterans", title: "Tired pilots", text: (s, e) => `Four of your best crews ask to stop flying. They would like a garden on ${place(s, e)}, and they would defend it.`, when: (s) => activeColonies(s).some((c) => c.bulwark < MAX_BULWARK),
    options: () => [
      { label: "Let them settle", text: "You give up 4 escorts. The Bulwark there goes up a level.", ships: 4, run: (x, _, ev) => { x.ships.escort -= 4; const c = x.colonies[ev.coord!]; if (c && c.bulwark < MAX_BULWARK && !c.queue.some((j) => j.work === "bulwark")) { c.bulwark++; return `They hung up their helmets. The Bulwark of ${place(x, ev)} is now level ${c.bulwark}.`; } trust(x, "combine", 4); return "They hung up their helmets. The Combine sent seeds: +4 trust."; } },
      { label: "Ask them to stay", text: "You need every pilot.", run: nothing("They nodded, and went back to their ships.") },
    ] },
  { key: "festival", title: "The night of lamps", text: () => "Once a year the Drift light a lamp for every ship that never came home. This year they ask you for the names of yours.", when: met,
    options: (s, e) => [
      { label: "Send every name", text: "It takes the archive a day. The Drift will remember: +8 trust.", cost: { data: scaled(s, 50, e.at) }, run: (x) => { trust(x, "drift", 8); return "They read the names aloud, all of them. Drift trust +8."; } },
      { label: "Light one lamp", text: "A small gesture.", run: (x) => { trust(x, "drift", 1); return "One lamp burned at your base until morning."; } },
    ] },
];

// ---------- quarrels (1.3) ----------

const REASONS = ["a convoy that never arrived", "who may mine the ring of a dead world", "an old grave, and who is buried in it", "a price that changed overnight", "a pilot who switched sides"];
const QUARREL: EventDef = {
  key: "quarrel", title: "Two neighbours, one quarrel",
  text: (s, e) => `${Name(e.pair![0])} and ${theName(e.pair![1])} are about to fight over ${REASONS[Math.floor(rand(e.seed) * REASONS.length)]}. Both ask what you think.`,
  options: (s, e) => {
    const pair = e.pair!, cost = { metals: scaled(s, 350, e.at) };
    const back = (id: FactionId): Option => ({
      label: `Back ${theName(id)}`, text: `They will win. +9 trust with them, −12 with ${theName(theOther(id, pair))}.`, cost,
      why: (x) => (isBetrayed(x, id) ? "They want nothing from you." : null),
      run: (x, at) => { trust(x, id, 9); trust(x, theOther(id, pair), -12); x.world!.quarrel = { pair, side: id, until: at + QUARREL_H * H }; return `Your supplies are on their way to ${theName(id)}.`; },
    });
    return [
      back(pair[0]), back(pair[1]),
      { label: "Bring them to one table", text: "No fight. +4 trust with both.", cost: { data: scaled(s, 90, e.at) }, why: (x) => (pair.some((id) => trustOf(x, id) < 0) ? "Both must trust you at least a little (0 or more)." : null), run: (x) => { for (const id of pair) trust(x, id, 4); return "They talked until morning, and signed something. Nobody fires a shot."; } },
      { label: "Stay out of it", text: "They settle it themselves. One of them may lose a planet.", run: (x, at) => { x.world!.quarrel = { pair, side: null, until: at + QUARREL_H * H }; return "You kept out of it. They are arming."; } },
    ];
  },
};

/** The fight is over. Nobody ever loses their last world. */
export function endQuarrel(s: FSave, at: number) {
  const q = s.world!.quarrel!, w = s.factions!;
  s.world!.quarrel = null;
  const strength = (id: FactionId) => w.of[id].planets.length + (id === "clans" ? 1.5 : 0.5) + rand(s.seed + s.world!.events * 317 + id.length) * 2;
  const win = q.side ?? (strength(q.pair[0]) >= strength(q.pair[1]) ? q.pair[0] : q.pair[1]), lose = theOther(win, q.pair);
  const lost = w.of[lose].planets.length > 1 ? w.of[lose].planets.at(-1)! : null;
  if (lose === "drift") {
    addLog(s, "faction", `${Name(win)} chased the Drift away. They packed their camp in an hour, as always.`, at);
    w.camp = w.camp > 4 ? 3 : 6;
  } else if (!lost) addLog(s, "faction", `${Name(win)} won the quarrel, but left ${theName(lose)} their last world.`, at);
  else {
    w.of[lose].planets.pop();
    s.stats.factionLost = { ...s.stats.factionLost, [lose]: (s.stats.factionLost?.[lose] ?? 0) + 1 };
    if (win !== "drift") w.of[win].planets.push(lost);
    addLog(s, "faction", `${Name(win)} won the quarrel. ${planetAt(s.seed, lost)!.name} ${win === "drift" ? `was left empty by ${theName(lose)}` : `changed hands: ${theName(lose)} had to leave`}.`, at, { kind: "quarrel", place: planetAt(s.seed, lost)!.name });
  }
}

// ---------- the damaged scout (Plan 6, 2.2) ----------

/** Where the scout flies home to: the closest Remnant world. */
const scoutHome = (s: FSave) => worlds(s).find((p) => p.system > 1 && p.owner === "remnant" && !s.colonies[p.coord] && !othersAt(s, p.coord))?.coord;
const SCOUT: EventDef = {
  key: "scout", title: "A damaged scout",
  text: (s) => `It came out of the fog with one engine burning, and it is drifting towards ${s.homeName}. No markings you know. Its eye keeps turning to your lights. In a day it will have repaired itself.`,
  options: () => [
    { label: "Shoot it down", text: "+300 Metals and +80 Data from the wreck. Somebody will miss it: a search party comes for your base within a day.", run: (x, at) => { gain(x, { metals: 300, data: 80 }); x.story!.scout = "shot"; x.story!.huntAt = at + HUNT_H * H; return "The scout broke up over your base. For a moment every channel was silent. Then something, far away, began to call its number."; } },
    { label: "Let it go, and follow", text: "You learn which world it calls home. They learn where you live: Heat +2.", run: (x, at) => { const c = scoutHome(x); x.story!.scout = "followed"; if (c) x.intel[c] = { ...x.intel[c], ...fullIntel(x, c, at, "the scout you followed") }; addHeat(x, at, 2); return c ? `The scout limped home to ${planetAt(x.seed, c)!.name} (${c}). Now you know that world, and it knows yours.` : "The scout vanished into the fog."; } },
    { label: "Turn off every light", text: "You hide until it is gone. Nothing won, nobody warned.", run: (x) => { x.story!.scout = "hid"; return "The base went dark for a night. The scout blinked twice, and drifted on."; } },
  ],
};
export function raiseScout(s: FSave, at: number) {
  s.story!.scoutAt = undefined;
  s.world!.event = { key: SCOUT.key, at, until: at + EVENT_WAIT_H * H, seed: s.seed };
  addLog(s, "event", "A damaged ship is drifting towards your base. It isn't one of yours.", at);
}

// ---------- the schedule ----------

export const eventDef = (key: string) => (key === QUARREL.key ? QUARREL : key === SCOUT.key ? SCOUT : EVENTS.find((e) => e.key === key)!);
export const eventOptions = (s: FSave, e: WorldEvent) => eventDef(e.key).options(s, e);

/** Why you can't pick an option now, or null. */
export function optionBlocked(s: FSave, o: Option): string | null {
  const why = o.why?.(s);
  if (why) return why;
  if (o.cost && !canPay(s.stock, o.cost)) return "You can't pay for this now.";
  return o.ships && s.ships.escort < o.ships ? `Needs ${o.ships} escorts at home.` : null;
}

export function raiseEvent(s: FSave, at: number) {
  const w = s.world!, n = ++w.events, seed = s.seed + n * 1213, r = (k: number) => rand(seed + k * 89);
  const [lo, hi] = EVENT_EVERY_H;
  w.nextEventAt = at + Math.round(lo + r(1) * (hi - lo)) * H;
  // Every third event is a quarrel, once you know them.
  const loyal = FACTIONS.map((f) => f.id);
  if (s.factions && n % 3 === 0 && !w.quarrel) {
    const skip = Math.floor(r(2) * 3), pair = loyal.filter((_, i) => i !== skip) as [FactionId, FactionId];
    w.event = { key: QUARREL.key, at, until: at + EVENT_WAIT_H * H, pair, seed };
  } else {
    const open = EVENTS.filter((e) => !w.had.includes(e.key) && (e.when?.(s) ?? true));
    const def = open[Math.floor(r(3) * open.length)];
    if (!def) return;
    const cols = activeColonies(s).filter((c) => def.key !== "veterans" || c.bulwark < MAX_BULWARK);
    w.had.push(def.key);
    w.event = { key: def.key, at, until: at + EVENT_WAIT_H * H, coord: ["dig", "strike", "veterans"].includes(def.key) ? cols[Math.floor(r(4) * cols.length)]?.coord : undefined, seed };
  }
  addLog(s, "event", `${eventDef(w.event.key).title}. You have ${EVENT_WAIT_H} h to decide.`, at);
}

function settle(s: FSave, o: Option, at: number) {
  const e = s.world!.event!;
  s.world!.event = null;
  coolTo(s, at);
  if (o.cost) s.stock = pay(s.stock, o.cost);
  addLog(s, "event", o.run(s, at, e), at);
}
/** No answer: the last option, which is always safe and free. */
export const letItPass = (s: FSave, at: number) => settle(s, eventOptions(s, s.world!.event!).at(-1)!, at);

export function answerEvent(save: FSave, pick: number, now: number): FSave {
  const s = advance(save, now), e = s.world?.event;
  if (!e) throw new GameError("That moment has passed.");
  const o = eventOptions(s, e)[pick];
  if (!o) throw new GameError("Unknown choice.");
  const why = optionBlocked(s, o);
  if (why) throw new GameError(why);
  settle(s, o, now);
  return s;
}
