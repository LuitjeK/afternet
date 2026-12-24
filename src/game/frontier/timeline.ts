// What is coming (Plan 6, 5.1): everything with a clock on it, in one list, soonest first.

import { roleDef, scanDef, UNITS, ALL_FBUILDINGS, type ShipId } from "./config";
import { LANDING_WAIT_H } from "./config";
import { theName, type FSave } from "./engine";
import { nameOfSystem } from "./colonies";
import { ACTS, actStart, seasonEnd } from "./season";
import { coordOf, planetAt } from "./sector";
import { rivalDef } from "./rivals";
import { SECRETS, secretsOf } from "./secrets";
import { sightAt } from "./fog";
import { findUntil } from "./finds";
import { PLAN_TITLE } from "./plans";
import { GENERALS } from "./generals";
import { SHIFTS } from "./kinds";
import { RINGS } from "./finale";

const H = 3_600_000;
export interface Coming { id: string; at: number; kind: "threat" | "fleet" | "scan" | "work" | "season"; text: string; /** a planet it is about */ coord?: string; view?: "base" | "fleet" | "research" | "projects" | "command" | "factions" }

export function coming(s: FSave, now: number): Coming[] {
  const out: Coming[] = [], w = s.world, name = (c: string) => planetAt(s.seed, c)?.name ?? c;
  if (s.incoming) out.push({ id: s.incoming.id, at: s.incoming.arrivesAt, kind: "threat", text: `${s.incoming.rival ? rivalDef(s.incoming.rival).short : "Raid"} ${s.incoming.rival ? "comes for" : "on"} ${s.incoming.target ? name(s.incoming.target) : s.homeName}`, view: "command" });
  for (const f of s.factions?.flights ?? []) out.push({ id: f.id, at: f.arrivesAt, kind: "fleet", text: f.kind === "convoy" ? `A convoy from ${theName(f.who)}` : `Ships of ${theName(f.who)} meet the raid`, view: "factions" });
  for (const p of w?.plans ?? []) out.push({ id: p.id, at: p.until, kind: "threat", text: PLAN_TITLE[p.kind], ...(p.known ? { coord: p.staging } : { view: "command" as const }) });
  if (w?.front.next && sightAt(s, w.front.next.coord) === "open") out.push({ id: "front", at: w.front.next.at, kind: "threat", text: `${w.front.next.dig ? "They dig in on" : "The front reaches"} ${name(w.front.next.coord)}`, coord: w.front.next.coord });
  else if (w?.front.next) out.push({ id: "front", at: w.front.next.at, kind: "threat", text: "The front moves", view: "command" });
  if (w?.blockade) out.push({ id: "blockade", at: w.blockade.until, kind: "threat", text: `Blockade of ${nameOfSystem(s, w.blockade.system)} ends`, view: "command" });
  if (w?.event) out.push({ id: "event", at: w.event.until, kind: "season", text: "Answer needed", view: "command" });
  for (const d of GENERALS) { const l = w?.lords?.[d.id]; if (l && !l.goneUntil && !l.raid && sightAt(s, l.coord) === "open") out.push({ id: `lord${d.id}`, at: l.here ? l.leavesAt : l.arrivesAt, kind: "threat", text: `${d.name.split(" ").at(-1)} ${l.here ? "leaves" : "reaches"} ${name(l.coord)}`, coord: l.coord }); }
  for (const x of w?.shifts ?? []) out.push({ id: `shift${x.coord}`, at: x.on ? x.until : x.from, kind: "season", text: x.on ? `${name(x.coord)} is calm again` : `${SHIFTS[x.id].name} on ${name(x.coord)}`, coord: x.coord });
  for (const x of secretsOf(s)) if (x.stage === 2 || x.stage === 3) out.push({ id: `sky${x.id}`, at: x.stage === 2 ? x.at : x.until, kind: "season", text: x.stage === 2 ? SECRETS[x.id].name : `${SECRETS[x.id].name}: over`, view: "command" });
  if (w?.leviathan && !s.ending) { const l = w.leviathan, where = sightAt(s, coordOf(l.system, 1)) === "dark" ? "the fog" : nameOfSystem(s, l.system); out.push({ id: "leviathan", at: l.here ? l.leavesAt : l.arrivesAt, kind: "season", text: l.here ? `The Leviathan leaves ${where}` : `The Leviathan reaches ${where}`, view: "command" }); }
  for (const f of s.fleets) {
    const c = f.coord;
    if (f.phase === "out") out.push({ id: f.id, at: f.arrivesAt, kind: "fleet", text: f.hunt ? "Your ambush meets the raid" : f.find ? "Fleet reaches the signal" : f.siege ? `Fleet at ${RINGS[s.war?.siege.ring ?? 0]?.name ?? "The Bastion"}` : `Fleet lands on ${name(c)}`, view: "fleet" });
    else if (f.phase === "back") out.push({ id: f.id, at: f.returnsAt!, kind: "fleet", text: "Fleet comes home", view: "fleet" });
    else if (f.phase === "holding") out.push({ id: f.id, at: f.claim!.until, kind: "fleet", text: `${name(c)} becomes yours`, view: "fleet" });
    else if (f.phase === "exploring") out.push({ id: f.id, at: findUntil(f), kind: "fleet", text: "Your fleet asks what to do", view: "command" });
    else if (f.phase === "landed" && !f.waitClaim) out.push({ id: f.id, at: (f.landedAt ?? f.arrivesAt) + LANDING_WAIT_H * H, kind: "fleet", text: `Orders on ${name(c)} expire`, view: "command" });
  }
  // Scans come by the dozen: together they are one line, so they never hide a threat.
  const [scan] = [...s.scans].sort((a, b) => a.finishesAt - b.finishesAt);
  if (scan) out.push({ id: scan.id, at: scan.finishesAt, kind: "scan", text: s.scans.length > 1 ? `First of ${s.scans.length} scans` : `${scanDef(scan.kind).name} of ${scan.coord}`, coord: scan.coord });
  for (const q of s.queues) out.push({ id: q.id, at: q.finishesAt, kind: "work", text: q.kind === "ship" ? `${q.count} ${UNITS[q.target as ShipId].name}${q.count === 1 ? "" : "s"}` : `${ALL_FBUILDINGS.find((b) => b.id === q.target)?.name} ${q.targetLevel}`, view: "base" });
  for (const c of Object.values(s.colonies)) { const j = c.queue[0]; if (j) out.push({ id: j.id, at: j.finishesAt, kind: "work", text: `${name(c.coord)}: ${j.work === "role" ? roleDef(c.role).name : "Bulwark"} ${j.targetLevel}`, coord: c.coord }); }
  if (s.lab.study) out.push({ id: "study", at: s.lab.study.finishesAt, kind: "work", text: "Breakthrough", view: "research" });
  for (const p of s.war?.projects ?? []) if (p.until) out.push({ id: p.id, at: p.until, kind: "work", text: `Project phase ${p.done + 1}`, view: "projects" });
  if (!s.ending) {
    const next = ACTS[s.season.act];
    out.push(next ? { id: "act", at: actStart(s, next.id), kind: "season", text: `Act ${next.id}: ${next.name}`, view: "command" } : { id: "end", at: seasonEnd(s), kind: "season", text: "The season ends", view: "command" });
  }
  return out.filter((x) => x.at > now).sort((a, b) => a.at - b.at);
}
