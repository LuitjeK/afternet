// What you can do with the three factions: gifts and one service each (Plan 4, 3.1).

import type { Cost, Stock } from "../config";
import { canPay, pay } from "../economy";
import { GameError, addLog, advance, coolTo, garrisonNow, lootNow, alertNow, reinforceChance, type FSave } from "./engine";
import { clampTrust, factionAt, factionDef, giftCost, isCold, isFriendly, type FactionId } from "./factions";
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
  if (isCold(s, id)) return `The ${factionDef(id).name.replace(/^The /, "")} won't deal with you. Win back some trust first.`;
  return now < w.of[id].dealAt ? `Ready again in ${hours(w.of[id].dealAt - now)} h.` : null;
}
const need = (s: FSave, id: FactionId, now: number) => { const why = dealBlocked(s, id, now); if (why) throw new GameError(why); };

export function giveGift(save: FSave, id: FactionId, now: number): FSave {
  const s = advance(save, now);
  const f = met(s).of[id], cost = giftCost(s, id);
  if (now < f.giftAt) throw new GameError(`They accept another gift in ${hours(f.giftAt - now)} h.`);
  if (f.trust >= GIFT_CAP) throw new GameError("They have enough gifts. From here only what you do counts.");
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  coolTo(s, now);
  s.stock = pay(s.stock, cost);
  f.trust = Math.min(GIFT_CAP, clampTrust(f.trust + GIFT_TRUST));
  for (const other of Object.values(s.factions!.of)) if (other !== f && other.trust > 0) other.trust = Math.max(0, other.trust - GIFT_JEALOUSY);
  f.gifts++;
  f.giftAt = now + GIFT_EVERY_H * H;
  return s;
}

export const marketRate = (s: FSave) => (isFriendly(s, "combine") ? 2 : 4);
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
  const g = garrisonNow(s, coord, now);
  s.intel[coord] = {
    surface: { at: now, owner: def.owner, loot: lootNow(s, coord, now), drones: [g.drones, g.drones], turrets: [g.turrets, g.turrets] },
    defence: { at: now, ...g },
    activity: { at: now, alert: alertNow(s, coord, now), reinforce: reinforceChance(s, coord, now) },
  };
  s.factions!.of.drift.dealAt = now + INTEL_EVERY_H * H;
  return s;
}
