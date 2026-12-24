// The battle film (Plan 6, 6.3): what a report turns into on screen. Rules only: which round decided it, and how the
// seconds are spent. The drawing is in components/frontier/replay.tsx.

import type { Force } from "./combat";
import { power, type Report } from "./engine";
import { UNITS, type UnitId } from "./config";

const kinds = (f: Force) => (Object.keys(f) as UnitId[]).filter((k) => (f[k] ?? 0) > 0);
export const without = (f: Force, gone: Force): Force => Object.fromEntries(kinds(f).map((k) => [k, Math.max(0, (f[k] ?? 0) - (gone[k] ?? 0))]));

export interface Beat { /** both sides before this round */ mine: Force; theirs: Force; myLoss: Force; theirLoss: Force; /** your share of the power that is left after it */ share: number }
export function beats(r: Report): Beat[] {
  const you = r.sides!.you === "attacker";
  let mine = you ? r.sides!.attacker : r.sides!.defender, theirs = you ? r.sides!.defender : r.sides!.attacker;
  return r.rounds!.map((x) => {
    const myLoss = you ? x.attackerLost : x.defenderLost, theirLoss = you ? x.defenderLost : x.attackerLost;
    const beat = { mine, theirs, myLoss, theirLoss, share: 0 };
    mine = without(mine, myLoss); theirs = without(theirs, theirLoss);
    const a = power(mine), b = power(theirs);
    return { ...beat, share: a + b ? a / (a + b) : 0.5 };
  });
}
const shareAt = (r: Report) => { const you = r.sides!.you === "attacker", a = power(you ? r.sides!.attacker : r.sides!.defender), b = power(you ? r.sides!.defender : r.sides!.attacker); return a + b ? a / (a + b) : 0.5; };
/** The round in which the balance moved most, towards whoever won. */
export function turningPoint(r: Report): number {
  const list = beats(r), sign = r.won === false ? -1 : 1;
  let was = shareAt(r), best = 0, most = -Infinity;
  list.forEach((b, i) => { const move = (b.share - was) * sign; if (move > most + 1e-9) { most = move; best = i; } was = b.share; });
  return best;
}
/** What happened in that round, in one line. */
export function turnText(r: Report): string {
  const b = beats(r)[turningPoint(r)], won = r.won !== false, loss = won ? b.theirLoss : b.myLoss;
  const top = kinds(loss).sort((x, y) => (loss[y] ?? 0) * UNITS[y].hull - (loss[x] ?? 0) * UNITS[x].hull)[0];
  if (!top) return won ? "They ran out of ways forward" : "Nothing got through to them";
  const n = loss[top]!, name = `${UNITS[top].name.toLowerCase()}${n === 1 ? "" : "s"}`;
  return won ? `${n} ${name} down: their line breaks` : `You lose ${n} ${name}: your line breaks`;
}

export interface Scene { kind: "approach" | "round" | "end"; round: number; from: number; to: number }
export const APPROACH_S = 3, END_S = 3, FILM_S = 20;
/** Three rounds take twenty seconds, a fight that is over at once takes twelve. */
export const filmLength = (r: Report) => Math.min(FILM_S, APPROACH_S + END_S + 2 + 4 * r.rounds!.length);
/** Twenty seconds at most: they close in, the rounds follow, and the round that decided it gets the most time. */
export function scenes(r: Report): Scene[] {
  const n = r.rounds!.length, turn = turningPoint(r), left = filmLength(r) - APPROACH_S - END_S, unit = left / (n + 0.6);
  const out: Scene[] = [{ kind: "approach", round: -1, from: 0, to: APPROACH_S }];
  for (let i = 0; i < n; i++) { const from = out.at(-1)!.to; out.push({ kind: "round", round: i, from, to: from + unit * (i === turn ? 1.6 : 1) }); }
  const from = out.at(-1)!.to;
  return [...out, { kind: "end", round: n, from, to: from + END_S }];
}

/** One ship on screen, and the second it goes down (Infinity if it doesn't). */
export interface Doomed { unit: UnitId; dies: number }
/** How long before the last enemy gun falls your own last loss is, at least. */
const LAST_WORD_S = 0.25;
const armed = <T extends Doomed>(ships: T[]) => ships.filter((s) => UNITS[s.unit].attack > 0);
/** Both sides fire at the same time in a round, but on screen one ship falls after the other. So nobody may still fall once
 *  the last gun on the other side is gone: whoever is wiped out in this round keeps a gun up until the end of it. */
export function lastWord(left: Doomed[], right: Doomed[], from: number, to: number, earliest = from + (to - from) * 0.55) {
  const here = (s: Doomed) => s.dies >= from && s.dies < to;
  const last = (ships: Doomed[]) => {
    const guns = armed(ships);
    if (guns.some((s) => s.dies >= to) || !guns.some(here)) return null;
    return guns.reduce((a, b) => (b.dies > a.dies ? b : a));
  };
  const a = last(left), b = last(right);
  if (!a && !b) return;
  const end = Math.max(earliest, a?.dies ?? 0, b?.dies ?? 0);
  if (a) a.dies = end;
  if (b) b.dies = end;
  const hurry = (ships: Doomed[], keep: Doomed | null) => {
    const falling = ships.filter((s) => s !== keep && here(s)), latest = Math.max(...falling.map((s) => s.dies)), limit = end - LAST_WORD_S;
    if (latest > limit) for (const s of falling) s.dies = from + ((s.dies - from) * (limit - from)) / (latest - from);
  };
  if (b) hurry(left, a);
  if (a) hurry(right, b);
}
/** Who fired the shot that lands at `lands`: a gun that is still there then, or at least was when it fired. */
export function gunFor<T extends Doomed>(from: T[], lands: number, flight: number, pick: number): T | null {
  const guns = armed(from), up = guns.filter((g) => g.dies > lands), then = up.length ? up : guns.filter((g) => g.dies > lands - flight);
  return then[Math.floor(pick * then.length)] ?? null;
}

/** When the unexpected happens: just before the turn if it helped whoever won, else early on. */
export function momentAt(r: Report): number | null {
  if (!r.moment) return null;
  const plan = scenes(r), turn = plan[turningPoint(r) + 1], first = plan[1];
  return r.moment.good === (r.won !== false) ? turn.from + (turn.to - turn.from) * 0.2 : first.from + (first.to - first.from) * 0.2;
}
export interface Line { from: number; to: number; who: "captain" | "general"; text: string }
const PLAN: Record<string, string> = { storm: "All ships, down! Don't stop for anything.", siege: "Close the ring. Nobody in, nobody out.", precision: "One gun at a time. Take your time and don't miss.", none: "Weapons free. Stay together.", meet: "There they are. Wait for it. Now.", hold: "They're here. Everybody to the guns!" };
const ANSWER: Record<string, string[]> = { hammer: ["Let them come lower.", "Hold the line. All of it."], thief: ["Oh, visitors. Hide the good things.", "Mind the paint, please."], mason: ["As expected. Page forty.", "They are four minutes early. Note that down."] };
const LAST: Record<string, [string, string]> = { hammer: ["You broke my line. I will remember it.", "It is done. Next on the list."], thief: ["Fine. Keep it. Enjoy the view.", "Thank you for shopping with us."], mason: ["That was not in the plans. Interesting.", "One more stone in its place."] };
/** What is said over the radio, and when. A few short lines, never two at once. */
export function radio(r: Report): Line[] {
  const c = r.cast;
  if (!c) return [];
  const end = scenes(r).at(-1)!.from, id = c.general, won = r.won !== false, out: Line[] = [];
  out.push({ from: 0.4, to: id ? 2.1 : 3, who: "captain", text: PLAN[c.where === "land" ? c.approach ?? "none" : c.where] });
  if (id) out.push({ from: 2.2, to: 4.4, who: "general", text: ANSWER[id][Math.round(r.at / 1000) % 2] }, { from: end + 0.5, to: end + END_S, who: "general", text: LAST[id][won ? 0 : 1] });
  return out;
}
