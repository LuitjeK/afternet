"use client";

// Frontier screens: Command (what needs you now), Base, Research, Sector (scan and attack),
// Fleet, Reports, Profile. They read the save directly and act through the pure engine.

import { Fragment, useEffect, useState } from "react";
import { buildingCost, buildingSeconds, maxLevel, productionAt, techCost, techSeconds } from "@/game/config";
import * as F from "@/game/frontier/engine";
import { ECON_BUILDINGS, FRONTIER_BUILDINGS, FRONTIER_TECHS, HEAT_ATTACK_AT, MAX_ALERT, MAX_HEAT, MAX_SHIP_BATCH, SCANS, SHIP_IDS, SYSTEM_COUNT, UNITS, shipDef, type ShipId, type UnitId } from "@/game/frontier/config";
import type { Force } from "@/game/frontier/combat";
import { HOME_COORD, systemName } from "@/game/frontier/sector";
import { exportCode, importFrontierCode, badCodeMessage, readClipboard, wipeFrontier } from "@/game/storage";
import { PlanetArt } from "../art";
import { CostLine, Countdown, PageHead, Panel, Progress, RewardLine, duration, fmt, when } from "../ui";
import { useFrontier, type FView } from "./state";
import { switchRun } from "./FShell";
import * as I from "../icons";

const H = 3_600_000;

export function ForceLine({ force, empty = "none" }: { force: Force; empty?: string }) {
  const parts = (Object.keys(force) as UnitId[]).filter((k) => (force[k] ?? 0) > 0).map((k) => `${force[k]} ${UNITS[k].name}${force[k] === 1 ? "" : "s"}`);
  return <span className="mono" style={{ fontSize: 12 }}>{parts.join(" · ") || empty}</span>;
}

const ago = (ms: number) => (ms < 60_000 ? "just now" : `${duration(ms)} ago`);
const range = ([lo, hi]: [number, number]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

// ---------- shared panels ----------

function HeatMeter() {
  const g = useFrontier();
  const heat = F.heatNow(g.save, g.now);
  return (
    <Panel title="Remnant heat" meta={`${heat.toFixed(1)} / ${MAX_HEAT}`}>
      <div className="heat">
        <i style={{ width: `${(heat / MAX_HEAT) * 100}%` }} />
        <b style={{ left: `${(HEAT_ATTACK_AT / MAX_HEAT) * 100}%` }} title="They attack from here" />
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>
        Every fight and every plunder makes the Remnant angrier. At {HEAT_ATTACK_AT} they send a raid at your base. Heat cools by 1 a day; sabotage cools it faster.
        {" "}Their raids take {F.raidEtaHours(g.tech)} h to arrive and get faster as your research grows.
      </p>
    </Panel>
  );
}

function Incoming() {
  const g = useFrontier();
  const r = g.save.incoming;
  if (!r) return null;
  const home = F.homeForce(g.save);
  const away = g.save.fleets.filter((f) => f.phase !== "home");
  return (
    <Panel title={<span className="danger-text">Incoming raid</span>} meta={<Countdown endsAt={r.arrivesAt} now={g.now} />} className="span2 danger-panel">
      <Progress startedAt={r.launchedAt} endsAt={r.arrivesAt} now={g.now} tone="gold" />
      <dl className="kv" style={{ marginTop: 12 }}>
        <dt>Remnant force</dt><dd><ForceLine force={r.force} /></dd>
        <dt>Their power</dt><dd>{F.power(r.force)}</dd>
        <dt>Defending your base</dt><dd><ForceLine force={home} /></dd>
        <dt>Your power at home</dt><dd className={F.power(home) >= F.power(r.force) ? "teal" : "gold"}>{F.power(home)}{g.levels.shield_generator ? ` + shield ${g.levels.shield_generator * 10}%` : ""}</dd>
        <dt>Arrives</dt><dd>{when(r.arrivesAt, g.now)}</dd>
      </dl>
      <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
        Surviving raiders take up to 30% of each stockpile. Buildings are never harmed. {away.length > 0 ? `${away.length} fleet${away.length === 1 ? " is" : "s are"} away: recall them on the Fleet screen to help defend.` : "Build escorts, Gun Platforms or a Shield Generator before they arrive."}
      </p>
    </Panel>
  );
}

function ReinforceCard({ f }: { f: F.Fleet }) {
  const g = useFrontier();
  const [extra, setExtra] = useState<Record<ShipId, number>>({ escort: 0, striker: 0, lander: 0 });
  const r = f.reinforce!;
  return (
    <Panel title={<span className="gold">Reinforcements at {f.coord}</span>} meta={<>arrive in <Countdown endsAt={f.arrivesAt} now={g.now} /></>} className="span2 event-card">
      <p style={{ margin: "0 0 8px" }}>{r.drones} Remnant drones are racing to defend {f.coord}. They will be there when your fleet lands.</p>
      <dl className="kv" style={{ marginBottom: 10 }}>
        <dt>Your fleet</dt><dd><ForceLine force={f.ships} /></dd>
        <dt>Extra drones</dt><dd className="gold">+{r.drones}</dd>
      </dl>
      <div className="choices">
        <button className="btn" onClick={() => g.run((s, t) => F.answerReinforcements(s, f.id, "press", t), "Pressing on.")}>Press on</button>
        <button className="btn" onClick={() => g.run((s, t) => F.answerReinforcements(s, f.id, "retreat", t), "Fleet turned back.")}>Turn back</button>
      </div>
      {F.shipCount(g.save.ships) > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Or send more ships from home on afterburners (double fuel). They arrive together.</div>
          <ShipPicker value={extra} onChange={setExtra} max={g.save.ships} />
          <button className="btn primary" style={{ marginTop: 8 }} disabled={F.shipCount(extra) === 0} onClick={() => g.run((s, t) => F.answerReinforcements(s, f.id, "boost", t, extra), "Reinforcements of your own are on their way.")}>Send {F.shipCount(extra)} more</button>
        </div>
      )}
    </Panel>
  );
}

function LandingCard({ f }: { f: F.Fleet }) {
  const g = useFrontier();
  const opts = F.landingOptions(g.save, f, g.now);
  const p = F.planets(g.save).find((x) => x.coord === f.coord)!;
  return (
    <Panel title={<span className="teal">Landed on {p.name}</span>} meta={f.coord} className="span2 event-card">
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 10 }}>
        <PlanetArt kind={p.kind} id={p.coord} size={56} />
        <div style={{ fontSize: 13 }}>Your fleet holds the surface: <ForceLine force={f.ships} />. Orders expire in <Countdown endsAt={(f.landedAt ?? f.arrivesAt) + 12 * H} now={g.now} />, then your commander plunders if possible.</div>
      </div>
      <div className="rows">
        {opts.map((o) => (
          <div key={o.id} className="row" style={{ alignItems: "flex-start" }}>
            <span className="grow" style={{ fontSize: 13 }}><b style={{ fontWeight: 600, opacity: o.ok ? 1 : 0.5 }}>{o.label}</b><div className={o.ok ? "muted" : "muted dim"}>{o.ok ? o.text : o.why}</div></span>
            <button className={`btn sm ${o.id === "plunder" && o.ok ? "primary" : ""}`} disabled={!o.ok} onClick={() => g.run((s, t) => F.chooseLanding(s, f.id, o.id, t))}>{o.ok ? "Choose" : "Locked"}</button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Decisions() {
  const g = useFrontier();
  return (
    <>
      {g.save.fleets.filter((f) => f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer).map((f) => <ReinforceCard key={f.id} f={f} />)}
      {g.save.fleets.filter((f) => f.phase === "landed").map((f) => <LandingCard key={f.id} f={f} />)}
    </>
  );
}

function FleetRows() {
  const g = useFrontier();
  const fleets = g.save.fleets.filter((f) => f.phase !== "home");
  if (!fleets.length) return <div className="empty">No fleets out. Pick a target on the Sector screen.</div>;
  return (
    <div className="rows">
      {fleets.map((f) => {
        const end = f.phase === "out" ? f.arrivesAt : f.phase === "back" ? f.returnsAt! : (f.landedAt ?? f.arrivesAt) + 12 * H;
        const start = f.phase === "out" ? f.launchedAt : f.phase === "back" ? f.backAt ?? f.arrivesAt : f.landedAt ?? f.arrivesAt;
        const label = f.phase === "out" ? `To ${f.coord}` : f.phase === "back" ? `Back from ${f.coord}` : `On ${f.coord}, waiting for orders`;
        return (
          <div className="row" key={f.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
              <span><b style={{ fontWeight: 500 }}>{label}</b>{f.reinforce?.seen && f.phase === "out" && <span className="chip gold" style={{ marginLeft: 6 }}>+{f.reinforce.drones} drones</span>}<div><ForceLine force={f.ships} /></div></span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <Countdown endsAt={end} now={g.now} />
                {f.phase === "out" && <button className="btn sm" onClick={() => g.run((s, t) => F.recall(s, f.id, t), "Fleet turned back.")}>Recall</button>}
              </span>
            </div>
            <Progress startedAt={start} endsAt={end} now={g.now} tone={f.phase === "back" ? "blue" : "gold"} />
            {f.phase === "back" && (f.cargo.metals + f.cargo.minerals + f.cargo.data > 0) && <RewardLine reward={f.cargo} />}
          </div>
        );
      })}
    </div>
  );
}

function Running() {
  const g = useFrontier();
  const items = [
    ...g.save.queues.filter((q) => q.finishesAt > g.now).map((q) => ({ id: q.id, label: q.kind === "ship" ? `${q.count} × ${UNITS[q.target as ShipId].name}` : q.kind === "building" ? `${nameOfBuilding(q.target)} → ${q.targetLevel}` : `${FRONTIER_TECHS.find((t) => t.id === q.target)?.name} ${q.targetLevel}`, start: q.startedAt, end: q.finishesAt })),
    ...g.save.scans.map((j) => ({ id: j.id, label: `${SCANS.find((x) => x.id === j.kind)!.name} of ${j.coord}`, start: j.startedAt, end: j.finishesAt })),
  ];
  if (!items.length) return <div className="empty">Nothing is being built, researched or scanned.</div>;
  return (
    <div className="rows">
      {items.map((i) => (
        <div className="row" key={i.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{i.label}</span><Countdown endsAt={i.end} now={g.now} /></div>
          <Progress startedAt={i.start} endsAt={i.end} now={g.now} />
        </div>
      ))}
    </div>
  );
}

const nameOfBuilding = (id: string) => [...ECON_BUILDINGS, ...FRONTIER_BUILDINGS].find((b) => b.id === id)?.name ?? id;

function Objectives() {
  const g = useFrontier();
  const open = F.F_OBJECTIVES.filter((o) => !g.save.objectivesDone.includes(o.id));
  return (
    <Panel title="Objectives" meta={`${g.save.objectivesDone.length}/${F.F_OBJECTIVES.length}`}>
      {open.length === 0 && <div className="empty">Sector 7 has nothing left to prove to you. Colonies and the heart of the Bastion come in a later update.</div>}
      <div className="rows">
        {open.slice(0, 4).map((o, i) => (
          <div key={o.id} className="row" style={{ alignItems: "flex-start" }}>
            <span className="grow" style={{ fontSize: 13, opacity: i === 0 ? 1 : 0.7 }}>{o.text}<div><RewardLine reward={o.reward} /></div></span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ---------- Command ----------

export function CommandScreen() {
  const g = useFrontier();
  const s = g.save;
  const away = g.now - s.lastVisit;
  return (
    <>
      <PageHead path={`command/${HOME_COORD}`} title={<>Commander <span className="teal">{s.alias}</span></>}
        sub={away > 15 * 60_000 ? `You were away for ${duration(away)}. ${s.homeName} kept working.` : `${s.homeName} · ${HOME_COORD} · Sector 7`} />
      <div className="grid g3">
        <Incoming />
        <Decisions />
        <Panel title="Fleets" meta={`${F.shipCount(s.ships)} ships at home`} className="span2"><FleetRows /></Panel>
        <HeatMeter />
        <Panel title="Running" className="span2"><Running /></Panel>
        <Objectives />
        <Panel title="Log" className="span2">
          <div className="rows">
            {s.log.slice(0, 8).map((l) => (
              <div key={l.id} className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
                <span className={`chip ${l.kind === "raid" ? "gold" : l.kind === "battle" ? "blue" : l.kind === "objective" ? "teal" : ""}`}>{l.kind}</span>
                <span className="grow">{l.text}</span>
                <span className="muted mono" style={{ fontSize: 11 }}>{when(l.at, g.now)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

// ---------- Base ----------

function ShipPicker({ value, onChange, max }: { value: Record<ShipId, number>; onChange: (v: Record<ShipId, number>) => void; max: Record<ShipId, number> }) {
  return (
    <div className="ship-picker">
      {SHIP_IDS.map((k) => (
        <label key={k}>
          <span>{UNITS[k].name} <span className="muted">/ {max[k]}</span></span>
          <span className="stepper">
            <button type="button" className="btn sm" aria-label={`Fewer ${k}s`} onClick={() => onChange({ ...value, [k]: Math.max(0, value[k] - 1) })}><I.IconMinus /></button>
            <input className="field mono" inputMode="numeric" value={value[k]} onChange={(e) => onChange({ ...value, [k]: Math.max(0, Math.min(max[k], Number(e.target.value.replace(/\D/g, "")) || 0)) })} aria-label={`${k}s`} />
            <button type="button" className="btn sm" aria-label={`More ${k}s`} onClick={() => onChange({ ...value, [k]: Math.min(max[k], value[k] + 1) })}><I.IconPlus /></button>
            <button type="button" className="btn sm" onClick={() => onChange({ ...value, [k]: max[k] })}>all</button>
          </span>
        </label>
      ))}
    </div>
  );
}

function Shipyard() {
  const g = useFrontier();
  const [type, setType] = useState<ShipId>("escort");
  const [count, setCount] = useState(3);
  const job = g.activeQueue("ship");
  const d = shipDef(type);
  const cost = { metals: (d.cost.metals ?? 0) * count, minerals: (d.cost.minerals ?? 0) * count, data: (d.cost.data ?? 0) * count };
  return (
    <Panel title="Shipyard" meta={`level ${g.levels.shipyard ?? 0}`} className="span2">
      {job ? (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><span className="teal">Building {job.count} × {UNITS[job.target as UnitId].name}</span><Countdown endsAt={job.finishesAt} now={g.now} /></div>
          <Progress startedAt={job.startedAt} endsAt={job.finishesAt} now={g.now} />
        </div>
      ) : (
        <>
          <div className="seg" role="group" aria-label="Ship type" style={{ width: "100%", marginBottom: 8 }}>
            {SHIP_IDS.map((k) => <button key={k} style={{ flex: 1 }} aria-pressed={type === k} onClick={() => setType(k)}>{UNITS[k].name}</button>)}
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>{UNITS[type].blurb}</p>
          <dl className="kv" style={{ marginBottom: 10 }}>
            <dt>Attack / hull</dt><dd>{UNITS[type].attack} / {UNITS[type].hull}</dd>
            {UNITS[type].cargo && <><dt>Cargo</dt><dd>{F.cargoPerLander(g.tech)}</dd></>}
            <dt>Speed</dt><dd>{d.speed === 1 ? "fast" : d.speed < 1.2 ? "medium" : "slow"}</dd>
            <dt>Build time</dt><dd>{duration(F.shipSeconds(type, g.levels) * count * 1000)}</dd>
          </dl>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="stepper">
              <button type="button" className="btn sm" aria-label="Fewer" onClick={() => setCount(Math.max(1, count - 1))}><I.IconMinus /></button>
              <input className="field mono" inputMode="numeric" value={count} onChange={(e) => setCount(Math.max(1, Math.min(MAX_SHIP_BATCH, Number(e.target.value.replace(/\D/g, "")) || 1)))} aria-label="How many" />
              <button type="button" className="btn sm" aria-label="More" onClick={() => setCount(Math.min(MAX_SHIP_BATCH, count + 1))}><I.IconPlus /></button>
            </span>
            <CostLine cost={cost} have={g.stock} />
            <button className="btn primary" style={{ marginLeft: "auto" }} disabled={!g.canAfford(cost)} onClick={() => g.run((s, t) => F.buildShips(s, type, count, t), `Building ${count} ${UNITS[type].name.toLowerCase()}${count === 1 ? "" : "s"}.`)}>Build {count}</button>
          </div>
        </>
      )}
    </Panel>
  );
}

export function BaseScreen() {
  const g = useFrontier();
  const s = g.save;
  const build = g.activeQueue("building");
  const home = F.homeForce(s);
  return (
    <>
      <PageHead path={`base/${HOME_COORD}`} title={s.homeName} sub="Your only planet. Mines feed the shipyard; guns and shields keep raiders away from your stock." />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <Shipyard />
        <Panel title="Home defence">
          <dl className="kv">
            <dt>Ships at home</dt><dd><ForceLine force={s.ships} /></dd>
            <dt>Turrets</dt><dd>{home.turret ?? 0}</dd>
            <dt>Shield</dt><dd>{(g.levels.shield_generator ?? 0) * 10}%</dd>
            <dt>Power</dt><dd className="teal">{F.power(home)}</dd>
            <dt>Storage cap</dt><dd>{fmt(g.cap)}</dd>
          </dl>
        </Panel>
      </div>
      <div className="grid g2">
        {[...FRONTIER_BUILDINGS, ...ECON_BUILDINGS].map((def) => {
          const lvl = g.levels[def.id] ?? 0;
          const target = lvl + 1;
          const cost = buildingCost(def as never, target);
          const mine = build?.target === def.id ? build : null;
          const maxed = lvl >= maxLevel(def as never);
          const effect = def.produces ? `${productionAt(def as never, lvl)} → ${productionAt(def as never, target)} ${def.produces.resource}/h` : def.effect;
          return (
            <Panel key={def.id} title={def.name} meta={`level ${lvl}`}>
              <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{def.blurb}</p>
              {effect && <div className="mono" style={{ fontSize: 12, marginBottom: 8 }}>{effect}</div>}
              {mine ? (
                <><div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><span className="teal">Upgrading to {mine.targetLevel}</span><Countdown endsAt={mine.finishesAt} now={g.now} /></div><Progress startedAt={mine.startedAt} endsAt={mine.finishesAt} now={g.now} /></>
              ) : maxed ? <div className="muted mono" style={{ fontSize: 12 }}>maximum level</div> : (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <CostLine cost={cost} have={g.stock} />
                  <span className="muted mono" style={{ fontSize: 12 }}>{duration(buildingSeconds(def as never, target) * 1000)}</span>
                  <button className="btn sm primary" style={{ marginLeft: "auto" }} disabled={!!build || !g.canAfford(cost)} onClick={() => g.run((sv, t) => F.upgrade(sv, def.id, t), `${def.name} upgrade started.`)}>{build ? "Busy" : `To ${target}`}</button>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </>
  );
}

// ---------- Research ----------

export function ResearchScreen() {
  const g = useFrontier();
  const job = g.activeQueue("research");
  return (
    <>
      <PageHead path="research" title="Research" sub={`Every level you research makes Remnant raids faster: now ${F.raidEtaHours(g.tech)} h, never below 6 h.`} />
      <div className="grid g2">
        {FRONTIER_TECHS.map((t) => {
          const lvl = g.tech[t.id] ?? 0;
          const cost = techCost(t, lvl + 1);
          const mine = job?.target === t.id ? job : null;
          return (
            <Panel key={t.id} title={t.name} meta={`${lvl}/${t.max}`}>
              <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{t.effect}</p>
              {mine ? (
                <><div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><span className="teal">Researching level {mine.targetLevel}</span><Countdown endsAt={mine.finishesAt} now={g.now} /></div><Progress startedAt={mine.startedAt} endsAt={mine.finishesAt} now={g.now} tone="blue" /></>
              ) : lvl >= t.max ? <div className="muted mono" style={{ fontSize: 12 }}>complete</div> : (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <CostLine cost={cost} have={g.stock} />
                  <span className="muted mono" style={{ fontSize: 12 }}>{duration(techSeconds(t, lvl + 1) * 1000)}</span>
                  <button className="btn sm primary" style={{ marginLeft: "auto" }} disabled={!!job || !g.canAfford(cost)} onClick={() => g.run((s, n) => F.research(s, t.id, n), `${t.name} started.`)}>{job ? "Busy" : "Research"}</button>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </>
  );
}

// ---------- Sector ----------

function PlanetDetail({ coord }: { coord: string }) {
  const g = useFrontier();
  const s = g.save;
  const p = F.planets(s).find((x) => x.coord === coord)!;
  const [send, setSend] = useState<Record<ShipId, number>>({ escort: 0, striker: 0, lander: 0 });
  const owner = p.intel.surface?.owner ?? (p.system === 1 ? "wild" : null);
  const mins = F.travelMinutes(coord, F.shipCount(send) ? send : { escort: 1 }, g.tech);
  const fuel = F.fuelCost(coord, send);
  const busy = p.fleet && (p.fleet.phase === "out" || p.fleet.phase === "landed");
  const theirLo = p.defence ? F.power({ drone: p.defence.drones[0], turret: p.defence.turrets[0] }) : null;
  const theirHi = p.defence ? F.power({ drone: p.defence.drones[1], turret: p.defence.turrets[1] }) : null;
  const mine = F.power(send);
  return (
    <Panel title={<>{p.name} <span className="muted mono" style={{ fontSize: 12 }}>{p.coord}</span></>} meta={owner ?? "unknown"} className="span2 planet-detail">
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <PlanetArt kind={p.kind} id={p.coord} size={84} hidden={!p.intel.surface && p.system !== 1} />
        <dl className="kv" style={{ flex: "1 1 240px" }}>
          <dt>Kind</dt><dd>{p.kind}</dd>
          <dt>Distance</dt><dd>{p.system - 1} jump{p.system === 2 ? "" : "s"}</dd>
          <dt>Owner</dt><dd>{owner === "remnant" ? <span className="gold">Remnant</span> : owner === "wild" ? "unclaimed" : "? (surface scan)"}</dd>
          <dt>Defences</dt><dd>{p.defence ? <>{range(p.defence.drones)} drones · {range(p.defence.turrets)} turrets{!p.defence.exact && <span className="muted"> (estimate)</span>}</> : owner === "wild" ? "none" : "?"}</dd>
          {p.defence && <><dt>Seen</dt><dd className="muted">{ago(g.now - p.defence.at)}</dd></>}
          <dt>Loot</dt><dd>{p.intel.surface ? <RewardLine reward={p.intel.surface.loot} /> : "?"}</dd>
          <dt>Alert</dt><dd>{p.intel.activity ? <>{p.intel.activity.alert}/{MAX_ALERT} · {Math.round(p.intel.activity.reinforce * 100)}% calls for help <span className="muted">({ago(g.now - p.intel.activity.at)})</span></> : "?"}</dd>
        </dl>
      </div>

      <h3 className="sub-h">Scan</h3>
      <div className="scan-grid">
        {SCANS.map((k) => {
          const cost = F.scanCost(k.id, coord);
          const running = p.scanning.includes(k.id);
          return (
            <div key={k.id} className="scan-opt">
              <b>{k.name}</b>
              <span className="muted">{k.blurb}</span>
              <span className="mono" style={{ fontSize: 11 }}>{F.scanMinutes(k.id, coord, g.levels)} min · {cost.data} Data · {Math.round(F.alarmChance(k.id, g.tech) * 100)}% they notice</span>
              <button className="btn sm" disabled={running || !g.canAfford(cost)} onClick={() => g.run((sv, t) => F.scan(sv, k.id, coord, t), `${k.name} started.`)}>{running ? "Scanning…" : "Scan"}</button>
            </div>
          );
        })}
      </div>

      <h3 className="sub-h">Send a fleet</h3>
      {busy ? <p className="muted" style={{ fontSize: 13 }}>A fleet is already there or on its way.</p> : F.shipCount(s.ships) === 0 ? <p className="muted" style={{ fontSize: 13 }}>No ships at home. Build some at the Shipyard.</p> : (
        <>
          <ShipPicker value={send} onChange={setSend} max={s.ships} />
          <dl className="kv" style={{ margin: "10px 0" }}>
            <dt>Travel</dt><dd>{duration(mins * 60_000)} each way</dd>
            <dt>Fuel</dt><dd>{fuel.minerals} Minerals</dd>
            <dt>Your power</dt><dd className="teal">{mine}</dd>
            <dt>Their power</dt><dd>{theirLo === null ? (owner === "wild" ? "0" : "unknown") : theirLo === theirHi ? theirLo : `${theirLo}–${theirHi}`}{p.defence && !p.defence.exact ? " (estimate)" : ""}</dd>
            <dt>Cargo</dt><dd>{send.lander * F.cargoPerLander(g.tech)}</dd>
          </dl>
          {send.lander === 0 && F.shipCount(send) > 0 && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>No landers: you can win the fight but bring no plunder home.</p>}
          <button className="btn primary" style={{ width: "100%" }} disabled={F.shipCount(send) === 0 || !g.canAfford(fuel)} onClick={() => { if (g.run((sv, t) => F.launch(sv, coord, send, t), `Fleet launched to ${coord}.`)) setSend({ escort: 0, striker: 0, lander: 0 }); }}>Launch to {coord}</button>
        </>
      )}
    </Panel>
  );
}

export function SectorScreen() {
  const g = useFrontier();
  const all = F.planets(g.save);
  const sel = g.target && all.some((p) => p.coord === g.target) ? g.target : null;
  return (
    <>
      <PageHead path="sector/7" title="Sector 7" sub="Nine systems. The further out, the richer and the better guarded. Scan before you send ships: estimates can be wrong, and scans can be noticed." />
      <div className="grid g3">
        {sel && <PlanetDetail key={sel} coord={sel} />}
        {Array.from({ length: SYSTEM_COUNT }, (_, i) => i + 1).map((sys) => (
          <Panel key={sys} title={<>{systemName(sys)} <span className="muted mono" style={{ fontSize: 12 }}>7:{sys}</span></>} meta={sys === 1 ? "home" : `${sys - 1} jump${sys === 2 ? "" : "s"}`}>
            <div className="rows">
              {all.filter((p) => p.system === sys).map((p) => {
                const owner = p.owner === "home" ? "home" : p.intel.surface?.owner ?? (sys === 1 ? "wild" : null);
                return (
                  <button key={p.coord} className={`row planet-row ${sel === p.coord ? "on" : ""}`} disabled={p.owner === "home"} onClick={() => { g.setTarget(p.coord); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    <PlanetArt kind={p.kind} id={p.coord} size={30} hidden={!p.intel.surface && sys !== 1} />
                    <span className="grow" style={{ textAlign: "left" }}>
                      <span className="mono" style={{ fontSize: 12 }}>{p.coord}</span> {p.owner === "home" ? g.save.homeName : p.name}
                      <div className="muted" style={{ fontSize: 11 }}>
                        {owner === "home" ? "your base" : owner === "remnant" ? `Remnant${p.defence ? ` · ${range(p.defence.drones)}D ${range(p.defence.turrets)}T` : ""}` : owner === "wild" ? "unclaimed" : "unknown"}
                      </div>
                    </span>
                    {p.scanning.length > 0 && <span className="chip blue">scan</span>}
                    {p.fleet && <span className="chip gold">fleet</span>}
                  </button>
                );
              })}
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}

// ---------- Fleet ----------

export function FleetScreen() {
  const g = useFrontier();
  const s = g.save;
  return (
    <>
      <PageHead path="fleet" title="Fleet" sub="Escorts beat drones, strikers beat turrets, landers carry the plunder. A fleet flies at the speed of its slowest ship." />
      <div className="grid g3">
        <Decisions />
        <Panel title="Out in the sector" className="span2"><FleetRows /></Panel>
        <Panel title="At home">
          <dl className="kv">
            {SHIP_IDS.map((k) => <Fragment key={k}><dt>{UNITS[k].name}s</dt><dd>{s.ships[k]}</dd></Fragment>)}
            <dt>Lost so far</dt><dd>{s.stats.shipsLost}</dd>
          </dl>
          <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={() => g.setView("base")}>Build ships</button>
        </Panel>
        <Panel title="Who beats whom" className="span2">
          <div className="rows">
            {(["escort", "striker", "lander", "drone", "turret", "raider"] as UnitId[]).map((k) => (
              <div key={k} className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
                <span style={{ minWidth: 70 }}><b style={{ fontWeight: 600 }}>{UNITS[k].name}</b><div className="muted mono" style={{ fontSize: 11 }}>{UNITS[k].attack}/{UNITS[k].hull}</div></span>
                <span className="grow muted">{UNITS[k].blurb}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

// ---------- Reports ----------

export function ReportsScreen() {
  const g = useFrontier();
  const [open, setOpen] = useState<string | null>(null);
  // New reports stay bold for this visit; the badge clears as soon as you look.
  const [unread] = useState(() => new Set(g.save.unread));
  const hasUnread = g.save.unread.length > 0;
  useEffect(() => { if (hasUnread) g.run((s) => F.markRead(s)); }, [hasUnread]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHead path="reports" title="Reports" sub="Battles, raids, landings and scans. New ones are in bold." />
      <Panel>
        {g.save.reports.length === 0 && <div className="empty">No reports yet.</div>}
        <div className="rows">
          {g.save.reports.map((r) => (
            <div key={r.id} className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <button className="report-h" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <span className={`dot ${r.won === false ? "gold" : "teal"}`} />
                <span className="grow" style={{ textAlign: "left", fontWeight: unread.has(r.id) ? 600 : 400 }}>{r.title}</span>
                <span className="muted mono" style={{ fontSize: 11 }}>{when(r.at, g.now)}</span>
              </button>
              {open === r.id && (
                <div style={{ fontSize: 13 }}>
                  <p style={{ margin: "4px 0 8px" }}>{r.body}</p>
                  <dl className="kv">
                    {r.lost && <><dt>{r.kind === "raid" ? "You lost" : "Your losses"}</dt><dd><ForceLine force={r.lost} /></dd></>}
                    {r.killed && <><dt>Destroyed</dt><dd><ForceLine force={r.killed} /></dd></>}
                    {r.loot && (r.loot.metals || r.loot.minerals || r.loot.data) ? <><dt>{r.kind === "raid" ? "Taken" : "Cargo"}</dt><dd><RewardLine reward={r.loot} /></dd></> : null}
                  </dl>
                  {r.rounds && r.rounds.length > 0 && (
                    <div className="rounds">
                      {r.rounds.map((rd, i) => (
                        <div key={i}><span className="muted mono">Round {i + 1}</span> attackers lost <ForceLine force={rd.attackerLost} /> · defenders lost <ForceLine force={rd.defenderLost} /></div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

// ---------- Profile and More ----------

export function ProfileScreen() {
  const g = useFrontier();
  const s = g.save;
  const [code, setCode] = useState("");
  const [incoming, setIncoming] = useState("");
  const [confirm, setConfirm] = useState(false);
  const copy = async () => {
    const pending = exportCode(s, g.now);
    let copied = false;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": pending.then((c) => new Blob([c], { type: "text/plain" })) })]);
      } else await navigator.clipboard.writeText(await pending);
      copied = true;
    } catch { /* manual copy below */ }
    setCode(await pending);
    g.setToast({ text: copied ? "Save code copied." : "Select the code below and copy it.", tone: "ok" });
  };
  const load = async (text: string) => {
    const t = await importFrontierCode(text);
    if (!t) { g.setToast({ text: badCodeMessage(text), tone: "error" }); return; }
    g.replaceSave(t); setIncoming(""); g.setToast({ text: `Loaded ${t.save.alias}'s Frontier.`, tone: "ok" });
  };
  return (
    <>
      <PageHead path={`commanders/${s.alias}`} title={<span className="mono">{s.alias}</span>} sub={`Frontier run since ${when(s.createdAt, g.now)}`} />
      <div className="grid g3">
        <Panel title="Record">
          <dl className="kv">
            <dt>Landings won</dt><dd>{s.stats.wins}</dd>
            <dt>Landings lost</dt><dd>{s.stats.losses}</dd>
            <dt>Brought home</dt><dd>{fmt(s.stats.plundered)}</dd>
            <dt>Raids survived</dt><dd>{s.stats.raidsSurvived}</dd>
            <dt>Raids repelled</dt><dd>{s.stats.raidsRepelled}</dd>
            <dt>Ships lost</dt><dd>{s.stats.shipsLost}</dd>
            <dt>Farthest win</dt><dd>{s.stats.farthestWin ? systemName(s.stats.farthestWin) : "none yet"}</dd>
          </dl>
        </Panel>
        <Panel title="Save code" className="span2">
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>Move this Frontier run to another device. First Contact has its own save code.</p>
          <button className="btn" onClick={copy}>Copy save code</button>
          {code && <textarea className="field mono" rows={3} readOnly value={code} onFocus={(e) => e.currentTarget.select()} style={{ fontSize: 11, marginTop: 8 }} />}
          <textarea className="field mono" rows={2} placeholder="Paste a Frontier save code" value={incoming} onChange={(e) => setIncoming(e.target.value)} style={{ fontSize: 11, marginTop: 10 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={async () => { const c = await readClipboard(); if (c) load(c); }}>Paste from clipboard</button>
            <button className="btn" disabled={!incoming.trim()} onClick={() => load(incoming)}>Load</button>
          </div>
        </Panel>
        <Panel title="Runs" className="span2">
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>Your First Contact save is kept. Switching does not pause either game: time keeps running in both.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={() => switchRun("first")}>Go to First Contact</button>
            {!confirm ? <button className="btn" onClick={() => setConfirm(true)}>Start a new Frontier run</button> : <button className="btn gold" onClick={() => { wipeFrontier(); location.reload(); }}>Yes, delete this run</button>}
          </div>
        </Panel>
      </div>
    </>
  );
}

export function MoreScreen() {
  const g = useFrontier();
  const items: { id: FView; label: string; sub: string; icon: typeof I.IconCommand }[] = [
    { id: "reports", label: `Reports${g.save.unread.length ? ` (${g.save.unread.length})` : ""}`, sub: "Battles, raids, landings, scans", icon: I.IconComms },
    { id: "research", label: "Research", sub: "Drives, guns, hulls, quiet scanners", icon: I.IconResearch },
    { id: "profile", label: "Profile", sub: "Record, save code, switch run", icon: I.IconProfile },
  ];
  return (
    <>
      <PageHead path="more" title="More" />
      <div className="panel" style={{ padding: 6 }}>
        {items.map((i) => (
          <button key={i.id} className="nav-item" style={{ padding: "14px 12px" }} onClick={() => g.setView(i.id)}>
            <i.icon />
            <span style={{ display: "flex", flexDirection: "column" }}><span style={{ color: "var(--ink)" }}>{i.label}</span><span style={{ fontSize: 12 }}>{i.sub}</span></span>
          </button>
        ))}
      </div>
    </>
  );
}
