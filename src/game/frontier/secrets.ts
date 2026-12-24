// Season secrets (Plan 7, 5.1): two of eight great events, other ones each season. Days before it happens there is an omen,
// first a vague one and then a plain one, so you can plan around it. Every event gives something and takes something, and
// all of them pass.

import { rand } from "../rand";
import { overhear } from "./channel";
import { activeColonies, nameOfSystem, systemOf } from "./colonies";
import { SYSTEM_COUNT } from "./config";
import { addHeat, addLog, coolTo, type FSave } from "./engine";
import { recount } from "./kinds";

const H = 3_600_000, DAY = 24 * H;
export type SecretId = "nova" | "split" | "rogue" | "rust" | "silence" | "gate" | "summer" | "exodus";
/** What it does to the rules while it lasts: 1 is normal. */
export interface Mods {
  /** all Remnant garrisons */ garrison: number; /** their drones only */ drones: number; /** size of raids */ raid: number; /** time between a raid leaving and arriving */ warning: number;
  /** your flight times */ flight: number; /** what colonies make */ output: number; minerals: number; data: number;
  /** building ships */ yard: number; /** work on colonies */ work: number; /** being noticed by a scan */ notice: number;
}
interface SecretDef { name: string; hours: number; /** three days ahead */ hint: string; /** a day and a half ahead: {where} is a system */ plain: string; now: string; over: string; mods: Partial<Mods>; /** happens in one system */ local?: boolean }
export const SECRETS: Record<SecretId, SecretDef> = {
  nova: { name: "A star dies", hours: 120, local: true, hint: "One of the stars has changed colour. The Drift have begun to count.", plain: "The star of {where} is dying. When it goes, the garrisons there lose half of what they have, and a colony there makes a third for five days.",
    now: "The star of {where} went out in one breath. The garrisons there are at half strength for five days, and colonies there make a third.", over: "What is left of the star of {where} burns small and white. Life there goes on, by lamplight.", mods: {} },
  split: { name: "The Remnant splits", hours: 144, hint: "Two Remnant patrols met today and did not greet each other.", plain: "The generals no longer agree with the Curator. When it breaks, their raids shrink and their garrisons thin out, until one side has won.",
    now: "The Remnant is fighting itself. For six days raids are 40% smaller and garrisons 20% weaker.", over: "The quarrel among the Remnant is settled. The Curator won, and wants to show it: Heat +2.", mods: { raid: 0.6, garrison: 0.8 } },
  rogue: { name: "A world drifts in", hours: 120, local: true, hint: "Something large is coming, and it has no star.", plain: "A planet without a sun will drift past {where}. It stays for five days. A fleet could land on it before it is gone.",
    now: "A dark world hangs over {where}. For five days a fleet can land there. Look for the signal on the map.", over: "The dark world drifted on, out of the sector.", mods: {} },
  rust: { name: "The rust", hours: 96, hint: "A drone fell apart today, in the middle of a turn. Nobody had shot at it.", plain: "Something is eating machines, and it spreads. It will ground a third of the Remnant's drones, and slow your own shipyard down.",
    now: "The rust is everywhere. For four days a third of the Remnant's drones is grounded, and your ships take 40% longer to build.", over: "The rust is gone as it came. The drones fly again.", mods: { drones: 0.65, yard: 1.4 } },
  silence: { name: "The great silence", hours: 96, hint: "The far relays answer later and later.", plain: "The sector is going quiet. Soon no planet can call for help and no scan will be noticed, but hardly any Data will come in either.",
    now: "Nothing carries any more. For four days no garrison can call for help and nobody notices a scan, but you make half as much Data.", over: "The relays speak again, all at once, about four days ago.", mods: { notice: 0, data: 0.5 } },
  gate: { name: "An old gate wakes", hours: 120, hint: "Clocks near the lanes have started to disagree.", plain: "Somebody built gates here, before anyone. One of them is waking up. Ships will be there in half the time: yours, and theirs.",
    now: "The old gate is open. For five days your fleets need half the time, and a raid needs 40% less.", over: "The gate closed its eye. A lane is a lane again.", mods: { flight: 0.5, warning: 0.6 } },
  summer: { name: "The long summer", hours: 120, hint: "Every sun in the sector is a little too warm for the time of year.", plain: "A long summer is coming. Colonies will make 30% more. The Remnant knows that too, and comes to collect.",
    now: "The long summer is here. For five days colonies make 30% more, and raids are 25% larger.", over: "The first cool evening. The long summer is over.", mods: { output: 1.3, raid: 1.25 } },
  exodus: { name: "The exodus", hours: 96, hint: "Lights are leaving the core. Thousands of them, and none of them are warships.", plain: "A hundred thousand people are on their way out of the core. They will need food, and they can build.",
    now: "The people of the core pass through. For four days work on your colonies takes half the time, and feeding them takes a quarter of your Minerals.", over: "The last ships of the exodus flew on. Some stayed.", mods: { work: 0.5, minerals: 0.75 } },
};
const IDS = Object.keys(SECRETS) as SecretId[];
export const HINT_H = 78;
export const PLAIN_H = 36;
/** `stage`: 0 nobody knows, 1 an omen, 2 you know what comes, 3 now, 4 over. */
export interface Secret { id: SecretId; at: number; until: number; stage: 0 | 1 | 2 | 3 | 4; system?: number; /** somebody of yours was there */ visited?: boolean }

export const secretsOf = (s: FSave): Secret[] => s.world?.secrets ?? [];
export const nowOn = (s: FSave, id: SecretId) => secretsOf(s).find((x) => x.id === id && x.stage === 3);
export function secretMod(s: FSave, k: keyof Mods): number {
  let n = 1;
  for (const x of secretsOf(s)) if (x.stage === 3) n *= SECRETS[x.id].mods[k] ?? 1;
  return n;
}
export const NOVA_FORCE = 0.5;
export const NOVA_OUTPUT = 1 / 3;
const novaAt = (s: FSave, coord: string) => { const x = nowOn(s, "nova"); return !!x && x.system === systemOf(coord); };
export const novaForce = (s: FSave, coord: string) => (novaAt(s, coord) ? NOVA_FORCE : 1);
export const novaOutput = (s: FSave, coord: string) => (novaAt(s, coord) ? NOVA_OUTPUT : 1);
/** The star that went out this season, for the map. */
export const deadStar = (s: FSave) => secretsOf(s).find((x) => x.id === "nova" && x.stage >= 3)?.system;
/** The dark world, while a fleet can still go there. */
export const rogueAt = (s: FSave): number | null => { const x = nowOn(s, "rogue"); return x && !x.visited ? x.system! : null; };
export const secretText = (s: FSave, x: Secret) => {
  const d = SECRETS[x.id], t = x.stage <= 1 ? d.hint : x.stage === 2 ? d.plain : x.stage === 3 ? d.now : d.over;
  return t.replace("{where}", x.system ? nameOfSystem(s, x.system) : "");
};

/** Which two this season has, and when. In a season that is already running they come later. */
function draw(s: FSave, at: number) {
  const r = (k: number) => rand(s.seed + 88001 + k * 59), first = Math.floor(r(1) * IDS.length), second = (first + 1 + Math.floor(r(2) * (IDS.length - 1))) % IDS.length;
  const out: Secret[] = [];
  let free = at + HINT_H * H + 6 * H;
  for (const [i, id] of [IDS[first], IDS[second]].entries()) {
    const start = Math.max(free, s.createdAt + Math.round((i ? 16 : 8) * 24 + r(3 + i) * 84) * H), until = start + SECRETS[id].hours * H;
    // Not in the last days: those belong to The Bastion.
    if (start > s.createdAt + 24 * DAY) continue;
    out.push({ id, at: start, until, stage: 0 });
    free = until + HINT_H * H;
  }
  s.world!.secrets = out;
}
/** Where a local one happens: somewhere worth going, and not on top of your colonies if it can be helped. */
function place(s: FSave, x: Secret) {
  const yours = new Set([1, ...activeColonies(s).map((c) => systemOf(c.coord))]), all = Array.from({ length: SYSTEM_COUNT - 2 }, (_, i) => i + 2), open = all.filter((n) => !yours.has(n)), list = open.length ? open : all;
  // The dark world passes close by, a dying star is out there.
  const pool = x.id === "rogue" ? list.slice(0, 3) : list.slice(-4);
  x.system = pool[Math.floor(rand(s.seed + 88301) * pool.length)];
}
function shift(s: FSave, x: Secret, f: number) {
  const m = SECRETS[x.id].mods, all = m.garrison ?? 1, d = all * (m.drones ?? 1), on = (v: number) => (f > 0 ? v : 1 / v);
  for (const c of Object.keys(s.intel)) { const nova = x.id === "nova" && systemOf(c) === x.system ? NOVA_FORCE : 1; if (d * nova !== 1 || all * nova !== 1) recount(s, c, on(d * nova), on(all * nova)); }
}
function step(s: FSave, x: Secret, at: number) {
  coolTo(s, at);
  if (x.stage === 3 && x.id === "rogue" && s.fleets.some((f) => f.rogue && (f.phase === "out" || f.phase === "exploring"))) { x.until = at + 6 * H; return; }
  x.stage++;
  const d = SECRETS[x.id];
  if (x.stage === 1) { if (d.local) place(s, x); addLog(s, "event", `An omen. ${secretText(s, x)}`, at); overhear(s, at, "drift", secretText(s, x)); return; }
  addLog(s, "event", `${d.name}${x.stage === 2 ? `, in ${PLAIN_H} h` : ""}. ${secretText(s, x)}`, at);
  if (x.stage === 3) shift(s, x, 1);
  if (x.stage === 4) { shift(s, x, -1); if (x.id === "split") addHeat(s, at, 2); }
}
export function secretEvents(s: FSave): { at: number; run: () => void }[] {
  if (!s.world!.secrets) { const at = Math.max(s.stockAt, s.createdAt + H); return [{ at, run: () => draw(s, at) }]; }
  return secretsOf(s).flatMap((x) => {
    if (x.stage === 4 || (s.ending && x.stage < 3)) return [];
    const at = x.stage === 0 ? x.at - HINT_H * H : x.stage === 1 ? x.at - PLAIN_H * H : x.stage === 2 ? x.at : x.until;
    return [{ at, run: () => step(s, x, at) }];
  });
}
