// What the season works towards (Plan 5, 3.1 and 5.4): the war stockpile, and grand projects that change the rules.
// Both take what you have too much of late in a season, and both count at The Bastion.

import type { Cost } from "../config";
import { canPay, pay } from "../economy";
import type { RoleId } from "./config";
import { GameError, addLog, advance, coolTo, type FSave } from "./engine";
import { missing, type Need } from "./needs";
import { dayOf } from "./season";
import { planetAt } from "./sector";

const H = 3_600_000;
export type ProjectId = "jump_gate" | "sector_shield" | "deep_array";
export interface Project { id: ProjectId; /** the colony it stands on */ site: string; /** phases that are done */ done: number; /** when the running phase is done */ until?: number }
export interface War {
  /** Stages of the stockpile you filled. */
  chest: number;
  projects: Project[];
  siege: Siege;
  /** Talks with the Remnant, once you opened the channel. */
  talks?: { until: number };
  /** Their last raid has left. */
  last?: boolean;
}
export interface Siege { /** rings you broke */ ring: number; /** what still stands in the current one, and since when it repairs */ drones: number; turrets: number; at: number; /** the ring behind a broken one can be reached from then on */ opens?: number }

export interface ProjectDef { id: ProjectId; name: string; blurb: string; does: string; finale: string; role: RoleId; needs: Need[] }
export const PROJECTS: ProjectDef[] = [
  { id: "jump_gate", name: "Jump Gate", blurb: "A ring of light above a shipyard world, wide enough for a fleet.", does: "All your fleets fly twice as fast.", finale: "+10% strength at The Bastion", role: "yard", needs: [{ building: "shipyard", level: 6 }, { area: "fleet" }] },
  { id: "sector_shield", name: "Sector Shield", blurb: "A fortress that throws its shadow over every world you hold.", does: "Raids are 25% smaller, and everything you defend takes 15% less damage.", finale: "Your fleets lose 20% fewer ships at The Bastion", role: "fortress", needs: [{ building: "gun_platform", level: 6 }, { area: "defence" }] },
  { id: "deep_array", name: "Deep Listening Array", blurb: "Dishes across a whole continent, all pointed at one door.", does: "You know every plan of the Remnant as soon as they make it.", finale: "The Bastion is 15% weaker, and you may be able to talk to it", role: "listening", needs: [{ building: "scanner_array", level: 4 }, { area: "intel" }] },
];
export const projectDef = (id: ProjectId) => PROJECTS.find((p) => p.id === id)!;
export const PHASES = 3;
export const PHASE_H = 24;
export const MAX_PROJECTS = 2;
export const SITE_LEVEL = 3;
export const phaseCost = (done: number): Cost => [{ metals: 7000, minerals: 3000, data: 3000 }, { metals: 14000, minerals: 5000, data: 6000 }, { metals: 24000, minerals: 8000, data: 10000 }][done] ?? {};

export const CHEST_MAX = 10;
export const CHEST_BONUS = 0.03;
export const CHEST_DAY = 5;
export const chestCost = (stage: number): Cost => ({ metals: Math.round(400 * 1.3 ** stage) * 10, minerals: Math.round(120 * 1.3 ** stage) * 10, data: Math.round(120 * 1.3 ** stage) * 10 });

export const newWar = (): War => ({ chest: 0, projects: [], siege: { ring: 0, drones: 0, turrets: 0, at: 0 } });
export const warOf = (s: FSave): War => s.war ?? newWar();

const holds = (s: FSave, p: Project) => { const c = s.colonies[p.site]; return !!c && !c.occupier && c.role === projectDef(p.id).role; };
/** Finished, and its colony is still yours and still does that job. */
export const projectOn = (s: FSave, id: ProjectId) => warOf(s).projects.some((p) => p.id === id && p.done >= PHASES && holds(s, p));
/** Finished but silent, because the planet under it is lost or changed its role. */
export const projectSilent = (s: FSave, p: Project) => p.done >= PHASES && !holds(s, p);
/** Colonies where it could stand. */
export const sites = (s: FSave, id: ProjectId) => Object.values(s.colonies).filter((c) => !c.occupier && c.role === projectDef(id).role && c.level >= SITE_LEVEL && !warOf(s).projects.some((p) => p.site === c.coord));

/** Why you can't start or continue it, or null. Payment is checked apart. */
export function projectBlocked(s: FSave, id: ProjectId): string | null {
  const w = warOf(s), p = w.projects.find((x) => x.id === id), d = projectDef(id);
  if (p?.until) return "Its crews are at work.";
  if (p && p.done >= PHASES) return "It is finished.";
  if (p) return holds(s, p) ? null : `${planetAt(s.seed, p.site)!.name} must be yours, and do the right job, to go on.`;
  if (w.projects.length >= MAX_PROJECTS) return `Only ${MAX_PROJECTS} a season.`;
  return missing(s, d.needs) ?? (sites(s, id).length ? null : `Needs a ${{ yard: "shipyard world", fortress: "fortress", listening: "listening post", mine: "", archive: "" }[d.role]} of level ${SITE_LEVEL}.`);
}

export function buildProject(save: FSave, id: ProjectId, site: string | undefined, now: number): FSave {
  const s = advance(save, now);
  if (s.ending) throw new GameError("This season is over.");
  const why = projectBlocked(s, id);
  if (why) throw new GameError(why);
  let p = s.war!.projects.find((x) => x.id === id);
  const cost = phaseCost(p?.done ?? 0);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  if (!p) {
    const at = sites(s, id).find((c) => !site || c.coord === site);
    if (!at) throw new GameError("It can't stand there.");
    p = { id, site: at.coord, done: 0 };
    s.war!.projects.push(p);
  }
  s.stock = pay(s.stock, cost);
  p.until = now + PHASE_H * H;
  addLog(s, "season", `Work began on phase ${p.done + 1} of the ${projectDef(id).name} at ${planetAt(s.seed, p.site)!.name}.`, now);
  return s;
}
export function finishPhase(s: FSave, p: Project, at: number) {
  coolTo(s, at);
  p.until = undefined;
  p.done++;
  const d = projectDef(p.id);
  addLog(s, "season", p.done >= PHASES ? `The ${d.name} is finished. ${d.does}` : `Phase ${p.done} of the ${d.name} is done.`, at);
}

export const chestOpen = (s: FSave, now: number) => dayOf(s, now) >= CHEST_DAY;
export function fillChest(save: FSave, now: number): FSave {
  const s = advance(save, now), w = s.war!;
  if (s.ending) throw new GameError("This season is over.");
  if (!chestOpen(s, now)) throw new GameError("The stockpile opens in the second act.");
  if (w.chest >= CHEST_MAX) throw new GameError("The stockpile is full.");
  const cost = chestCost(w.chest);
  if (!canPay(s.stock, cost)) throw new GameError("Not enough resources.");
  s.stock = pay(s.stock, cost);
  w.chest++;
  if (w.chest === CHEST_MAX) addLog(s, "season", "The war stockpile is full. There is nothing more to prepare.", now);
  return s;
}
