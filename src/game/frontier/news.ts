// Sector news (Plan 6, 7.2): a small paper every morning, about what really happened the day before. Three reporters
// take turns, and each has an opinion. Nothing here changes the game, and it is computed when you open it.

import { rand } from "../rand";
import { nameOfSystem, systemOf } from "./colonies";
import type { FSave } from "./engine";
import { factionDef, type FactionId } from "./factions";
import { FIND_TITLE } from "./finds";
import { ACTS, dayNumber } from "./season";
import { planetAt } from "./sector";

const DAY = 86_400_000;
export interface Reporter { id: FactionId; name: string; paper: string; motto: string }
/** Each writes for their own people, and it shows. */
export const REPORTERS: Reporter[] = [
  { id: "combine", name: "Ottoline Pryce", paper: "The Tessari Ledger", motto: "All the news that pays" },
  { id: "clans", name: "Bram Korrigan", paper: "The Korr Horn", motto: "Louder than the truth, and nearly as good" },
  { id: "drift", name: "Quiet Ines", paper: "The Drift Letter", motto: "Read it, burn it, keep the ash" },
];
export type StoryKind = "won" | "lost" | "claimed" | "fell" | "raidHeld" | "raidHit" | "caught" | "find" | "settled" | "neighbour" | "blockade" | "forge" | "foiled" | "quarrel" | "quiet";
export interface Story { kind: StoryKind; n: number; place: string; at: number; weight: number; detail?: string }
export interface Issue { day: number; reporter: Reporter; lead: { kind: StoryKind; head: string; body: string }; short: { head: string; body: string }[]; ad: string; weather: string }

const WEIGHT: Record<StoryKind, number> = { fell: 9, raidHit: 8, claimed: 7, caught: 6, raidHeld: 5, find: 5, won: 4, lost: 4, settled: 3, neighbour: 6, blockade: 6, forge: 5, foiled: 6, quarrel: 3, quiet: 0 };

/** What happened between two moments, counted per kind, the biggest news first. */
export function storiesOf(s: FSave, from: number, to: number): Story[] {
  const seen = new Map<StoryKind, Story>();
  const add = (kind: StoryKind, place: string, at: number, detail?: string) => { const x = seen.get(kind); if (!x) seen.set(kind, { kind, n: 1, place, at, weight: WEIGHT[kind], detail }); else { x.n++; if (at > x.at) Object.assign(x, { place, at, detail }); } };
  const inside = (at: number) => at >= from && at < to, name = (c?: string) => (c ? planetAt(s.seed, c)?.name ?? c : s.homeName);
  for (const r of s.reports) {
    if (!inside(r.at)) continue;
    if (r.kind === "colony" && r.won) add("claimed", name(r.coord), r.at);
    else if (r.kind === "raid") add(r.won ? "raidHeld" : r.coord ? "fell" : "raidHit", name(r.coord), r.at);
    else if (r.kind === "battle" && !r.coord && r.won) add("caught", "the open lanes", r.at);
    else if (r.kind === "battle" && r.coord && r.rounds?.length) add(r.won ? "won" : "lost", name(r.coord), r.at);
  }
  for (const l of s.log) if (l.news && inside(l.at)) add(l.news.kind, l.news.place, l.at);
  for (const [n, f] of Object.entries(s.finds ?? {})) if (inside(f.at)) add("find", nameOfSystem(s, Number(n)), f.at, FIND_TITLE[f.kind].toLowerCase());
  for (const [c, at] of Object.entries(s.world?.front.taken ?? {})) if (inside(at)) add("settled", nameOfSystem(s, systemOf(c)), at);
  return [...seen.values()].sort((a, b) => b.weight - a.weight || b.at - a.at);
}

type Line = [head: string, body: string];
/** {p} place, {n} how often, {c} you, {h} your base, {d} a detail. */
const LINES: Record<FactionId, Record<StoryKind, Line[]>> = {
  combine: {
    won: [["{p} changes hands, prices steady", "Commander {c} won at {p}. Our analysts call it a hostile takeover, and mean that as praise."], ["Remnant writes off {p}", "The guns at {p} are scrap. Scrap was up two points by the evening."], ["A good day for salvage", "{n} won by {h} in a single day. The Ledger recommends holding."]],
    lost: [["Costly day at {p}", "The attack on {p} failed. Ships are an investment, commander. This one did not mature."], ["{p} stays closed for business", "Commander {c} knocked. {p} did not open. The knocking was expensive."]],
    claimed: [["New market: {p}", "{h} raised its flag on {p}. We have already sent a brochure."], ["{p} under new management", "Settlers landed at {p} this week. Demand for windows is expected to triple."], ["Property in {p} doubles overnight", "It was worth nothing on Monday. Congratulations to everybody involved."]],
    fell: [["{p} lost, claims pending", "The Remnant holds {p}. Our insurers would like to point out clause nine."], ["Remnant forecloses on {p}", "The colony at {p} is occupied. Its deliveries are late, and will stay late."]],
    raidHeld: [["Raid ends in heavy losses for raiders", "They came to {p} for free goods and paid full price."], ["{p} open as usual", "A raid was turned away at {p}. The shop on the corner closed for eleven minutes."]],
    raidHit: [["Stock missing at {h}", "Raiders helped themselves. The Ledger counts it as an unscheduled discount."], ["{h} robbed", "The door was open, sources say. The door has been spoken to."]],
    caught: [["Raid never delivered", "Commander {c} met the raid halfway. We admire anybody who cuts out the middleman."], ["Interception saves thousands", "Somebody finally did the sums: meeting them out there is cheaper."]],
    find: [["Curious asset near {p}", "Commander {c} looked into a signal near {p}: {d}. Valuation to follow."], ["Unlisted property found at {p}", "Our correspondent reports: {d}. Ownership is unclear, which is our favourite kind."]],
    settled: [["Remnant expands to {p}", "They settled a free world at {p}. Nobody had bid on it. Let that be a lesson."], ["Fewer free worlds, higher prices", "Another one went to the Remnant, at {p}. Buy now."]],
    neighbour: [["{p} taken from its people", "The Remnant holds {p}. Rents are frozen, along with everything else."], ["A neighbour loses {p}", "Nobody came to help. The Ledger notes that help would have been cheaper."]],
    blockade: [["No deliveries to {p}", "Remnant ships block every lane. Prices for lamp oil are what you would expect."], ["{p} cut off", "Traders are asked to wait. Traders are asking for how long."]],
    forge: [["Remnant opens factory at {p}", "Good news for the steel market. Bad news for everybody it is aimed at."], ["{p} goes into production", "A war foundry is running there. We advise readers not to invest."]],
    foiled: [["Remnant project at {p} cancelled", "Commander {c} closed it down in an afternoon. No refunds were given."], ["Plans at {p} fall through", "Months of preparation, gone. As professionals, we winced. Then we cheered."]],
    quarrel: [["Dispute over {p} settled", "Two peoples disagreed on who owns it. One of them does now."], ["{p} changes owner after quarrel", "Both sides call it a victory. The invoices disagree."]],
    quiet: [["Nothing happens, at great expense", "A full day without a shot. Three committees have been formed to find out why."], ["Quiet day on the lanes", "Freight arrived on time. We print this because it has not happened before."]],
  },
  clans: {
    won: [["{p}! {p}! {p}!", "Commander {c} hit them at {p} and they broke like cheap plates. We heard it from here."], ["They ran at {p}", "Drones do not run, our expert says. Our expert was not there. They RAN."], ["A fight worth the fuel", "{n} won in one day by {h}. There is a chair at our fire with that name on it."]],
    lost: [["Glorious disaster at {p}", "It did not work. But did you SEE it? Go again, commander, and bring more."], ["{p} still has teeth", "They bit {c} at {p}. Good. A sector without teeth is a soup."]],
    claimed: [["{p} is taken. Properly", "A flag on {p}, boots on the ground, somebody already arguing about a fence. That is how you do it."], ["Room for one more at {p}", "{h} moved in. The Clans sent a goat. It is a great honour. Feed it."]],
    fell: [["{p} bleeds", "They took {p}. We are not writing jokes today. We are writing a list."], ["Who sleeps while {p} burns?", "The Remnant sits in {p} with its feet on the table. Go and get it back."]],
    raidHeld: [["They came to {p}. They stayed. In pieces", "A raid broke on {p}. Songs are being written. Most of them rhyme."], ["{p}: one. Raiders: none", "Held to the last gun. The last gun is fine, thank you."]],
    raidHit: [["Thieves at {h}!", "They got in and got away. Next time, commander, stand IN the door."], ["{h} loses stock, keeps temper", "We would not have kept the temper."]],
    caught: [["Ambush! Beautiful ambush!", "Commander {c} waited in the dark and the raid flew straight into it. My mother cried."], ["The raid that never arrived", "Caught between the stars. This is the best news since the last time."]],
    find: [["Strange thing at {p}", "{c} went to look, because {c} is not a coward. It was this: {d}."], ["What was humming at {p}", "Now we know: {d}. We had a bet on. Nobody won."]],
    settled: [["They crawl closer", "A free world at {p} is theirs now, because nobody was standing on it. STAND ON THINGS."], ["{p}: empty yesterday, Remnant today", "They file the dirt in alphabetical order. It is disgusting."]],
    neighbour: [["They took {p}, and we all watched", "Somewhere a family is walking. Somebody will answer for {p}."], ["Shame at {p}", "The Remnant walked in. Nobody stood in the way. Not even us. Write that down."]],
    blockade: [["Ring around {p}", "They sit on every lane and think it is a wall. It is a row of targets."], ["{p} is shut in", "Somebody find where they gather, and be rude to them."]],
    forge: [["Hammers at {p}", "A foundry! They build raids there like bread. Burn the bakery."], ["{p} is on fire, on purpose", "That glow is a war foundry. Every raid gets bigger until somebody goes there."]],
    foiled: [["Their big plan at {p}: kindling", "{c} kicked the table over while they were still drawing the map. HA!"], ["{p}: they gathered, we laughed", "A whole fleet, all lined up, all in one place. Thank you, commander."]],
    quarrel: [["A proper quarrel over {p}", "There was shouting, there was shooting, and there is a new flag. That is politics."], ["{p} won by the louder side", "As it should be."]],
    quiet: [["Nobody fought. Shameful", "A whole day. Not one shot. My grandmother threw a shoe, just to keep the numbers up."], ["Peace breaks out, briefly", "It will pass."]],
  },
  drift: {
    won: [["The lights over {p} went out", "Somebody from {h} did that. The ones who live nearby slept well, and then felt strange about it."], ["{p}, after the noise", "Commander {c} won there. The dust is very beautiful this time of year."], ["Fewer eyes on the sector", "{p} no longer watches anybody. We noticed at once."]],
    lost: [["Some did not come back from {p}", "We lit a lamp for each. If you look out of the left side, you can see them."], ["{p} keeps its secrets", "The ships of {c} asked, loudly. Perhaps next time quietly."]],
    claimed: [["Somebody lives on {p} now", "There is a window with a light in it. We changed our route, to pass by."], ["{p} has a name again", "People from {h} say it when they come home. That is how a name works."]],
    fell: [["No answer from {p}", "We called three times. Then somebody answered who should not have."], ["{p} went quiet", "The Remnant is there. We carry eleven letters that can't be delivered."]],
    raidHeld: [["They turned around at {p}", "We watched it pass twice. The second time it was much smaller."], ["{p} still answers", "The voice was tired. It asked about the weather."]],
    raidHit: [["Something was taken from {h}", "Not the important things. They never know which those are."], ["The night they came to {h}", "They took what was stacked. They left what was loved."]],
    caught: [["A raid was lost between stars", "It is hard to lose something so large. Commander {c} managed."], ["Nobody arrived", "We waited for the raid with everyone else. It was a good evening, in the end."]],
    find: [["What was waiting near {p}", "We knew, a little. Now you do too: {d}."], ["The signal near {p} has stopped", "It was this: {d}. We will miss it on the night watch."]],
    settled: [["One free world fewer", "Near {p}. We used to stop there for the silence."], ["They moved in at {p}", "They have already numbered the hills."]],
    neighbour: [["The people of {p} are travelling now", "The Remnant took their world. We made room between the crates."], ["{p}, seen from the last ship out", "They left the lamps on, so it would look like home for a while."]],
    blockade: [["Nothing goes to {p}", "There are ships on every lane. We know another way, but it takes nine years."], ["{p} is waiting", "You can hear them on the radio, reading old letters to each other."]],
    forge: [["A new light at {p}", "It never goes out. We would like it to go out."], ["{p} hums at night", "It is a foundry. We changed our route again."]],
    foiled: [["They had gathered at {p}", "Now they have not. The lanes felt wider all day."], ["Something did not happen", "It would have started at {p}. Commander {c} was there first. Few will ever know."]],
    quarrel: [["{p} has other neighbours now", "They fought over it. The planet did not seem to notice."], ["After the quarrel at {p}", "One side unpacks, one side packs. We carry things for both."]],
    quiet: [["Nothing to report", "It took us all day to write that. Enjoy it."], ["A long evening", "No shots. Somebody on the lanes was singing, and nobody asked them to stop."]],
  },
};
const ADS = [
  "Lost: one lander, sentimental value. Answers to nothing.", "For sale: Remnant turret, never pointed at owner.", "Wanted: navigator who believes in maps.", "Learn to fly in nine days. Learn to land in twelve.",
  "Room to let on a hollow moon. No windows, so no draughts.", "Will trade two goats for one working compass.", "To whoever keeps repainting buoy 14: we like it.", "Found: a glove, in orbit. Still warm. Please explain.",
  "Choir seeks bass voices. Vacuum experience preferred.", "Second-hand shield generator. Some holes.", "Archivist wanted. No questions. That is the whole job.", "Apology to the crew of the Marigold: it was a joke, and it was a lot of paint.",
  "Free to a good home: eleven drones, slightly converted.", "Ask Aunt Sable. This week: how to tell a friend their ship is ugly.",
];
const WEATHER = ["Solar wind from the core, light. Good flying.", "Dust between the lanes. Wipe your sensors.", "Clear and very cold. It is space.", "Magnetic showers in the evening. Hold on to your cutlery.", "Some fog near the edge. Nobody knows whose.", "Still. Too still, says our man, who says that daily."];

const pick = <T,>(list: T[], seed: number) => list[Math.floor(rand(seed) * list.length)];
/** This morning's paper: about yesterday. Null on the first day. */
export function newsToday(s: FSave, now: number): Issue | null {
  const day = Math.min(28, Math.floor((now - s.createdAt) / DAY));
  if (day < 1) return null;
  const from = s.createdAt + (day - 1) * DAY, seed = s.seed + day * 1009, reporter = REPORTERS[(Math.floor(rand(s.seed + 77) * 3) + day) % 3];
  const stories = storiesOf(s, from, from + DAY), list = stories.length ? stories : [{ kind: "quiet", n: 1, place: s.homeName, at: from, weight: 0 } as Story];
  const write = (x: Story, i: number) => {
    const [head, body] = pick(LINES[reporter.id][x.kind], seed + i * 17 + 3);
    const fill = (t: string) => t.replaceAll("{p}", x.place).replaceAll("{c}", s.alias).replaceAll("{h}", s.homeName).replaceAll("{d}", x.detail ?? "").replaceAll("{n}", x.n === 1 ? "One fight" : `${x.n} fights`).replace(/^./, (c) => c.toUpperCase());
    return { kind: x.kind, head: fill(head), body: fill(body) };
  };
  const [lead, ...rest] = list.slice(0, 4).map(write), short: Issue["short"] = rest.map(({ head, body }) => ({ head, body })), act = ACTS.find((a) => a.from === day);
  if (act) short.unshift({ head: `The sector enters "${act.name}"`, body: `${act.they} ${factionDef(reporter.id).name} readers are advised to keep a bag packed.` });
  return { day: dayNumber(s, now), reporter, lead, short, ad: pick(ADS, seed + 5), weather: pick(WEATHER, seed + 6) };
}
export const newsUnread = (s: FSave, now: number) => { const x = newsToday(s, now); return !!x && (s.newsRead ?? 0) < x.day; };
export const readNews = (s: FSave, day: number): FSave => ({ ...s, newsRead: Math.max(s.newsRead ?? 0, day) });
export const countLines = () => Object.values(LINES).reduce((a, r) => a + Object.values(r).reduce((b, l) => b + l.length, 0), 0);
