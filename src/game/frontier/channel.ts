// The open channel (Plan 7, 4.4): peoples, generals and the Curator talk to each other all day. Every line comes from what
// really goes on. Some of it is gossip, some of it is a lie, and now and then there is something in it for you. You
// answer with fixed lines. No service, no cost: the same save always hears the same talk.

import { rand } from "../rand";
import { nameOfSystem, systemOf } from "./colonies";
import { GameError, addHeat, addLog, advance, coolTo, theName, type FSave } from "./engine";
import { FACTIONS, isBetrayed, shiftTrust, type FactionId } from "./factions";
import { GENERALS, type GeneralId } from "./generals";
import { SHIFTS, featureAt, featureKnown } from "./kinds";
import { FULL_STOCK, fullness, moodHint, moodWave } from "./lords";
import { endWar, lifeOf, warOfFactions } from "./neighbours";
import { learnPlan } from "./plans";
import { alive, rankOf, rivalDef, rivalsOf, type RivalId } from "./rivals";
import { planetAt, sector } from "./sector";
import { sightAt } from "./fog";

const H = 3_600_000;
export type Voice = FactionId | GeneralId | RivalId | "curator" | "you";
export interface Line { at: number; who: Voice; text: string }
/** Something you can answer. `truth` is only shown once you ask. */
export interface Topic { key: string; until: number; about?: string; who: Voice; truth?: boolean; n: number }
export interface Channel { lines: Line[]; topic: Topic | null; nextAt: number; count: number; unread: number; had: string[]; /** scripts already played, by their opening words */ past?: string[] }
export const MAX_LINES = 60;
export const TALK_H: [number, number] = [7, 13];
const NAMES: Record<Exclude<Voice, "you">, string> = { combine: "Ilse Tessar", clans: "Dagna Korr", drift: "Old Sem", curator: "The Curator", hammer: "Marshal Oda Vann", thief: "Captain Sil Toller", mason: "Archivist Keel", hale: "Corvin Hale", solenne: "Yara Solenne", rask: "Nox Rask" };
export const voiceName = (s: FSave, v: Voice) => (v === "you" ? s.alias : NAMES[v]);
export const newChannel = (at: number): Channel => ({ lines: [], topic: null, nextAt: at, count: 0, unread: 0, had: [], past: [] });

type R = (k: number) => number;
export interface Reply { label: string; text: string; cost?: { data?: number; metals?: number }; run: (s: FSave, at: number, t: Topic) => Omit<Line, "at">[] }
interface Talk { key: string; /** how much it fits now, 0 when it doesn't */ when: (s: FSave) => number; make: (s: FSave, r: R) => { lines: [Voice, string][]; about?: string; truth?: boolean }; replies?: (s: FSave, t: Topic) => Reply[] }

const pick = <T,>(l: T[], r: number) => l[Math.floor(r * l.length)] as T;
const trust = (s: FSave, id: FactionId, n: number) => shiftTrust(s, id, n);
const name = (s: FSave, c: string) => planetAt(s.seed, c)!.name;
const heat = (s: FSave, at: number, n: number) => { coolTo(s, at); s.heat = Math.max(0, s.heat + n); };
const say = (who: Voice, text: string) => ({ who, text });
const flying = (s: FSave) => GENERALS.filter((g) => { const l = s.world?.lords?.[g.id]; return l && !l.goneUntil && !l.raid; });

const TALKS: Talk[] = [
  { key: "sighting", when: (s) => (flying(s).some((g) => sightAt(s, s.world!.lords![g.id]!.coord) !== "open") ? 3 : 0),
    make: (s, r) => {
      const g = pick(flying(s).filter((x) => sightAt(s, s.world!.lords![x.id]!.coord) !== "open"), r(1)), truth = r(2) < 0.7, sys = systemOf(s.world!.lords![g.id]!.coord), said = truth ? sys : 2 + ((sys + Math.floor(r(3) * 5)) % 7), who = r(4) < 0.6 ? "drift" as const : "combine" as const;
      return { lines: [[who, who === "drift" ? `Saw a big fleet near system ${said}. Flags of ${g.name}. We kept our lamps off.` : `One of my captains had to turn back near system ${said}. He says it was ${g.name}. He also says it was not his fault.`], [g.id, g.id === "thief" ? "Flattering, but I have been in bed all week." : g.id === "hammer" ? "This is a military channel." : "Incorrect. Please stop guessing."]], about: `${g.id}:${said}`, truth };
    },
    replies: (s, t) => [
      { label: "Are you sure?", text: "You hear how much of it is true.", run: (x) => { const [id] = t.about!.split(":") as [GeneralId]; const at = x.world!.lords?.[id]; return [say("you", "Are you sure?"), say(t.who, t.truth ? "I was there. I counted the engines." : `Well. Somebody told somebody. It may have been system ${at ? systemOf(at.coord) : 6}.`)]; } },
      { label: "Thank them", text: "+2 trust.", run: (x) => { trust(x, t.who as FactionId, 2); return [say("you", "Thank you. Fly safely."), say(t.who, "Always do.")]; } },
    ] },
  { key: "plan", when: (s) => (s.world?.plans.some((p) => !p.known) ? 3 : 0),
    make: (s, r) => { const p = s.world!.plans.find((x) => !x.known)!; return { lines: pick<[Voice, string][]>([
      [["drift", "Lots of small ships going the same way tonight. All with their lights off. That is never a party."], ["clans", "Tell us where, old man, and we will bring the music."]],
      [["drift", "The Remnant is moving fuel. Nobody moves that much fuel to stay home."], ["combine", "I sold them nothing. I want that on record."]],
      [["drift", "The birds on our third ship are quiet. They are quiet when the Remnant gathers."], ["mason", "Birds are not a source."], ["drift", "He sounds nervous, doesn't he?"]],
      [["drift", "Somebody is stacking ships in the dark again. I can hear them bump."], ["hammer", "Maintain radio silence. That includes you, old man."]],
    ], r(1)), about: p.staging }; },
    replies: () => [
      { label: "Where are they going?", text: "They show you where the Remnant gathers.", cost: { data: 45 }, run: (x, at) => { learnPlan(x, at, "Old Sem drew it on your map"); return [say("you", "Where are they going?"), say("drift", "I'll send you the drawing. Mind the coffee stain, that is not a planet.")]; } },
      { label: "Not my problem", text: "Nothing happens.", run: () => [say("you", "Not my problem tonight."), say("drift", "It will be somebody's.")] },
    ] },
  { key: "stock", when: (s) => (fullness(s) >= FULL_STOCK && s.world?.lords?.thief && !s.world.lords.thief.goneUntil ? 4 : 0),
    make: (s, r) => ({ lines: pick<[Voice, string][]>([
      [["thief", `What a beautiful storage you have on ${s.homeName}. So full. Aren't you afraid it will tip over?`]],
      [["thief", `Question for ${s.alias}. When you stack it that high, do you count it from the top or from the bottom?`]],
      [["combine", `Prices dip. ${s.homeName} is sitting on a mountain of it.`], ["thief", "A mountain, you say. I do love the outdoors."]],
      [["thief", `I dreamt about ${s.homeName} last night. There was no room to walk between the crates.`]],
    ], r(1)) }),
    replies: () => [
      { label: "Come and get it", text: "Heat +1. The Clans love it: +4 trust.", run: (x, at) => { addHeat(x, at, 1); trust(x, "clans", 4); return [say("you", "Come and get it."), say("thief", "Oh, I like you."), say("clans", "HA.")]; } },
      { label: "It's all sand", text: "Three in five he believes you: Heat −1. Otherwise Heat +1.", run: (x, at, t) => { const ok = rand(x.seed + t.n * 37) < 0.6; if (ok) heat(x, at, -1); else addHeat(x, at, 1); return [say("you", "It's all sand. We had a delivery problem."), say("thief", ok ? "Sand. How sad. Forget I asked." : "Then you won't mind if I come and look.")]; } },
    ] },
  { key: "war", when: (s) => (warOfFactions(s) ? 6 : 0),
    make: (s, r) => { const [a, b] = warOfFactions(s)!.pair; return { lines: [[a, pick(["They shot first. We have it on paper.", "You all heard what they called my mother.", "We did not want this. We are winning it, but we did not want it."], r(1))], [b, pick(["Your paper is as good as your word.", "It was a compliment.", "Winning? We can see your engines smoke from here."], r(2))]], about: `${a}:${b}` }; },
    replies: (s, t) => { const [a, b] = t.about!.split(":") as [FactionId, FactionId]; return [
      { label: "Stop this. I will pay for the damage", text: "Peace at once, and +5 trust with both.", cost: { metals: 800, data: 60 }, run: (x, at) => { if (x.factions?.war) endWar(x, at, true); trust(x, a, 5); trust(x, b, 5); return [say("you", "Stop this. Send me the bill, both of you."), say(a, "Hm."), say(b, "...Fine. But we keep the flag.")]; } },
      ...[a, b].map((id, i): Reply => ({ label: `Take the side of ${theName(id)}`, text: `+5 trust with them, −6 with ${theName(i ? a : b)}.`, run: (x) => { trust(x, id, 5); trust(x, i ? a : b, -6); const l = lifeOf(x, id); x.factions!.of[id].life = { ...l, strength: Math.min(100, l.strength + 10) }; return [say("you", `I'm with ${theName(id)}.`), say(id, "Noted, and not forgotten."), say(i ? a : b, "Also noted.")]; } })),
    ]; } },
  { key: "hum", when: (s) => (sector(s.seed).some((p) => p.owner !== "home" && !s.intel[p.coord]?.activity && !featureKnown(s, p.coord) && featureAt(s, p.coord) && sightAt(s, p.coord) !== "dark") ? 2 : 0),
    make: (s, r) => { const list = sector(s.seed).filter((p) => p.owner !== "home" && !featureKnown(s, p.coord) && featureAt(s, p.coord) && sightAt(s, p.coord) !== "dark"), p = pick(list, r(1)); return { lines: pick<[Voice, string][]>([
      [["drift", `There is a world at ${p.coord} where the ground does something odd. My grandmother wouldn't land there. She landed everywhere.`], ["mason", "That site is not in the catalogue. Therefore there is nothing there."]],
      [["drift", `My grandmother put a star next to ${p.coord} on her map. She only did that when she had heard something.`], ["thief", "Heard what?"], ["drift", "That's the question."]],
      [["combine", `Anyone been to ${p.coord}? My surveyor came back very quiet, and she talks for a living.`], ["drift", "Grandmother didn't like that place either."]],
    ], r(2)), about: p.coord, truth: true }; },
    replies: () => [
      { label: "What did she hear?", text: "+1 trust with the Drift. An activity scan there will find something.", run: (x, _, t) => { trust(x, "drift", 1); return [say("you", "What did she hear?"), say("drift", `She never said. She only marked ${name(x, t.about!)} with a small star.`)]; } },
    ] },
  { key: "weather", when: (s) => (s.world?.shifts?.length ? 1.5 : 0),
    make: (s, r) => { const x = s.world!.shifts![0], where = sightAt(s, x.coord) === "dark" ? "a world behind the fog" : name(s, x.coord); return { lines: pick<[Voice, string][]>([
      [["combine", `Our insurers have crossed out ${where}. ${SHIFTS[x.id].name}, they say. The premium was lovely while it lasted.`], ["drift", "You can insure weather?"], ["combine", "You can insure anything. You just can't collect."]],
      [["drift", `${SHIFTS[x.id].name} on ${where}. We are passing by at a distance, with hot soup.`], ["clans", "We land in weather like that for fun."], ["drift", "We know. We have fished you out."]],
      [["mason", `Notice: ${SHIFTS[x.id].name.toLowerCase()} on ${where}. The archive was told in advance.`], ["thief", "By whom, the weather?"]],
    ], r(3)) }; } },
  { key: "poor", when: (s) => (s.factions && FACTIONS.some((f) => lifeOf(s, f.id).strength < 40 && !isBetrayed(s, f.id)) ? 3 : 0),
    make: (s) => { const f = FACTIONS.find((x) => lifeOf(s, x.id).strength < 40 && !isBetrayed(s, x.id))!; return { lines: [[f.id, f.id === "clans" ? "We are not asking for help. We are describing a situation in which help would not be refused." : f.id === "combine" ? "Hypothetically: does anybody have a credit line for somebody who usually gives credit lines?" : "It was a hard month. We are sharing the good lamps now."]], about: f.id }; },
    replies: (s, t) => [
      { label: "Send what you can spare", text: "+6 trust, and they get back on their feet sooner.", cost: { metals: 500 }, run: (x) => { const id = t.about as FactionId, l = lifeOf(x, id); trust(x, id, 6); x.factions!.of[id].life = { ...l, strength: Math.min(100, l.strength + 20) }; return [say("you", "Something is on its way. No paperwork."), say(id, id === "clans" ? "We did not ask. We will not forget either." : "That is more than most would do.")]; } },
      { label: "Wish them luck", text: "Free, and worth as much.", run: () => [say("you", "Hang in there."), say(t.who, "Thank you. That is almost something.")] },
    ] },
  { key: "win", when: (s) => (s.stats.wins >= 3 ? 1.5 : 0),
    make: (s, r) => ({ lines: pick<[Voice, string][]>([[["clans", `${s.stats.wins} garrisons, ${s.alias}. I have a nephew who collects things too. Spoons.`], ["hammer", "I would like to meet this commander in the open."], ["clans", "Everyone would, Oda. That is why nobody does."]], [["hammer", `${s.alias}. You break things well. You should have been born on our side.`], ["mason", "Please don't recruit on the open channel."]], [["combine", `The odds on ${s.alias} have changed again. I am not saying in which direction.`], ["clans", "You take bets on this?"], ["combine", "I take bets on you taking bets."]], [["clans", `We drank to ${s.alias} last night. Then to the ships. Then to the table, which broke.`], ["drift", "Was that the noise?"]], [["hammer", `Every report on my desk has ${s.alias} in it. I am running out of desk.`], ["thief", "I could take the desk."]], [["mason", `${s.stats.wins} sites damaged by the same person. We have opened a drawer for ${s.alias}.`], ["clans", "Open a cupboard."]]], r(1)) }),
    replies: () => [
      { label: "I had good people", text: "+2 trust with the Clans and the Drift.", run: (x) => { trust(x, "clans", 2); trust(x, "drift", 2); return [say("you", "I had good people with me."), say("drift", "That is the right answer.")]; } },
      { label: "Who's next?", text: "+4 trust with the Clans, Heat +1.", run: (x, at) => { trust(x, "clans", 4); addHeat(x, at, 1); return [say("you", "Who's next?"), say("hammer", "I am."), say("clans", "I like this channel.")]; } },
    ] },
  { key: "curator", when: (s) => (moodWave(s) ? 1.5 : 0),
    make: (s, r) => ({ lines: [["curator", moodHint(s, 1 + Math.floor(r(1) * moodWave(s)))], ["thief", "Every night, the same. I have asked for another channel."]] }),
    replies: () => [
      { label: "Why do you keep it all?", text: "It answers, and the lab writes it down: +25 Data.", run: (x) => { x.stock.data += 25; return [say("you", "Why do you keep it all?"), say("curator", "Because the last time nobody did, there was nothing left to bury.")]; } },
      { label: "Go to sleep", text: "The Drift laugh: +2 trust.", run: (x) => { trust(x, "drift", 2); return [say("you", "Go to sleep, Curator."), say("curator", "I do not know how. It is on a list.")]; } },
    ] },
  { key: "boast", when: (s) => (alive(s).some((id) => rivalsOf(s)[id]!.last) ? 3 : 0),
    make: (s, r) => { const list = alive(s).filter((id) => rivalsOf(s)[id]!.last), id = pick(list, r(1)), other = alive(s).find((x) => x !== id), last = rivalsOf(s)[id]!.last!.replace(rivalDef(id).name, "I").replace(/^I was/, "I was"); return { lines: [[id, `${last} In case anybody is keeping score.`], ...(other ? [[other, other === "hale" ? "I am always keeping score." : other === "solenne" ? "I sell the scorecards." : "Nice. Did you leave a window open there?"] as [Voice, string]] : [])], about: id }; },
    replies: (_, t) => [
      { label: "Well played", text: "+5 trust with them.", run: (x) => { const r = x.world!.rivals![t.about as RivalId]!; r.trust = Math.min(100, r.trust + 5); return [say("you", "Well played."), say(t.who, "I know. But thank you.")]; } },
      { label: "Enjoy it while it lasts", text: "−6 trust with them. The Clans love it: +3.", run: (x) => { const r = x.world!.rivals![t.about as RivalId]!; r.trust = Math.max(-100, r.trust - 6); trust(x, "clans", 3); return [say("you", "Enjoy it while it lasts."), say(t.who, "Is that a promise?"), say("clans", "It had better be.")]; } },
    ] },
  { key: "rank", when: (s) => (alive(s).length > 1 ? 2 : 0),
    make: (s, r) => { const n = rankOf(s), ids = alive(s), id = pick(ids, r(1)), next = pick(ids.filter((x) => x !== id), r(2)); return { lines: pick<[Voice, string][]>(n === 1 ? [
      [[id, `${s.alias} is ahead. I would like it noted that I started later.`], [next, "You started earlier. I was there."]],
      [["combine", `Betting is closed on ${s.alias}. Too many of you had the same idea.`], [id, "Then open one on second place."]],
      [[id, `Somebody should slow ${s.alias} down a little.`], [next, "Somebody. Not me. But somebody."]],
    ] : [
      [[id, `Where is ${s.alias} these days? I keep looking behind me and there is so much room.`], ["clans", "It is the quiet ones, Commander."]],
      [["combine", `${s.alias} stands ${["first", "second", "third", "fourth"][n - 1]} of ${ids.length + 1}. The odds are lovely, if anybody is brave.`], [next, "I am brave with other people's money."]],
    ], r(3)) }; },
    replies: (s) => [
      { label: "Come and take it", text: "All rivals −4 trust. Heat −1: the Remnant enjoys the show.", run: (x, at) => { for (const id of alive(x)) x.world!.rivals![id]!.trust -= 4; heat(x, at, -1); return [say("you", "Come and take it."), say(alive(s)[0] ?? "clans", "Don't tempt me.")]; } },
      { label: "There is room for all of us", text: "All rivals +3 trust.", run: (x) => { for (const id of alive(x)) x.world!.rivals![id]!.trust += 3; return [say("you", "There is room for all of us."), say(alive(s)[0] ?? "drift", "That is what the last one said. Nice person.")]; } },
    ] },
  { key: "small", when: () => 2,
    make: (s, r) => ({ lines: pick<[Voice, string][]>([
      [["thief", "Does anybody want to buy a door? It opens. That is how I got it."], ["combine", "Which door?"], ["thief", "Have you looked at yours lately?"]],
      [["drift", "Counted the stars again. One is missing."], ["mason", "It was moved. There is a form."]],
      [["clans", "My daughter named her first ship. It is called Aunt Dagna Is Wrong."], ["combine", "I would invest in her."]],
      [["mason", "To whoever left a mug in the third archive: we have catalogued it."], ["thief", "That's mine. Can I have it back?"], ["mason", "In ninety years."]],
      [["combine", `Ships to ${nameOfSystem(s, 1)} pay less from today. Do not thank me, I expect it back.`], ["drift", "She always does."]],
      [["hammer", "Which of you is singing on this frequency?"], ["drift", "All of us. It's Thursday."]],
      [["drift", "One of our ships had a baby. The crew, I mean. A girl."], ["clans", "Does she fly yet?"], ["drift", "Tuesday."]],
      [["thief", "I never steal from people I like."], ["combine", "You stole from me."], ["thief", "I am still getting to know you."]],
      [["mason", "Reminder: the past is closed for maintenance."], ["drift", "Which part?"], ["mason", "You would not know. That is the point."]],
      [["hammer", "Who painted flowers on my escort?"], ["clans", "Did they survive the paint?"], ["hammer", "The escort did. The flowers are staying. Morale is up."]],
      [["combine", "Lost: one freighter, blue, forty meters. Found: one captain, very sorry."]],
      [["clans", "The old song says the sector had nine kings. It rhymes badly, so it must be true."], ["mason", "Eleven."], ["clans", "That doesn't rhyme at all."]],
      [["drift", "If you hear knocking on your hull tonight, it is us. We are knocking on everybody. It is a holiday."]],
      [["thief", "What do you call a guard who sleeps?"], ["hammer", "Dismissed."], ["thief", "I was going to say a friend."]],
      [["combine", "Reminder that a handshake is binding, and that a hug is a handshake with witnesses."]],
      [["mason", "Somebody returned a book after four hundred years."], ["drift", "Was it good?"], ["mason", "It was late."]],
      [["clans", "My cook left for the Combine."], ["combine", "He is very happy here."], ["clans", "Of course he is. He can't cook."]],
      [["curator", "Item: one laugh, recorded near Hearth. Origin unknown. Kept."], ["drift", "You can have another, if you ask nicely."]],
      [["hammer", "I have been at war for thirty years. Does anybody else's knee do this?"], ["drift", "Warm water. And less war."]],
      [["drift", "We passed a ship with nobody in it. The kettle was still warm. We poured ourselves a cup."]],
      [["thief", "I have retired."], ["combine", "Congratulations."], ["thief", "I am back. It was a long afternoon."]],
      [["clans", "Whoever keeps humming: it is a good song. But it is OUR song."], ["drift", "It was ours first. You stole it with the boat."]],
    ], r(1)) }) },
];
const talkOf = (key: string) => TALKS.find((t) => t.key === key)!;
export const repliesTo = (s: FSave): Reply[] => { const t = s.world?.channel?.topic; return t ? talkOf(t.key).replies?.(s, t) ?? [] : []; };

const MAX_PAST = 45;
const opening = (l: [Voice, string][]) => l[0][1].slice(0, 28);
/** Somebody says something. What fits best now is the likeliest, and nothing comes twice in a row. */
export function chatter(s: FSave, at: number) {
  const c = (s.world!.channel ??= newChannel(at)), n = ++c.count, r: R = (k) => rand(s.seed + n * 1277 + k * 41);
  c.topic = null;
  c.nextAt = at + Math.round(TALK_H[0] + r(90) * (TALK_H[1] - TALK_H[0])) * H;
  if (!s.factions) return;
  const list = TALKS.map((t) => ({ t, w: c.had.slice(-3).includes(t.key) ? 0 : t.when(s) })).filter((x) => x.w > 0);
  if (!list.length) return;
  const past = (c.past ??= []);
  let talk = list[0].t, made: ReturnType<Talk["make"]> | null = null;
  // Nobody tells the same story twice: try again, and if nothing new is left the channel stays quiet for a while.
  for (let go = 0; go < 8 && !made; go++) {
    const roll: R = (k) => r(k + go * 211);
    let left = roll(91) * list.reduce((x, y) => x + y.w, 0);
    talk = (list.find((x) => (left -= x.w) <= 0) ?? list[list.length - 1]).t;
    const next = talk.make(s, roll);
    if (!past.includes(opening(next.lines))) made = next;
  }
  if (!made) return;
  c.past = [...past, opening(made.lines)].slice(-MAX_PAST);
  // Whoever you betrayed doesn't talk while you listen.
  const first = made.lines[0], lines = made.lines.filter(([who]) => !(FACTIONS.some((f) => f.id === who) && isBetrayed(s, who as FactionId)));
  if (!lines.length || lines[0] !== first) return;
  c.had = [...c.had, talk.key].slice(-6);
  lines.forEach(([who, text], i) => c.lines.push({ at: at + i * 60_000, who, text }));
  c.lines = c.lines.slice(-MAX_LINES);
  c.unread += lines.length;
  if (talk.replies) c.topic = { key: talk.key, until: c.nextAt, about: made.about, who: lines[0][0], truth: made.truth, n };
}
/** Something everybody hears, outside the usual talk. */
export function overhear(s: FSave, at: number, who: Voice, text: string) {
  const c = s.world?.channel;
  if (!c || !s.factions) return;
  c.lines = [...c.lines, { at, who, text }].slice(-MAX_LINES);
  c.unread++;
}
export const nextTalkAt = (s: FSave) => Math.max(s.stockAt, s.world!.channel?.nextAt ?? (s.factions ? s.factions.metAt : s.createdAt) + 2 * H);

export function replyBlocked(s: FSave, r: Reply): string | null {
  return (r.cost?.data ?? 0) > s.stock.data || (r.cost?.metals ?? 0) > s.stock.metals ? "You can't pay for this now." : null;
}
export function answerChannel(save: FSave, i: number, now: number): FSave {
  const s = advance(save, now), c = s.world!.channel, r = repliesTo(s)[i];
  if (!c?.topic || !r) throw new GameError("The talk has moved on.");
  const why = replyBlocked(s, r);
  if (why) throw new GameError(why);
  s.stock.data -= r.cost?.data ?? 0;
  s.stock.metals -= r.cost?.metals ?? 0;
  const t = c.topic, said = r.run(s, now, t);
  c.topic = null;
  said.forEach((l, k) => c.lines.push({ ...l, at: now + k * 1000 }));
  c.lines = c.lines.slice(-MAX_LINES);
  addLog(s, "faction", `On the open channel you said: "${said[0].text}"`, now);
  return s;
}
export function readChannel(save: FSave): FSave { const s = structuredClone(save); if (s.world?.channel) s.world.channel.unread = 0; return s; }
