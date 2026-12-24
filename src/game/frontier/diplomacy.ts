// What you can do with the three factions: gifts, one service each, and one alliance (Plan 4, 3.1 and 3.2),
// and giving and keeping your word (3.3).

import { GIFT_NEEDED, lifeOf } from "./neighbours";
import type { Cost, Stock } from "../config";
import { canPay, pay } from "../economy";
import { GameError, addLog, advance, coolTo, fullIntel, theName, type FSave } from "./engine";
import { ALLY_AT, FACTIONS, factionAt, factionDef, giftCost, isBetrayed, isCold, isFriendly, shiftTrust, type FactionId } from "./factions";
import { keepPromise } from "./promises";
import { learnPlan } from "./plans";
import { ofRace } from "./races";
import { planetAt } from "./sector";

const H = 3_600_000;
export const GIFT_TRUST = 8;
/** The other two notice who you favour. It cools them, but never makes an enemy. */
export const GIFT_JEALOUSY = 3;
/** Above this, only deeds count. */
export const GIFT_CAP = 60;
export const GIFT_EVERY_H = 24;
export const MARKET_EVERY_H = 12;
export const MARKET_MAX = 3000;
export const WARBAND = { escort: 5, striker: 3 };
export const WARBAND_EVERY_H = 48;
export const INTEL_EVERY_H = 24;

const met = (s: FSave) => { if (!s.factions) throw new GameError("You haven't met them yet."); return s.factions; };
const hours = (ms: number) => Math.max(1, Math.ceil(ms / H));
/** Their service is closed while they are cold to you, or until it is ready again. */
export function dealBlocked(s: FSave, id: FactionId, now: number): string | null {
  const w = met(s);
  if (isBetrayed(s, id)) return "You broke your alliance. They will never deal with you again.";
  if (isCold(s, id)) return `The ${factionDef(id).name.replace(/^The /, "")} won't deal with you. Win back some trust first.`;
  return now < w.of[id].dealAt ? `Ready again in ${hours(w.of[id].dealAt - now)} h.` : null;
}
const need = (s: FSave, id: FactionId, now: number) => { const why = dealBlocked(s, id, now); if (why) throw new GameError(why); };

/** Someone else's ally is harder to charm. */
export const giftTrust = (s: FSave, id: FactionId) => Math.round((s.factions?.ally && s.factions.ally.id !== id ? GIFT_TRUST / 2 : GIFT_TRUST) * (lifeOf(s, id).short ? GIFT_NEEDED : 1));
export function giveGift(save: FSave, id: FactionId, now: number): FSave {
  const s = advance(save, now);
  const f = met(s).of[id], cost = giftCost(s, id);
  if (isBetrayed(s, id)) throw new GameError("They send your gift back unopened.");
  if (ofRace(s, "ixen")) throw new GameError("Gifts mean nothing from the Ixen. Only deeds do.");
  if (now < f.giftAt) throw new GameError(`They accept another gift in ${hours(f.giftAt - now)} h.`);
  if (f.trust >= GIFT_CAP) throw new GameError("They have enough gifts. From here only what you do counts.");
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  coolTo(s, now);
  s.stock = pay(s.stock, cost);
  f.trust = Math.min(GIFT_CAP, f.trust + giftTrust(s, id));
  for (const other of Object.values(s.factions!.of)) if (other !== f && other.trust > 0) other.trust = Math.max(0, other.trust - GIFT_JEALOUSY);
  f.gifts++;
  f.giftAt = now + GIFT_EVERY_H * H;
  return s;
}

export const marketRate = (s: FSave) => (isFriendly(s, "combine") ? 2 : 3);
/** Combine market: hand in up to 3,000 at a time. */
export function market(save: FSave, from: Stock, to: Stock, amount: number, now: number): FSave {
  const s = advance(save, now);
  need(s, "combine", now);
  const rate = marketRate(s), get = Math.floor(Math.min(amount, MARKET_MAX) / rate);
  if (from === to || get < 1) throw new GameError("Pick two different resources and a larger amount.");
  if (s.stock[from] < get * rate) throw new GameError("Not enough resources.");
  s.stock = { ...s.stock, [from]: s.stock[from] - get * rate, [to]: s.stock[to] + get };
  s.factions!.of.combine.dealAt = now + MARKET_EVERY_H * H;
  return s;
}

export const warbandCost = (s: FSave): Cost => (isFriendly(s, "clans") ? { metals: 1000, minerals: 450 } : { metals: 1500, minerals: 700 });
/** Clans: ships that are ready at once, for more than your own yard would ask. */
export function hireWarband(save: FSave, now: number): FSave {
  const s = advance(save, now);
  need(s, "clans", now);
  const cost = warbandCost(s);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  s.ships.escort += WARBAND.escort;
  s.ships.striker += WARBAND.striker;
  s.factions!.of.clans.dealAt = now + WARBAND_EVERY_H * H;
  addLog(s, "event", `A Korr warband joined you: ${WARBAND.escort} escorts and ${WARBAND.striker} strikers.`, now);
  return s;
}

export const intelCost = (s: FSave): Cost => ({ data: isFriendly(s, "drift") ? 0 : 80 });
/** Drift: everything about one planet, at once and unnoticed. */
export function buyIntel(save: FSave, coord: string, now: number): FSave {
  const s = advance(save, now);
  need(s, "drift", now);
  const def = planetAt(s.seed, coord), cost = intelCost(s);
  if (!def || def.owner === "home" || s.colonies[coord] || factionAt(s, coord)) throw new GameError("Pick another planet.");
  if (!canPay(s.stock, cost)) throw new GameError("Not enough Data.");
  s.stock = pay(s.stock, cost);
  s.intel[coord] = fullIntel(s, coord, now, "the Drift");
  learnPlan(s, now, "The Drift told you");
  s.factions!.of.drift.dealAt = now + INTEL_EVERY_H * H;
  return s;
}

// ---------- the alliance (3.2) ----------

/** What sealing or breaking an alliance costs you with the others. */
export const ALLY_CHILL = 15;
export const BREAK_CHILL = 10;
const chill = (s: FSave, id: FactionId, n: number) => { for (const f of FACTIONS) if (f.id !== id) shiftTrust(s, f.id, -n); };

/** One ally at a time. */
export function sealAlliance(save: FSave, id: FactionId, now: number): FSave {
  const s = advance(save, now), w = met(s);
  if (w.ally) throw new GameError("You already have an ally.");
  if (isBetrayed(s, id)) throw new GameError("They will never trust you again.");
  if (w.of[id].trust < ALLY_AT) throw new GameError(`They want ${ALLY_AT} trust first.`);
  coolTo(s, now);
  w.ally = { id, since: now };
  chill(s, id, ALLY_CHILL);
  addLog(s, "faction", `You sealed an alliance with ${theName(id)}. The other two took note.`, now);
  return s;
}

/** Breaking your word is final: that faction never trusts you again in this run. */
export function breakAlliance(save: FSave, now: number): FSave {
  const s = advance(save, now), w = met(s);
  if (!w.ally) throw new GameError("You have no ally.");
  const { id } = w.ally;
  coolTo(s, now);
  w.ally = null;
  w.betrayed.push(id);
  delete w.asks[id];
  for (const f of s.fleets) if (f.phase === "out" && f.partner?.id === id) f.partner = undefined;
  shiftTrust(s, id, 0);
  chill(s, id, BREAK_CHILL);
  addLog(s, "faction", `You broke your alliance with ${theName(id)}. They will never trust you again.`, now);
  return s;
}

// ---------- promises (3.3) ----------

/** Give your word. From now on the deadline counts. */
export function promise(save: FSave, id: FactionId, now: number): FSave {
  const s = advance(save, now), a = met(s).asks[id];
  if (!a) throw new GameError("That offer is gone.");
  if (a.due) throw new GameError("You already gave your word.");
  a.due = now + a.hours * H;
  return s;
}

/** Hand over the ships or goods you promised. */
export function deliver(save: FSave, id: FactionId, now: number): FSave {
  const s = advance(save, now), a = met(s).asks[id];
  if (!a?.due) throw new GameError("You promised them nothing.");
  if (a.kind === "ships") {
    if (s.ships[a.ship] < a.n) throw new GameError("Not enough ships at home.");
    s.ships[a.ship] -= a.n;
  } else if (a.kind === "goods") {
    if (s.stock[a.stock] < a.n) throw new GameError("Not enough resources.");
    s.stock = { ...s.stock, [a.stock]: s.stock[a.stock] - a.n };
  } else throw new GameError("This promise keeps itself once you did what you said.");
  coolTo(s, now);
  addLog(s, "faction", keepPromise(s, id), now);
  return s;
}
