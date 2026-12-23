"use client";

// Your realm: the supply map, your colonies and what each one is for, and the report when you return.

import { useState } from "react";
import { MAX_BREAKTHROUGHS } from "@/game/frontier/breakthroughs";
import * as C from "@/game/frontier/colonies";
import * as F from "@/game/frontier/engine";
import { friendHolds, friendlySystems } from "@/game/frontier/factions";
import { sightOf } from "@/game/frontier/fog";
import { LANES, MAX_COLONIES, ROLES, SYSTEM_BONUS, SYSTEM_COUNT, roleDef, workCost, workSeconds, type ColonyWork, type RoleId } from "@/game/frontier/config";
import { eventDef } from "@/game/frontier/events";
import { siegeBlocked } from "@/game/frontier/finale";
import { PROJECTS, phaseCost, projectBlocked, warOf } from "@/game/frontier/war";
import { planText } from "@/game/frontier/plans";
import { planetAt, sector } from "@/game/frontier/sector";
import type { Stock } from "@/game/config";
import { PlanetArt } from "../art";
import { Countdown, PageHead, Panel, Progress, duration, fmt, when } from "../ui";
import { missing, roleNeeds } from "@/game/frontier/needs";
import { specsOpen } from "@/game/frontier/specs";
import { Needs, useLive } from "./needs";
import { ForceLine, Price } from "./parts";
import { PEOPLE_COLOR } from "./ships";
import { useFrontier, type FView } from "./state";

const income = (i: { metals: number; minerals: number; data: number }) =>
  (["metals", "minerals", "data"] as Stock[]).filter((k) => i[k] > 0).map((k) => `+${fmt(i[k])} ${k[0].toUpperCase()}${k.slice(1)}/h`).join(" · ");

/** What this role would do on this planet at a level, in one line. */
function roleLine(s: F.FSave, coord: string, role: RoleId, level: number) {
  if (role === "mine" || role === "archive") return income(C.roleIncome(s, coord, role, level));
  if (role === "yard") return `Ships ${8 * level}% faster, ${4 * level}% cheaper`;
  if (role === "fortress") return `+${3 * level} turrets here, +${level} on colonies it covers`;
  return `Raids seen ${level} h earlier, quiet scans nearby`;
}

export function RolePicker({ coord, value, onChange }: { coord: string; value: RoleId | null; onChange: (r: RoleId) => void }) {
  const g = useFrontier();
  const live = useLive();
  return (
    <div className="role-grid" role="radiogroup" aria-label="Role">
      {ROLES.map((r) => (
        <button key={r.id} type="button" role="radio" aria-checked={value === r.id} disabled={!!missing(live, roleNeeds(r.id))} className={`role-opt ${value === r.id ? "on" : ""}`} onClick={() => onChange(r.id)}>
          <b>{r.name}</b>
          <span className="muted">{r.blurb}</span>
          <span className="mono teal">{roleLine(g.save, coord, r.id, 1)}</span>
          <Needs needs={roleNeeds(r.id)} />
        </button>
      ))}
    </div>
  );
}

// ---------- supply map ----------

/** Two arms from home (left) to The Bastion (right). */
const POS: Record<number, [number, number]> = { 1: [40, 90], 2: [115, 45], 3: [115, 135], 4: [205, 45], 5: [205, 135], 6: [295, 45], 7: [295, 135], 8: [385, 45], 9: [440, 110] };

function SupplyMap() {
  const g = useFrontier();
  const s = g.save;
  const supplied = C.suppliedSystems(s), see = sightOf(s);
  const held = new Set(C.activeColonies(s).map((c) => C.systemOf(c.coord)));
  const friends = new Set(friendlySystems(s));
  const passes = (n: number) => n === 1 || held.has(n) || friends.has(n);
  const lost = new Set(Object.values(s.colonies).filter((c) => c.occupier).map((c) => C.systemOf(c.coord)));
  const target = s.incoming ? (s.incoming.target ? C.systemOf(s.incoming.target) : 1) : null;
  const open = (n: number) => g.setTarget(sector(s.seed).find((p) => p.system === n && p.owner !== "home")!.coord);
  return (
    <svg className="supply" viewBox="0 0 480 180" role="group" aria-label="Supply map of Sector 7">
      {LANES.filter(([a, b]) => see[a - 1] !== "dark" && see[b - 1] !== "dark").map(([a, b]) => {
        const live = passes(a) && passes(b) && supplied.has(a) && supplied.has(b);
        return <line key={`${a}-${b}`} x1={POS[a][0]} y1={POS[a][1]} x2={POS[b][0]} y2={POS[b][1]} className={live ? "lane-on" : "lane-off"} />;
      })}
      {Array.from({ length: SYSTEM_COUNT }, (_, i) => i + 1).filter((n) => see[n - 1] !== "dark").map((n) => {
        const [x, y] = POS[n], name = see[n - 1] === "open" ? C.nameOfSystem(s, n) : "signal";
        const cut = held.has(n) && !supplied.has(n);
        const count = Object.keys(s.colonies).filter((c) => C.systemOf(c) === n).length;
        const cls = n === 1 ? "home" : cut ? "cut" : held.has(n) ? "mine" : lost.has(n) ? "lost" : friends.has(n) ? "friend" : "";
        return (
          <g key={n} className={`node ${cls} ${target === n ? "hit" : ""}`} role="button" tabIndex={0} aria-label={`${name}: ${n === 1 ? "home, " : ""}${count} ${count === 1 ? "colony" : "colonies"}`}
            onClick={() => open(n)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(n); } }}>
            <circle cx={x} cy={y} r="22" className="touch" />
            <circle cx={x} cy={y} r="14" />
            <text x={x} y={y + 4} className="n">{count || (n === 1 ? "⌂" : "")}</text>
            <text x={x} y={y + 30} className="l">{name}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- colony card ----------

function WorkRow({ c, work }: { c: C.Colony; work: ColonyWork }) {
  const g = useFrontier();
  const now = work === "role" ? c.level : c.bulwark;
  const target = F.workTarget(c, work);
  const max = F.workMax(work);
  const done = target > max;
  const cost = done ? {} : workCost(work, target);
  return (
    <div className="work-row">
      <div className="grow">
        <b>{work === "role" ? roleDef(c.role).name : "Bulwark"}</b> <span className="muted mono">{now}/{max}</span>
        <div className="muted" style={{ fontSize: 12 }}>
          {work === "role" ? (done ? roleLine(g.save, c.coord, c.role, now) : `Level ${target}: ${roleLine(g.save, c.coord, c.role, target)}`) : "+2 turrets per level"}
        </div>
        {!done && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><Price cost={cost} /><span className="muted mono" style={{ fontSize: 12 }}>{duration(workSeconds(work, target) * 1000)}</span></div>}
      </div>
      {done ? <span className="muted mono" style={{ fontSize: 12 }}>{now >= max ? "max" : "queued"}</span> : (
        <button className="btn sm" disabled={c.queue.length >= F.queueLength(g.save) || !g.canAfford(cost)} aria-label={`${work === "role" ? roleDef(c.role).name : "Bulwark"} to level ${target}`} onClick={() => g.run((s, t) => F.developColony(s, c.coord, work, t))}>{c.queue.length >= F.queueLength(g.save) ? "Full" : `To ${target}`}</button>
      )}
    </div>
  );
}

function ColonyCard({ c }: { c: C.Colony }) {
  const g = useFrontier();
  const s = g.save;
  const p = planetAt(s.seed, c.coord)!;
  const [mode, setMode] = useState<"" | "role" | "leave">("");
  const [role, setRole] = useState<RoleId | null>(null);
  const supplied = C.isSupplied(s, c.coord);
  const raid = s.incoming?.target === c.coord;
  const guards = F.shipCount(c.guard);
  const status = c.occupier ? "occupied" : raid ? "under attack" : supplied ? "supplied" : "cut off";
  return (
    <Panel title={<>{p.name} <span className="muted mono" style={{ fontSize: 12 }}>{c.coord}</span></>} meta={<span className={c.occupier || raid ? "danger-text" : supplied ? "teal" : "gold"}>{status}</span>} className={c.occupier || raid ? "danger-panel" : ""}
      fold={`colony.${c.coord}`} open={!!c.occupier || raid} brief={<div className="brief"><span>{roleDef(c.role).name} {c.level} · Bulwark {c.bulwark}</span><span className="muted">{c.queue[0] ? <>building, <Countdown endsAt={c.queue[0].finishesAt} now={g.now} /></> : c.occupier ? "" : "nothing building"}</span></div>}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10 }}>
        <PlanetArt kind={p.kind} id={p.coord} size={72} role={c.role} level={c.level} lost={!!c.occupier} tone={PEOPLE_COLOR[s.race]} />
        <div style={{ fontSize: 13 }}>
          <b style={{ fontWeight: 600 }}>{roleDef(c.role).name}</b>
          <div className="mono" style={{ fontSize: 12 }}>{roleLine(s, c.coord, c.role, c.level)}</div>
        </div>
      </div>
      {c.occupier ? (
        <>
          <p style={{ fontSize: 13, margin: "0 0 10px" }}>The Remnant holds this planet with <ForceLine force={c.occupier} />. Send a fleet to free it.</p>
          <button className="btn primary" style={{ width: "100%" }} onClick={() => g.setTarget(c.coord)}>Free this planet</button>
        </>
      ) : (
        <>
          {!supplied && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>No supply line to home, so {c.role === "fortress" ? "its guns work but nothing else does" : "this planet does nothing for you yet"}. Hold a planet in every system along one route.</p>}
          <WorkRow c={c} work="role" />
          <WorkRow c={c} work="bulwark" />
          {c.queue.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {c.queue.map((j, i) => (
                <div key={j.id} style={{ marginBottom: 6 }}>
                  <div className="queue-line"><span className={i === 0 ? "teal" : "muted"}>{j.work === "role" ? roleDef(c.role).name : "Bulwark"} to {j.targetLevel}</span><Countdown endsAt={j.finishesAt} now={g.now} /></div>
                  {i === 0 && <Progress startedAt={j.startedAt} endsAt={j.finishesAt} now={g.now} />}
                </div>
              ))}
              <button className="linkish muted" onClick={() => g.run((sv, t) => F.cancelColonyWork(sv, c.coord, t), "Last order cancelled and refunded.")}>Cancel last order</button>
            </div>
          )}
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Turrets</dt><dd>{C.turretsAt(s, c.coord)}</dd>
            <dt>Guard</dt><dd><ForceLine force={c.guard} /></dd>
          </dl>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button className="btn sm" onClick={() => g.setTarget(c.coord)}>Send guards</button>
            {guards > 0 && <button className="btn sm" onClick={() => g.run((sv, t) => F.guardHome(sv, c.coord, t), "Guards are flying home.")}>Guards home</button>}
            <button className="btn sm" aria-expanded={mode === "role"} onClick={() => { setMode(mode === "role" ? "" : "role"); setRole(null); }}>Change role</button>
          </div>
          {mode === "role" && (
            <div style={{ marginTop: 10 }}>
              <RolePicker coord={c.coord} value={role} onChange={setRole} />
              <p className="gold" style={{ fontSize: 12, margin: "8px 0" }}>The new role starts at level 1. The Bulwark stays.</p>
              <button className="btn primary" disabled={!role || role === c.role} onClick={() => { if (role && g.run((sv, t) => F.changeRole(sv, c.coord, role, t), "Role changed.")) setMode(""); }}>Change role</button>
            </div>
          )}
        </>
      )}
      <div style={{ marginTop: 10 }}>
        {mode === "leave"
          ? <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button className="btn sm gold" onClick={() => g.run((sv, t) => F.abandonColony(sv, c.coord, t), `${p.name} abandoned.`)}>Yes, give up {p.name}</button><button className="btn sm" onClick={() => setMode("")}>Keep it</button></span>
          : <button className="linkish muted" onClick={() => setMode("leave")}>Give up this planet</button>}
      </div>
    </Panel>
  );
}

function SystemRow({ n }: { n: number }) {
  const g = useFrontier();
  const s = g.save;
  const planets = sector(s.seed).filter((p) => p.system === n && p.owner !== "home");
  const have = planets.filter((p) => (s.colonies[p.coord] && !s.colonies[p.coord].occupier) || friendHolds(s, p.coord)).length;
  const owned = C.ownsSystem(s, n);
  const [name, setName] = useState<string | null>(null);
  return (
    <div className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
      <span className="grow">
        <b style={{ fontWeight: 600 }}>{C.nameOfSystem(s, n)}</b> <span className="muted mono">{have}/{planets.length}</span>
        <div className={owned ? "teal" : "muted"}>{SYSTEM_BONUS[n]}</div>
        {name !== null && (
          <form style={{ display: "flex", gap: 6, marginTop: 6 }} onSubmit={(e) => { e.preventDefault(); if (g.run((sv, t) => F.nameSystem(sv, n, name, t), "Name saved.")) setName(null); }}>
            <input className="field" value={name} maxLength={24} aria-label="System name" onChange={(e) => setName(e.target.value)} />
            <button className="btn sm primary">Save</button>
          </form>
        )}
      </span>
      {owned && name === null && <button className="btn sm" onClick={() => setName(C.nameOfSystem(s, n))}>Name it</button>}
    </div>
  );
}

export function RealmScreen() {
  const g = useFrontier();
  const s = g.save;
  const list = Object.values(s.colonies).sort((a, b) => a.coord.localeCompare(b.coord));
  const extra = C.economyExtra(s);
  return (
    <>
      <PageHead path="realm" title="Your realm" sub="Give every planet one job. Colonies only help you while a chain of your systems connects them to home." />
      <div className="grid g3">
        <Panel title="Supply lines" meta={`${list.length}/${MAX_COLONIES} colonies`} className="span2">
          <SupplyMap />
          <div className="map-key"><span><i className="k-mine" />supplied</span><span><i className="k-cut" />cut off</span><span><i className="k-lost" />occupied</span>{friendlySystems(s).length > 0 && <span><i className="k-friend" />friends</span>}</div>
        </Panel>
        <Panel title="Colonies send home">
          {extra.flat.metals + extra.flat.minerals + extra.flat.data > 0 ? <p className="mono teal" style={{ margin: 0, fontSize: 13 }}>{income(extra.flat)}</p> : (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Nothing yet. Pick a planet on the Map screen, land with at least one lander and choose <b>Claim this planet</b>. The unclaimed planets near home are the easy start.</p>
          )}
          {list.length === 0 && <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={() => g.setView("sector")}>Find a planet</button>}
        </Panel>
        {list.map((c) => <ColonyCard key={c.coord} c={c} />)}
        <Panel fold="systems" title="Whole systems" className="span2">
          <p className="muted" style={{ fontSize: 13, margin: "0 0 6px" }}>Own every planet in a system and you earn its bonus and may name it. Planets of friendly factions count, as long as one is yours.</p>
          <div className="rows">{sightOf(s).map((x, i) => x === "open" && <SystemRow key={i} n={i + 1} />)}</div>
          {sightOf(s).some((x) => x !== "open") && <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>There is more behind the fog.</p>}
        </Panel>
      </div>
    </>
  );
}

// ---------- report on return (4.4) ----------

export function Briefing() {
  const g = useFrontier();
  const b = g.briefing;
  if (!b) return null;
  const s = g.save;
  const news = s.log.filter((l) => l.at > b.at && l.at <= b.until);
  const gain = (["metals", "minerals", "data"] as Stock[]).map((k) => ({ k, n: Math.round(b.now[k] - b.stock[k]) }));
  const todo: { text: string; view: FView; urgent?: boolean }[] = [];
  if (s.incoming) todo.push({ text: `A raid reaches ${s.incoming.target ? planetAt(s.seed, s.incoming.target)?.name : s.homeName} in ${duration(s.incoming.arrivesAt - g.now)}`, view: "command", urgent: true });
  for (const c of Object.values(s.colonies)) if (c.occupier) todo.push({ text: `${planetAt(s.seed, c.coord)?.name} is occupied`, view: "realm", urgent: true });
  for (const f of s.fleets) {
    if (f.phase === "landed") todo.push({ text: `Your fleet on ${f.coord} waits for orders`, view: "command" });
    if (f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer) todo.push({ text: `Reinforcements are heading for ${f.coord}`, view: "command", urgent: true });
  }
  if (s.ending) todo.push({ text: "The season is over: read the report", view: "command" });
  else if (!siegeBlocked({ ...s, levels: g.levels }, g.now)) todo.push({ text: "The Bastion can be attacked", view: "command" });
  if (!s.ending && PROJECTS.some((d) => !projectBlocked(s, d.id) && F.payable(s, phaseCost(warOf(s).projects.find((p) => p.id === d.id)?.done ?? 0)))) todo.push({ text: "You can pay for work on a grand project", view: "projects" });
  if (s.world?.event) todo.push({ text: eventDef(s.world.event.key).title, view: "command" });
  if (s.world?.plan) todo.push({ text: s.world.plan.known ? `${planText(s, s.world.plan)}: that is their plan` : "The Remnant is planning something", view: "command" });
  if (s.world?.unread) todo.push({ text: s.world.unread === 1 ? "A message for you" : `${s.world.unread} messages for you`, view: "factions" });
  if (!s.queues.some((q) => q.kind === "building")) todo.push({ text: "Nothing is being built at your base", view: "base" });
  if (s.lab.offer) todo.push({ text: "A breakthrough waits for your choice", view: "research" });
  else if (!s.lab.study && s.lab.mine.length < MAX_BREAKTHROUGHS) todo.push({ text: "The lab is idle", view: "research" });
  const idle = Object.values(s.colonies).filter((c) => !c.occupier && !c.queue.length && (c.level < F.workMax("role") || c.bulwark < F.workMax("bulwark"))).length;
  if (idle) todo.push({ text: `${idle} ${idle === 1 ? "colony has" : "colonies have"} nothing to build`, view: "realm" });
  if (specsOpen(s).length) todo.push({ text: "A level 5 building waits for its choice", view: "base" });
  if (F.pathOpen(s)) todo.push({ text: "Choose your commander path", view: "command" });
  if (F.shipCount(s.ships) > 0 && !s.fleets.length) todo.push({ text: `${F.shipCount(s.ships)} ships are waiting at home`, view: "sector" });
  return (
    <section className="panel briefing" aria-label="While you were away">
      <div className="panel-h"><h2>While you were away</h2><span className="mono">{duration(b.until - b.at)}</span></div>
      <div className="mono brief-stock">{gain.map(({ k, n }) => <span key={k} className={n < 0 ? "gold" : "teal"}>{n < 0 ? "−" : "+"}{fmt(Math.abs(n))} {k[0].toUpperCase()}{k.slice(1)}</span>)}</div>
      <div className="brief-cols">
        <div>
          <h3 className="sub-h">What happened</h3>
          {news.length === 0 && <div className="empty">A quiet time. Your mines kept working.</div>}
          <div className="rows">{news.slice(0, 7).map((l) => <div key={l.id} className="row" style={{ fontSize: 13, alignItems: "flex-start", padding: "7px 0" }}><span className="grow">{l.text}</span><span className="muted mono" style={{ fontSize: 11 }}>{when(l.at, g.now)}</span></div>)}</div>
          {news.length > 7 && <p className="muted" style={{ fontSize: 12 }}>And {news.length - 7} more, in the log.</p>}
        </div>
        <div>
          <h3 className="sub-h">What needs you</h3>
          {todo.length === 0 && <div className="empty">Nothing. Everything is running.</div>}
          <div className="rows">{todo.map((t) => <button key={t.text} className="row planet-row" style={{ fontSize: 13 }} onClick={() => { g.setView(t.view); g.setBriefing(null); }}><span className={`dot ${t.urgent ? "danger-text" : "teal"}`} /><span className="grow" style={{ textAlign: "left" }}>{t.text}</span><span className="teal">Go</span></button>)}</div>
        </div>
      </div>
      <button className="btn primary" style={{ marginTop: 14 }} onClick={() => g.setBriefing(null)}>Continue</button>
    </section>
  );
}

