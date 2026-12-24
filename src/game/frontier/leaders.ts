// The leaders (Plan 5, 1.4). They write to you about what you really did: every message follows from a number in
// your save that passed a mark. The texts are fixed, so nothing is invented about you and nothing costs money.

import type { FSave } from "./engine";
import type { FactionId } from "./factions";
import { nameOfSystem } from "./colonies";
import { moodHint, moodWave } from "./lords";

export type Speaker = FactionId | "remnant";
export const LEADERS: Record<Speaker, { name: string; title: string }> = {
  combine: { name: "Ilse Tessar", title: "First Broker of the Combine" },
  clans: { name: "Dagna Korr", title: "Warmother of the Clans" },
  drift: { name: "Old Sem", title: "Pilot of the first ship" },
  remnant: { name: "The Curator", title: "Voice of the Remnant" },
};
export interface Message { from: Speaker; at: number; text: string; /** somebody other than the leader of that people */ who?: { name: string; title: string } }
export const MAX_MESSAGES = 30;

type Mark = [at: number, text: string | ((s: FSave) => string)];
interface Rule { key: string; from: Speaker; value: (s: FSave) => number; marks: Mark[] }

const did = (s: FSave, ...k: (keyof NonNullable<FSave["stats"]["landings"]>)[]) => k.reduce((a, x) => a + (s.stats.landings?.[x] ?? 0), 0);
const about = (id: FactionId, texts: { friend: string; cold: string; ally: string; betrayed: string; kept: [string, string]; broken: [string, string]; lost: string }): Rule[] => {
  const f = (s: FSave) => s.factions?.of[id];
  return [
    { key: `${id}.friend`, from: id, value: (s) => ((f(s)?.trust ?? 0) >= 30 ? 1 : 0), marks: [[1, texts.friend]] },
    { key: `${id}.cold`, from: id, value: (s) => ((f(s)?.trust ?? 0) <= -30 && !s.factions?.betrayed.includes(id) ? 1 : 0), marks: [[1, texts.cold]] },
    { key: `${id}.ally`, from: id, value: (s) => (s.factions?.ally?.id === id ? 1 : 0), marks: [[1, texts.ally]] },
    { key: `${id}.betrayed`, from: id, value: (s) => (s.factions?.betrayed.includes(id) ? 1 : 0), marks: [[1, texts.betrayed]] },
    { key: `${id}.kept`, from: id, // Nobody praises a commander they are angry with.
      value: (s) => ((f(s)?.trust ?? 0) >= 0 ? f(s)?.kept ?? 0 : 0), marks: [[1, texts.kept[0]], [3, texts.kept[1]]] },
    { key: `${id}.broken`, from: id, value: (s) => f(s)?.broken ?? 0, marks: [[1, texts.broken[0]], [2, texts.broken[1]]] },
    { key: `${id}.lost`, from: id, value: (s) => s.stats.factionLost?.[id] ?? 0, marks: [[1, texts.lost]] },
  ];
};

const RULES: Rule[] = [
  { key: "act", from: "remnant", value: (s) => s.season.act, marks: [
    [2, (s) => `Commander ${s.alias}. We have finished our count of you. ${Object.keys(s.colonies).length ? `${Object.keys(s.colonies).length} worlds that were ours to keep.` : "You are small, and you are still here."} We keep what we find. Please remember that.`],
    [3, "The counting is over. Everything in this sector was catalogued, sealed and safe until you came. We are putting it back in order now."],
    [4, "I had hoped you would leave by yourself. The Bastion is awake. What you built will be kept, commander, very carefully, without you in it."],
  ] },
  { key: "mood", from: "remnant", value: (s) => moodWave(s), marks: [[1, (s) => moodHint(s, 1)], [2, (s) => moodHint(s, 2)], [3, (s) => moodHint(s, 3)]] },
  { key: "wins", from: "remnant", value: (s) => s.stats.wins, marks: [[1, "A garrison has stopped reporting. We assumed a fault. It appears the fault has a name, and ships."], [12, (s) => `${s.stats.wins} garrisons. You do not collect them, you do not study them. You only break them. We find that hard to file.`]] },
  { key: "fallen", from: "remnant", value: (s) => s.stats.fallen ?? 0, marks: [[1, "One of your worlds is back on its shelf. The people there are unharmed. They are being labelled."], [4, "Again. You may notice that we are patient. We have done this before, with others, for ninety years."]] },
  { key: "foiled", from: "remnant", value: (s) => s.stats.foiled ?? 0, marks: [[1, "You found our fleet before it left. That has not happened in a long time. I had to look up the word for it: surprise."], [3, "Three times now. You are reading us, commander. Do you understand what you read?"]] },
  { key: "bastion", from: "remnant", value: (s) => (s.stats.farthestWin >= 9 ? 1 : 0), marks: [[1, "You stood in the Bastion. Nobody living has. Then you have seen the shelves, and how many are still empty."]] },
  { key: "rings", from: "remnant", value: (s) => s.war?.siege.ring ?? 0, marks: [[1, "The Outer Ring held for ninety-one years. I have opened a new page for you. I hope it stays short."], [2, "You are among the shelves now. Please be careful. Some of what is here is the last of its kind."]] },
  { key: "projects", from: "remnant", value: (s) => s.war?.projects.filter((p) => p.done >= 3).length ?? 0, marks: [[1, "We saw what you finished. We have one like it, in the lower halls. The people who built it also thought it would be enough."]] },
  { key: "gentle", from: "remnant", value: (s) => (did(s, "plunder", "ransack") <= 3 && did(s, "archives", "sabotage", "leave") >= 5 ? 1 : 0), marks: [[1, "You land, you read, and you put things back. That is what we did, once. I would like to know why you do it."]] },

  { key: "greedy", from: "combine", value: (s) => (s.factions ? did(s, "plunder", "ransack") : 0), marks: [[8, "I keep books, commander, so I keep yours too. Eight worlds emptied. People who take everything seldom have anything to trade."]] },
  { key: "realm", from: "combine", value: (s) => (s.factions ? s.stats.claimed ?? 0 : 0), marks: [[4, "Four worlds with your lights on them. My captains fly past just to look. Lit windows are good for business."], [8, "Eight worlds. My grandmother would have called that a nation. Think about what it should be called."]] },
  { key: "clanwins", from: "clans", value: (s) => (s.factions ? s.stats.wins : 0), marks: [[5, "Five victories. My daughters have started to draw your ships. Badly, but they get the guns right."], [15, "Fifteen. We drink to you at the long table now. There is a chair. It is not comfortable, but it is yours."]] },
  { key: "clanloss", from: "clans", value: (s) => (s.factions ? s.stats.losses : 0), marks: [[3, "Three lost landings. Everyone loses, commander. Count their guns before you go. That is what scans are for, and the dead cannot tell you twice."]] },
  { key: "clanraids", from: "clans", value: (s) => (s.factions ? s.stats.raidsRepelled : 0), marks: [[3, (s) => `Three raids broken on ${s.homeName} and its worlds. Not one drone went home. Good. Let them wonder.`]] },
  { key: "clanfall", from: "clans", value: (s) => (s.factions ? s.stats.fallen ?? 0 : 0), marks: [[1, "You lost a world. So did we, eleven times. Do not mourn it. Take it back."]] },
  { key: "clanfree", from: "clans", value: (s) => (s.factions ? s.stats.liberated ?? 0 : 0), marks: [[1, "You took it back. That is the whole of our religion, commander, and you did it without the songs."]] },
  { key: "driftcare", from: "drift", value: (s) => (s.factions ? did(s, "archives", "sabotage", "leave") : 0), marks: [[3, "We saw you land and leave the lights on behind you. Most don't. We talk about it, over the long nights."]] },
  { key: "drifttake", from: "drift", value: (s) => (s.factions ? did(s, "plunder", "ransack") : 0), marks: [[4, "Every world you empty gets quieter. We fly by and there is nothing left to hear. Leave something, next time."]] },
  { key: "driftmove", from: "drift", value: (s) => (s.world?.blockade ? 1 : 0), marks: [[1, (s) => `They closed the lanes to ${s.world?.blockade ? nameOfSystem(s, s.world.blockade.system) : "one of your systems"}. Lanes are only habits, commander, but your convoys have habits too. Break the fleet that sits on them.`]] },

  ...about("combine", {
    friend: "I have moved your name to the other book. The one for people we would like to see again. You will notice it in the prices.",
    cold: "I am a patient woman and you have used most of it. Our market is closed to you until your account looks better.",
    ally: "Signed, sealed, and copied three times. If they rob you, half of it is our loss now. I have never been so interested in your safety.",
    betrayed: "I read our contract again tonight, to see if I had missed something. I had not. Goodbye, commander.",
    kept: ["You said it and then it arrived. You would be surprised how rare that is.", "Three promises, three deliveries. I tell younger brokers about you. They think I made you up."],
    broken: ["There is an empty dock here where your promise should have been. I will write it down once.", "Twice. I no longer write it down. I just remember."],
    lost: "We have lost a world. The ledgers got out, and most of the people. I am told you were busy.",
  }),
  ...about("clans", {
    friend: "You fight like someone who means it. Come and fly with us. Bring your own cups.",
    cold: "My captains ask if they may shoot at you. I said no. I did not say it loudly.",
    ally: "Then we are one shield. When they come for you, they meet us first. Sleep well tonight, commander. I mean that as an order.",
    betrayed: "We burned your chair. It took a long time. It was good wood.",
    kept: ["You kept your word to the Korr. We will not make a song of it. Perhaps a short one.", "Three times you said you would, and did. In my house that makes you family. My condolences."],
    broken: ["You gave us your word and we stood there waiting. Do not do that to people with guns.", "Again. We have a name for people like you, and I am too polite to write it."],
    lost: "They took one of ours. The old ones stayed behind to hold the door. Remember that when you count your ships.",
  }),
  ...about("drift", {
    friend: "Some of the children leave a light on for your ships now. We thought you should know. Ask us what we see. We won't charge you.",
    cold: "We used to wave when your fleets passed. We have stopped.",
    ally: "We have never stayed anywhere, commander, or with anyone. So this is new. We will watch your sky for you.",
    betrayed: "You will not see us again. That is not a threat. It is just how we leave.",
    kept: ["You did what you said. We have added you to the map. Not many people are on the map.", "Three times now. Old maps have a sign for safe harbour. We put it next to your name."],
    broken: ["We waited at the place we agreed on. It was a cold place. That is all.", "We no longer wait for you. It is easier."],
    lost: "They found one of our quiet places. We are all right. We are always all right.",
  }),
];

/** Where every number stands now, so only what comes after is worth a message. */
export const toldNow = (s: FSave): Record<string, number> => Object.fromEntries(RULES.map((r) => [r.key, r.value(s)]).filter(([, v]) => (v as number) > 0));

/** Look for marks that were passed since the last time. */
export function hearLeaders(s: FSave, at: number) {
  const w = s.world!;
  for (const r of RULES) {
    const now = r.value(s), before = w.told[r.key] ?? 0;
    if (now <= before) continue;
    w.told[r.key] = now;
    const mark = r.marks.findLast(([n]) => n <= now && n > before);
    if (!mark) continue;
    w.messages.unshift({ from: r.from, at, text: typeof mark[1] === "string" ? mark[1] : mark[1](s) });
    w.messages = w.messages.slice(0, MAX_MESSAGES);
    w.unread++;
  }
}
