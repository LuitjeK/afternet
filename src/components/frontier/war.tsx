"use client";

// Projects: what the season works towards. The stockpile, the grand projects, and the three ways it can end
// (Plan 5, 2.2, 2.3, 3.1 and 5.4).

import { useState } from "react";
import * as F from "@/game/frontier/engine";
import type { ShipId } from "@/game/frontier/config";
import { BASTION, RINGS, RING_REPAIR, assault, bonusOf, openTalks, peaceCost, peaceNeeds, readiness, ringNow, siegeBlocked, siegeOpen, theirStrength } from "@/game/frontier/finale";
import { forecastSiege } from "@/game/frontier/forecast";
import { actStart, seasonEnd } from "@/game/frontier/season";
import { planetAt } from "@/game/frontier/sector";
import { CHEST_BONUS, CHEST_MAX, PHASES, PHASE_H, PROJECTS, buildProject, chestCost, chestOpen, fillChest, phaseCost, projectBlocked, projectSilent, sites, warOf, type ProjectDef } from "@/game/frontier/war";
import { Countdown, PageHead, Panel, Progress, duration } from "../ui";
import { APPROACHES, FORMATIONS, RING_FORMATION, RING_HEADSTART, RING_PAUSE } from "@/game/frontier/tactics";
import type { Lead } from "@/game/frontier/raids";
import { LeadPicker, lossCell, oddsCell } from "./command";
import { Needs, useLive } from "./needs";
import { Price, ShipPicker } from "./parts";
import { PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const days = (ms: number) => { const h = Math.max(1, Math.ceil(ms / 3_600_000)); return h >= 48 ? `${Math.floor(h / 24)} days` : `${h} h`; };

function Stockpile() {
  const g = useFrontier(), s = g.save, { chest } = warOf(s), open = chestOpen(s, g.now), cost = chestCost(chest);
  return (
    <Panel title="War stockpile" meta={`${chest}/${CHEST_MAX}`}>
      <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>Fuel, spare hulls and star charts for the last week. Every stage makes your fleets {pct(CHEST_BONUS)} stronger at The Bastion. What goes in doesn&apos;t come out.</p>
      <div className="stages" aria-hidden>{Array.from({ length: CHEST_MAX }, (_, i) => <i key={i} className={i < chest ? "on" : ""} />)}</div>
      {chest >= CHEST_MAX ? <p className="teal" style={{ margin: "12px 0 0", fontSize: 13 }}>Full. +{pct(chest * CHEST_BONUS)} strength.</p> : (
        <div className="act-row">
          <Price cost={cost} />
          <button className="btn primary" disabled={!open || !!s.ending || !g.canAfford(cost)} onClick={() => g.run((sv, t) => fillChest(sv, t), `Stage ${chest + 1} is filled.`)}>{open ? `Fill stage ${chest + 1}` : "Opens on day 6"}</button>
        </div>
      )}
    </Panel>
  );
}

/** Drawn from what is finished: outline first, then light. */
function ProjectArt({ d, done, color }: { d: ProjectDef; done: number; color: string }) {
  const o = (n: number) => (done >= n ? 1 : 0.16);
  return (
    <svg className="project-art" viewBox="0 0 240 110" aria-hidden>
      <rect width="240" height="110" rx="8" fill="#0c0920" />
      {Array.from({ length: 26 }, (_, i) => <circle key={i} cx={(i * 53) % 240} cy={(i * 31) % 78} r={i % 3 ? 0.7 : 1.2} fill="#fff" opacity=".5" />)}
      <path d="M0 96Q120 72 240 96V110H0Z" fill="#211c44" />
      {d.id === "jump_gate" && <g fill="none" stroke={color}><path d="M88 88A40 40 0 1 1 152 88" strokeWidth="5" strokeOpacity={o(1)} /><circle cx="120" cy="56" r="29" strokeWidth="2" strokeDasharray="5 6" strokeOpacity={o(2)} /><circle cx="120" cy="56" r="24" fill={color} fillOpacity={done >= 3 ? 0.35 : 0.04} stroke="none" className={done >= 3 ? "twinkle" : undefined} /></g>}
      {d.id === "sector_shield" && <g fill="none" stroke={color}><path d="M106 88V56H134V88M112 56V44H128V56" strokeWidth="3" strokeOpacity={o(1)} /><path d="M40 90A80 70 0 0 1 200 90" strokeWidth="2.5" strokeOpacity={o(2)} /><path d="M20 90A100 86 0 0 1 220 90Z" fill={color} fillOpacity={done >= 3 ? 0.14 : 0.02} strokeOpacity={o(3)} /></g>}
      {d.id === "deep_array" && <g fill="none" stroke={color}>{[60, 120, 180].map((x, i) => <g key={x} strokeOpacity={o(i + 1)}><path d={`M${x} 90V66`} strokeWidth="3" /><path d={`M${x - 24} 50A26 26 0 0 0 ${x + 24} 50Z`} strokeWidth="2.4" fill={color} fillOpacity={done > i ? 0.35 : 0.03} /></g>)}{done >= 3 && [14, 24, 34].map((r) => <path key={r} d={`M${120 - r} ${38 - r / 3}Q120 ${22 - r} ${120 + r} ${38 - r / 3}`} strokeWidth="1.6" className="art-wave" />)}</g>}
    </svg>
  );
}

function ProjectCard({ d }: { d: ProjectDef }) {
  const g = useFrontier(), live = useLive(), s = g.save;
  const p = warOf(s).projects.find((x) => x.id === d.id), spots = sites(live, d.id);
  const [pick, setPick] = useState("");
  const site = p?.site ?? (spots.some((c) => c.coord === pick) ? pick : spots[0]?.coord);
  const why = projectBlocked(live, d.id), done = p?.done ?? 0, cost = phaseCost(done), silent = !!p && projectSilent(s, p);
  return (
    <Panel title={d.name} meta={done >= PHASES ? (silent ? <span className="danger-text">silent</span> : <span className="teal">working</span>) : p ? `phase ${done + (p.until ? 1 : 0)} of ${PHASES}` : "not started"}>
      <ProjectArt d={d} done={done} color={PEOPLE_COLOR[s.race]} />
      <p className="muted" style={{ margin: "10px 0 6px", fontSize: 13 }}>{d.blurb}</p>
      <p style={{ margin: "0 0 4px", fontSize: 13 }}>{d.does}</p>
      <p className="teal" style={{ margin: "0 0 10px", fontSize: 13 }}>{d.finale}.</p>
      {silent && <p className="danger-text" style={{ fontSize: 13, margin: "0 0 8px" }}>{planetAt(s.seed, p!.site)!.name} is lost or changed its role. Until that is put right it does nothing.</p>}
      {done < PHASES && !p?.until && <>
        {!p && <Needs needs={d.needs} />}
        {why && (p || !why.startsWith("Needs")) && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>{why}</p>}
        {!p && spots.length === 0 && (!why || why.startsWith("Needs")) && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>Needs a {d.role === "yard" ? "shipyard world" : d.role === "fortress" ? "fortress" : "listening post"} of level 3 to stand on.</p>}
        {!p && spots.length > 1 && <label className="order-pick">Where<select className="field" value={site} onChange={(e) => setPick(e.target.value)}>{spots.map((c) => <option key={c.coord} value={c.coord}>{planetAt(s.seed, c.coord)!.name}</option>)}</select></label>}
        <div className="act-row">
          <span><Price cost={cost} /> <span className="muted mono" style={{ fontSize: 12 }}>{PHASE_H} h</span></span>
          <button className="btn primary" disabled={!!why || !!s.ending || !g.canAfford(cost)} onClick={() => g.run((sv, t) => buildProject(sv, d.id, site, t), `Phase ${done + 1} has begun.`)}>{p ? `Phase ${done + 1}` : "Begin"}</button>
        </div>
      </>}
      {p?.until && <><div className="queue-line"><span className="teal">Phase {done + 1} at {planetAt(s.seed, p.site)!.name}</span><Countdown endsAt={p.until} now={g.now} /></div><Progress startedAt={p.until - PHASE_H * 3_600_000} endsAt={p.until} now={g.now} /></>}
      {p && done >= PHASES && !silent && <p className="muted" style={{ fontSize: 12, margin: 0 }}>At {planetAt(s.seed, p.site)!.name}. Keep that world.</p>}
    </Panel>
  );
}

function Strength() {
  const s = useFrontier().save;
  return (
    <dl className="kv strength">
      {readiness(s).map((r) => <div key={r.label}><dt>{r.label} <span className="muted">{r.from}</span></dt><dd className={r.share ? "teal" : "muted"}>+{pct(r.share)}</dd></div>)}
      <div><dt><b>Together</b></dt><dd className="teal">+{pct(bonusOf(s))}</dd></div>
      <div><dt><b>The Bastion</b> <span className="muted">{theirStrength(s).from}</span></dt><dd className={theirStrength(s).share ? "gold" : "muted"}>+{pct(theirStrength(s).share)}</dd></div>
    </dl>
  );
}

/** The siege of The Bastion, in the last act. */
export function SiegePanel() {
  const g = useFrontier(), s = g.save, w = warOf(s);
  const [send, setSend] = useState<Record<ShipId, number>>(F.fleetSet({}));
  const [lead, setLead] = useState<Lead>({});
  if (!siegeOpen(s, g.now)) return null;
  const ring = ringNow(s, g.now), why = siegeBlocked(withLevels(s, g.levels), g.now), fuel = F.fleetFuel(s, BASTION, send), out = s.fleets.find((f) => f.siege && f.phase === "out");
  if (!ring) return null;
  const all = APPROACHES.map((a) => ({ id: a.id, odds: forecastSiege(s, send, g.now, { ...lead, approach: a.id }), wait: F.approachFor(s, { ...lead, approach: a.id }).wait })), form = RING_FORMATION[w.siege.ring], last = w.siege.ring === RINGS.length - 1;
  const flight = F.flightMinutes(s, BASTION, send, false, lead.captain) * 60_000;
  const them = F.power({ drone: ring.drones, turret: ring.turrets }), b = bonusOf(s), you = Math.round(F.power(send) * (1 + 0.75 * b));
  return (
    <Panel className="span2 danger-panel" title={<span className="danger-text">The siege of The Bastion</span>} meta={`${days(seasonEnd(s) - g.now)} left`}>
      <div className="rings">{RINGS.map((r, i) => <div key={r.name} className={i < w.siege.ring ? "broken" : i === w.siege.ring ? "now" : ""}><b>{r.name}</b><span className="muted">{i < w.siege.ring ? "broken" : r.text}</span></div>)}</div>
      {w.talks ? <p style={{ margin: "12px 0 0", fontSize: 14 }}>The channel is open. In <Countdown endsAt={w.talks.until} now={g.now} /> they give their answer. Until then nobody shoots.</p> : <>
        <dl className="kv" style={{ margin: "12px 0" }}>
          <dt>In the way</dt><dd>{ring.drones} drones · {ring.turrets} turrets</dd>
          <dt>Their power</dt><dd className="gold">{them}</dd>
          <dt>Your power, with +{pct(b)} strength</dt><dd className="teal">{you}</dd>
          <dt>There in</dt><dd>{duration(flight)}</dd>
        </dl>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>What you shoot down stays down, but they repair {Math.round(RING_REPAIR * FORMATIONS[form].ring.repair * 100)}% of this ring a day. Several attacks in a row work too. After a broken ring you need time to clear a way to the next.</p>
        {out ? <p className="teal" style={{ margin: 0, fontSize: 13 }}>Your fleet gets there in <Countdown endsAt={out.arrivesAt} now={g.now} />.</p> : why ? <p className="gold" style={{ margin: 0, fontSize: 13 }}>{why}</p> : F.shipCount(s.ships) === 0 ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>No ships at home.</p> : <>
          <ShipPicker value={send} onChange={setSend} max={s.ships} />
          <div style={{ marginTop: 12 }}><LeadPicker value={lead} onChange={setLead} formation={form} unknown="" where="ring" rows={[
            { label: "You break it", cells: all.map((o) => oddsCell(o.odds?.win)) },
            { label: "Ships lost", cells: all.map((o) => lossCell(o.odds)) },
            { label: "Fight in", cells: all.map((o) => duration(flight + o.wait * 3_600_000)) },
            ...(last ? [] : [{ label: "Next ring opens", cells: all.map((o) => `${RING_PAUSE[o.id]} h later`) }, { label: "Next ring", cells: all.map((o) => (o.id === "precision" ? `${Math.round(RING_HEADSTART * 100)}% weaker` : "untouched")) }]),
          ]} /></div>
          <div className="act-row"><Price cost={fuel} /><button className="btn primary" disabled={!F.shipCount(send) || !lead.approach || !g.canAfford(fuel)} onClick={() => { if (g.run((sv, t) => assault(sv, send, t, undefined, lead), "The fleet is on its way to The Bastion.")) { setSend(F.fleetSet({})); setLead({}); } }}>{lead.approach ? `Attack ${RINGS[w.siege.ring].name.replace(/^The/, "the")}` : "Pick how you attack"}</button></div>
        </>}
      </>}
    </Panel>
  );
}
const withLevels = (s: F.FSave, levels: Record<string, number>): F.FSave => ({ ...s, levels });

function Endings() {
  const g = useFrontier(), s = g.save, w = warOf(s), needs = peaceNeeds(s), open = siegeOpen(s, g.now), ready = needs.every((n) => n.ok), gone = needs.some((n) => n.lost || (n.text.startsWith("Leave") && !n.ok));
  return (
    <Panel title="Three ways this can end" meta={s.ending ? "over" : open ? "now" : `from day 23, in ${days(actStart(s, 4) - g.now)}`} className="span2">
      <div className="ways">
        <div>
          <h3>Break The Bastion</h3>
          <p>In the last week your fleets can attack its three rings, one after the other. This is what helps you there:</p>
          <Strength />
          {open && <button className="btn" onClick={() => g.setView("command")}>Go to the siege</button>}
        </div>
        <div>
          <h3>A rare peace</h3>
          <p>{gone ? "They have seen what you take. This season they won't talk to you." : "The Remnant only talks to somebody who looks, and hardly touches anything."}</p>
          <ul className="checks">{needs.map((n) => <li key={n.text} className={n.ok ? "teal" : n.lost ? "danger-text" : "muted"}>{n.ok ? "✓" : n.lost ? "✕" : "○"} {n.text}</li>)}</ul>
          {!gone && !w.talks && <div className="act-row"><Price cost={peaceCost} /><button className="btn" disabled={!open || !ready || !g.canAfford(peaceCost)} onClick={() => g.run((sv, t) => openTalks(sv, t), "The channel is open.")}>Open a channel</button></div>}
        </div>
        <div>
          <h3>Hold out</h3>
          <p>Still standing on day 28 is an ending too. Expect one last raid on your base in the final days. You can&apos;t lose your base, and there is always a next season.</p>
        </div>
      </div>
    </Panel>
  );
}

export function ProjectsScreen() {
  const n = warOf(useFrontier().save).projects.length;
  return (
    <>
      <PageHead path="projects" title="Projects" sub="What all of this is for. Each grand project changes the rules, and you have time for two." />
      <div className="grid g3">
        <Endings />
        <Stockpile />
        {PROJECTS.map((d) => <ProjectCard key={d.id} d={d} />)}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>{n} of 2 grand projects begun.</p>
    </>
  );
}
