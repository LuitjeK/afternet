// Joint attacks (Plan 4, 3.4): a friendly faction flies along, you arrive together and share the loot.
// The partner is just a second set of ships on one fleet, so another player could take that place later.

import { SHIP_IDS, type ShipId } from "./config";
import { fleetSet, power, shipCount, type FSave, type Fleet, type Ships } from "./engine";
import type { BattleResult } from "./combat";
import { busyWith } from "./neighbours";
import { FRIENDLY, factionDef, isAlly, isBetrayed, trustOf, type FactionId } from "./factions";

const H = 3_600_000;
export interface Partner { id: FactionId; ships: Ships; /** their part of the loot, fixed when you land */ cut?: number }

/** What they bring for each point of power you send, and what kind of ships. */
const BRINGS: Record<FactionId, { share: number; mix: Partial<Record<ShipId, number>> }> = {
  combine: { share: 0.5, mix: { escort: 1 } },
  clans: { share: 0.8, mix: { escort: 0.5, striker: 0.5 } },
  drift: { share: 0.4, mix: { striker: 1 } },
};
export const ALLY_BONUS = 0.3;
export const JOINT_EVERY_H = 48;
export const JOINT_WON = 5;
export const JOINT_LOST = 4;
export const JOINT_LEFT = 4;
/** The Combine takes half of what it has a right to, and the Drift keeps half the calls for help from getting out. */
const CUT: Record<FactionId, number> = { combine: 0.5, clans: 1, drift: 1 };
export const jointHush = (p?: Partner) => (p?.id === "drift" ? 0.5 : 1);
export const JOINT_TRAIT: Record<FactionId, string> = {
  combine: "They ask only half their share of the loot.",
  clans: "They bring the largest fleet.",
  drift: "They halve the chance of a call for help.",
};

export function jointBlocked(s: FSave, id: FactionId, now: number): string | null {
  if (!s.factions || isBetrayed(s, id) || trustOf(s, id) < FRIENDLY) return `needs ${FRIENDLY} trust`;
  const busy = busyWith(s, id);
  if (busy) return busy;
  const at = s.factions.of[id].jointAt ?? 0;
  return now < at ? `ready in ${Math.max(1, Math.ceil((at - now) / H))} h` : null;
}

/** The ships they would send next to yours. A bigger fleet of yours brings a bigger one of theirs. */
export function partnerShips(s: FSave, id: FactionId, send: Partial<Ships>): Ships {
  const { share, mix } = BRINGS[id], budget = power(send) * (share + (isAlly(s, id) ? ALLY_BONUS : 0));
  return fleetSet(Object.fromEntries((Object.entries(mix) as [ShipId, number][]).map(([k, m]) => [k, Math.round((budget * m) / power({ [k]: 1 }))])));
}

/** Their part of the loot: by what each of you brought. */
export function cutOf(id: FactionId, own: Partial<Ships>, theirs: Partial<Ships>) {
  const a = power(own), b = power(theirs);
  return b > 0 ? (b / (a + b)) * CUT[id] : 0;
}

export const allShips = (f: Pick<Fleet, "ships" | "partner">): Ships => fleetSet(Object.fromEntries(SHIP_IDS.map((k) => [k, f.ships[k] + (f.partner?.ships[k] ?? 0)])));

/** Split the losses of a joint battle by ship type, in proportion. Returns your side; the partner's ships are updated. */
export function splitBattle(f: Pick<Fleet, "ships" | "partner">, res: BattleResult): BattleResult {
  const p = f.partner;
  if (!p) return res;
  const lost: Partial<Ships> = {}, end: Partial<Ships> = {};
  for (const k of SHIP_IDS) {
    const both = f.ships[k] + p.ships[k], gone = res.attacker.lost[k] ?? 0;
    const theirs = both ? Math.round((gone * p.ships[k]) / both) : 0;
    p.ships[k] -= theirs;
    lost[k] = gone - theirs;
    end[k] = f.ships[k] - lost[k]!;
  }
  // Won, but only their ships are left: they pull one of yours out, so the landing stays yours.
  if (res.won && shipCount(end) === 0) {
    const k = SHIP_IDS.find((x) => f.ships[x] > 0)!;
    end[k] = 1;
    lost[k]! -= 1;
  }
  return { ...res, attacker: { start: { ...f.ships }, end, lost } };
}

export const partnerName = (p: Partner) => factionDef(p.id).name;
