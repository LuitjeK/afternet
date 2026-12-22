"use client";

// Frontier screens: Command (what needs you now), Base, Research, Sector (scan and attack),
// Fleet, Reports, Profile. They read the save directly and act through the pure engine.

import { Fragment, useEffect, useState } from "react";
import { maxLevel, productionAt } from "@/game/config";
import * as F from "@/game/frontier/engine";
import { ECON_BUILDINGS, FRONTIER_BUILDINGS, FRONTIER_TECHS, MAX_ALERT, MAX_HEAT, MAX_SHIP_BATCH, ROLES, SCANS, COMMON_SHIPS, SHIP_IDS, SYSTEM_COUNT, UNITS, baseCost, baseSeconds, roleDef, shipDef, type RoleId, type ShipId, type UnitId } from "@/game/frontier/config";
import { nameOfSystem, turretsAt } from "@/game/frontier/colonies";
import { HOME_COORD, planetAt, systemName } from "@/game/frontier/sector";
import { exportCode, importFrontierCode, badCodeMessage, readClipboard, wipeFrontier } from "@/game/storage";
import { PlanetArt } from "../art";
import { CostLine, Countdown, PageHead, Panel, Progress, RewardLine, duration, fmt, when } from "../ui";
import { useFrontier, type FView } from "./state";
import { switchRun } from "./FShell";
import { ExchangePanel, OfferCard } from "./lab";
import { FACTIONS, factionDef, isFriendly, type FactionId } from "@/game/frontier/factions";
import { JOINT_EVERY_H, JOINT_TRAIT, allShips, cutOf, jointBlocked, partnerName, partnerShips } from "@/game/frontier/joint";
import { Promises } from "./factions";
import { CallToArms, PathCard, TurnWorld } from "./path";
import { ForceLine } from "./parts";
import { RolePicker } from "./realm";
import * as I from "../icons";

const H = 3_600_000;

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
        <b style={{ left: `${(F.heatLimit(g.save) / MAX_HEAT) * 100}%` }} title="They attack from here" />
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>
        Every fight and every plunder makes the Remnant angrier. At {F.heatLimit(g.save)} they raid your base or a colony. Heat cools by {g.save.lab.theirs.includes("open_archives") ? "half a point" : "1"} a day; sabotage cools it faster.
        {" "}Their raids take {F.raidEtaHours(g.save)} h to arrive and get faster with every breakthrough you make.
      </p>
    </Panel>
  );
}

function Incoming() {
  const g = useFrontier();
  const r = g.save.incoming;
  if (!r) return null;
  const home = F.defenceAgainst(g.save, r);
  const place = r.target ? planetAt(g.save.seed, r.target)?.name : g.save.homeName;
  const away = g.save.fleets.filter((f) => f.phase !== "home");
  return (
    <Panel title={<span className="danger-text">Raid heading for {place}{r.target ? ` (${r.target})` : ""}</span>} meta={<Countdown endsAt={r.arrivesAt} now={g.now} />} className="span2 danger-panel">
      <Progress startedAt={r.launchedAt} endsAt={r.arrivesAt} now={g.now} tone="gold" />
      <dl className="kv" style={{ marginTop: 12 }}>
        <dt>Remnant force</dt><dd><ForceLine force={r.force} /></dd>
        <dt>Their power</dt><dd>{F.power(r.force)}</dd>
        <dt>Defending {place}</dt><dd><ForceLine force={home} /></dd>
        <dt>Your power there</dt><dd className={F.power(home) >= F.power(r.force) ? "teal" : "gold"}>{F.power(home)}{!r.target && g.levels.shield_generator ? ` + shield ${g.levels.shield_generator * 10}%` : ""}</dd>
        <dt>Arrives</dt><dd>{when(r.arrivesAt, g.now)}</dd>
      </dl>
      <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
        {r.target ? "If they break through, they occupy the planet until you free it. Send ships to stand guard, or raise its Bulwark in time." : <>Surviving raiders take up to {Math.round(F.raidShare(g.save) * 100)}% of each stockpile. Buildings are never harmed. {away.length > 0 ? `${away.length} fleet${away.length === 1 ? " is" : "s are"} away: recall them on the Fleet screen to help defend.` : "Build escorts, Gun Platforms or a Shield Generator before they arrive."}</>}
      </p>
      <CallToArms />
      {r.target && <button className="btn primary" style={{ marginTop: 10 }} onClick={() => { g.setTarget(r.target!); g.setView("sector"); }}>Send guards to {place}</button>}
    </Panel>
  );
}

function ReinforceCard({ f }: { f: F.Fleet }) {
  const g = useFrontier();
  const [extra, setExtra] = useState<Record<ShipId, number>>(F.fleetSet({}));
  const r = f.reinforce!;
  return (
    <Panel title={<span className="gold">Reinforcements at {f.coord}</span>} meta={<>arrive in <Countdown endsAt={f.arrivesAt} now={g.now} /></>} className="span2 event-card">
      <p style={{ margin: "0 0 8px" }}>{r.drones} Remnant drones are racing to defend {f.coord}. They will be there when your fleet lands.</p>
      <dl className="kv" style={{ marginBottom: 10 }}>
        <dt>Your fleet</dt><dd><ForceLine force={allShips(f)} />{f.partner && <span className="muted"> with {partnerName(f.partner)}</span>}</dd>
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
  const [claiming, setClaiming] = useState(false);
  const [role, setRole] = useState<RoleId | null>(null);
  const opts = F.landingOptions({ ...g.save, stock: g.stock }, f, g.now);
  const price = F.nextClaimCost(g.save);
  const p = F.planets(g.save).find((x) => x.coord === f.coord)!;
  return (
    <Panel title={<span className="teal">Landed on {p.name}</span>} meta={f.coord} className="span2 event-card">
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 10 }}>
        <PlanetArt kind={p.kind} id={p.coord} size={56} />
        <div style={{ fontSize: 13 }}>Your fleet holds the surface: <ForceLine force={f.ships} />. Orders expire in <Countdown endsAt={(f.landedAt ?? f.arrivesAt) + 12 * H} now={g.now} />, then your commander plunders if possible.{f.partner?.cut ? ` ${partnerName(f.partner)} takes ${Math.round(f.partner.cut * 100)}% of the loot and wrecks.` : ""}</div>
      </div>
      <div className="rows">
        {opts.map((o) => (
          <div key={o.id} className="row" style={{ alignItems: "flex-start" }}>
            <span className="grow" style={{ fontSize: 13 }}><b style={{ fontWeight: 600, opacity: o.ok ? 1 : 0.5 }}>{o.label}</b><div className={o.ok ? "muted" : "muted dim"}>{o.ok ? o.text : o.why}</div>{o.id === "claim" && <CostLine cost={price} have={g.stock} />}</span>
            <button className={`btn sm ${o.id === "claim" && o.ok ? "primary" : ""}`} disabled={!o.ok} onClick={() => o.id === "claim" ? setClaiming(!claiming) : g.run((s, t) => F.chooseLanding(s, f.id, o.id, t))}>{o.ok ? "Choose" : "Locked"}</button>
          </div>
        ))}
      </div>
      {claiming && (
        <div style={{ marginTop: 12 }}>
          <h3 className="sub-h">What will {p.name} do for you?</h3>
          <RolePicker coord={f.coord} value={role} onChange={setRole} />
          <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={!role} onClick={() => role && g.run((s, t) => F.chooseLanding(s, f.id, "claim", t, role), `Your fleet holds ${p.name}.`)}>{role ? `Claim as ${roleDef(role).name.toLowerCase()}` : "Pick a role"}</button>
        </div>
      )}
    </Panel>
  );
}

function Decisions() {
  const g = useFrontier();
  return (
    <>
      <OfferCard />
      {g.save.fleets.filter((f) => f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer).map((f) => <ReinforceCard key={f.id} f={f} />)}
      {g.save.fleets.filter((f) => f.phase === "landed").map((f) => <LandingCard key={f.id} f={f} />)}
    </>
  );
}

const ORDER_LABEL: Record<F.LandingOption, string> = { claim: "Claim it", plunder: "Plunder", ransack: "Ransack", salvage: "Salvage the wrecks", archives: "Copy their archives", sabotage: "Sabotage their relay", leave: "Leave quietly" };
const orderText = (o: F.LandingOrder) => (o.choice === "claim" && o.role ? `claim as ${roleDef(o.role).name.toLowerCase()}` : ORDER_LABEL[o.choice].toLowerCase());

/** The order a fleet takes along at launch (4.3). */
function OrderPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const g = useFrontier();
  const plain = (["plunder", "ransack", "salvage", "archives", "sabotage", "leave"] as F.LandingOption[]).filter((c) => c !== "ransack" || g.save.path?.id === "privateer");
  return (
    <label className="order-pick">On landing
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Wait for my orders</option>
        {plain.map((c) => <option key={c} value={c}>{ORDER_LABEL[c]}</option>)}
        {ROLES.map((r) => <option key={r.id} value={`claim:${r.id}`}>Claim as {r.name.toLowerCase()}</option>)}
      </select>
    </label>
  );
}
const parseOrder = (v: string): F.LandingOrder | undefined => {
  if (!v) return undefined;
  const [choice, role] = v.split(":");
  return { choice: choice as F.LandingOption, role: role as RoleId | undefined };
};

function StandingOrders() {
  const g = useFrontier();
  const o = g.save.orders;
  const set = (x: Partial<F.Orders>) => g.run((s, t) => F.setOrders(s, x, t), "Standing orders changed.");
  return (
    <Panel title="Standing orders" meta="while you are away" className="span2">
      <div className="orders">
        <label>When reinforcements head for a fleet&apos;s target
          <select className="field" value={o.reinforce} onChange={(e) => set({ reinforce: e.target.value as F.Orders["reinforce"] })}>
            <option value="press">Fly on, unless I say otherwise</option>
            <option value="careful">Turn back if they are strong</option>
            <option value="retreat">Always turn back</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={o.defend} onChange={(e) => set({ defend: e.target.checked })} /><span>Send half my warships at home to a colony that will be raided<span className="muted"> They fly home after the fight. Your base has fewer defenders meanwhile.</span></span></label>
        {g.save.path?.id === "warden" && <label className="check"><input type="checkbox" checked={o.arms} onChange={(e) => set({ arms: e.target.checked })} /><span>Use Call to Arms as soon as a raid is seen</span></label>}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Strong means more than a third of the fleet&apos;s power. You give each fleet its landing order at launch, on the Sector screen.</p>
    </Panel>
  );
}

function FleetRows() {
  const g = useFrontier();
  const fleets = g.save.fleets.filter((f) => f.phase !== "home");
  if (!fleets.length) return <div className="empty">No fleets out. Pick a target on the Sector screen.</div>;
  return (
    <div className="rows">
      {fleets.map((f) => {
        const end = f.phase === "holding" ? f.claim!.until : f.phase === "out" ? f.arrivesAt : f.phase === "back" ? f.returnsAt! : (f.landedAt ?? f.arrivesAt) + 12 * H;
        const start = f.phase === "out" ? f.launchedAt : f.phase === "back" ? f.backAt ?? f.arrivesAt : f.landedAt ?? f.arrivesAt;
        const label = f.phase === "out" ? `To ${f.coord}` : f.phase === "back" ? `Back from ${f.coord}` : f.phase === "holding" ? `Holding ${f.coord} for your outpost` : `On ${f.coord}, waiting for orders`;
        return (
          <div className="row" key={f.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
              <span><b style={{ fontWeight: 500 }}>{label}</b>{f.reinforce?.seen && f.phase === "out" && <span className="chip gold" style={{ marginLeft: 6 }}>+{f.reinforce.drones} drones</span>}<div><ForceLine force={f.ships} /></div>{f.phase === "out" && f.partner && <div className="blue-text" style={{ fontSize: 12 }}>With {partnerName(f.partner)}: <ForceLine force={f.partner.ships} /></div>}{f.phase === "out" && f.order && <div className="muted" style={{ fontSize: 12 }}>On landing: {orderText(f.order)}</div>}</span>
              <span style={{ display: "flex", gap: 8, alignItems: "center", flex: "none" }}>
                <Countdown endsAt={end} now={g.now} />
                {f.phase === "out" && <button className="btn sm" onClick={() => g.run((s, t) => F.recall(s, f.id, t), "Fleet turned back.")}>Recall</button>}
                {f.phase === "holding" && <button className="btn sm" title="The outpost materials are lost." onClick={() => g.run((s, t) => F.recall(s, f.id, t), "Claim given up. The fleet is flying home.")}>Give up claim</button>}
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
    ...Object.values(g.save.colonies).flatMap((c) => c.queue.slice(0, 1).map((j) => ({ id: j.id, label: `${planetAt(g.save.seed, c.coord)?.name}: ${j.work === "role" ? roleDef(c.role).name : "Bulwark"} → ${j.targetLevel}`, start: j.startedAt, end: j.finishesAt }))),
    ...(g.save.lab.study ? [{ id: "study", label: `Study ${g.save.lab.mine.length + 1}`, start: g.save.lab.study.startedAt, end: g.save.lab.study.finishesAt }] : []),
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
      {open.length === 0 && <div className="empty">Sector 7 has nothing left to prove to you. The heart of the Bastion comes in a later update.</div>}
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
        {!s.path && <PathCard />}
        <Panel title="Fleets" meta={`${F.shipCount(s.ships)} ships at home`} className="span2"><FleetRows /></Panel>
        <HeatMeter />
        <Promises />
        {s.path && <PathCard />}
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
      {SHIP_IDS.filter((k) => COMMON_SHIPS.includes(k) || max[k] > 0).map((k) => (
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

/** Orders that run one after the other: the first with its progress, the rest waiting. */
function QueueLines({ jobs }: { jobs: { id: string; label: string; start: number; end: number }[] }) {
  const g = useFrontier();
  if (!jobs.length) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      {jobs.map((j, i) => (
        <div key={j.id} style={{ marginBottom: 6 }}>
          <div className="queue-line"><span className={i === 0 ? "teal" : "muted"}>{j.label}</span><Countdown endsAt={j.end} now={g.now} /></div>
          {i === 0 && <Progress startedAt={j.start} endsAt={j.end} now={g.now} />}
        </div>
      ))}
    </div>
  );
}

function Shipyard() {
  const g = useFrontier();
  const [type, setType] = useState<ShipId>("escort");
  const [count, setCount] = useState(3);
  const queue = g.queue("ship");
  const d = shipDef(type);
  const cost = F.shipsCost(g.save, type, count);
  return (
    <Panel title="Shipyard" meta={`level ${g.levels.shipyard ?? 0}`} className="span2">
      <QueueLines jobs={queue.map((q) => ({ id: q.id, label: `${q.count} × ${UNITS[q.target as UnitId].name}`, start: q.startedAt, end: q.finishesAt }))} />
      {queue.length < F.queueLength(g.save) && (
        <>
          <div className="seg" role="group" aria-label="Ship type" style={{ width: "100%", marginBottom: 8 }}>
            {F.yardShips(g.save).map((k) => <button key={k} style={{ flex: 1 }} aria-pressed={type === k} onClick={() => setType(k)}>{UNITS[k].name}</button>)}
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>{UNITS[type].blurb}</p>
          <dl className="kv" style={{ marginBottom: 10 }}>
            <dt>Attack / hull</dt><dd>{UNITS[type].attack} / {UNITS[type].hull}</dd>
            {UNITS[type].cargo && <><dt>Cargo</dt><dd>{F.shipCargo(g.save, type)}</dd></>}
            <dt>Speed</dt><dd>{d.speed < 1 ? "very fast" : d.speed === 1 ? "fast" : d.speed < 1.2 ? "medium" : "slow"}</dd>
            <dt>Build time</dt><dd>{duration(F.shipsSeconds(g.save, type, count, g.levels) * 1000)}</dd>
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
  const queue = g.queue("building");
  const home = F.homeForce(s);
  return (
    <>
      <PageHead path={`base/${HOME_COORD}`} title={s.homeName} sub="The heart of your realm. The Remnant can rob it, but never take it." />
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
      <ExchangePanel />
      <Panel title="Construction" meta={`${queue.length}/${F.queueLength(s)} orders`} className="build-queue">
        {queue.length === 0 ? <div className="empty">Nothing is being built. Line up {F.queueLength(s)} orders and they run one after the other.</div> : <>
          <QueueLines jobs={queue.map((q) => ({ id: q.id, label: `${nameOfBuilding(q.target)} to ${q.targetLevel}`, start: q.startedAt, end: q.finishesAt }))} />
          <button className="linkish muted" onClick={() => g.run((sv, t) => F.cancelBuilding(sv, t), "Last order cancelled and refunded.")}>Cancel last order</button>
        </>}
      </Panel>
      <div className="grid g2">
        {[...FRONTIER_BUILDINGS, ...ECON_BUILDINGS].map((def) => {
          const lvl = g.levels[def.id] ?? 0;
          const waiting = queue.filter((q) => q.target === def.id).length;
          const target = lvl + waiting + 1;
          const cost = baseCost(def, target);
          const maxed = target > maxLevel(def as never);
          const effect = def.produces ? `${productionAt(def as never, lvl)} → ${productionAt(def as never, target)} ${def.produces.resource}/h` : def.effect;
          return (
            <Panel key={def.id} title={def.name} meta={`level ${lvl}`}>
              <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{def.blurb}</p>
              {effect && <div className="mono" style={{ fontSize: 12, marginBottom: 8 }}>{effect}</div>}
              {waiting > 0 && <div className="teal" style={{ fontSize: 13, marginBottom: 6 }}>{waiting} level{waiting === 1 ? "" : "s"} queued</div>}
              {maxed ? <div className="muted mono" style={{ fontSize: 12 }}>maximum level</div> : (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <CostLine cost={cost} have={g.stock} />
                  <span className="muted mono" style={{ fontSize: 12 }}>{duration(baseSeconds(def, target) * 1000)}</span>
                  <button className="btn sm primary" style={{ marginLeft: "auto" }} disabled={queue.length >= F.queueLength(s) || !g.canAfford(cost)} onClick={() => g.run((sv, t) => F.upgrade(sv, def.id, t), `${def.name} ordered.`)}>{queue.length >= F.queueLength(s) ? "Queue full" : `To ${target}`}</button>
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
  const [send, setSend] = useState<Record<ShipId, number>>(F.fleetSet({}));
  const [order, setOrder] = useState("");
  const owner = p.intel.surface?.owner ?? (p.system === 1 ? "wild" : null);
  const mins = F.fleetMinutes(s, coord, send, g.tech);
  const fuel = F.fleetFuel(s, coord, send);
  const c = p.colony;
  const busy = p.fleet && p.fleet.phase !== "back";
  const theirLo = c?.occupier ? F.power(c.occupier) : p.defence ? F.power({ drone: p.defence.drones[0], turret: p.defence.turrets[0] }) : null;
  const theirHi = c?.occupier ? theirLo : p.defence ? F.power({ drone: p.defence.drones[1], turret: p.defence.turrets[1] }) : null;
  const [wish, setWish] = useState<FactionId | "">("");
  const partner = wish && !c && !jointBlocked(s, wish, g.now) ? wish : "";
  const along = partner ? partnerShips(s, partner, send) : null;
  const mine = F.power(send) + (along ? F.power(along) : 0);
  if (p.faction) {
    const f = factionDef(p.faction);
    return (
      <Panel title={<>{p.name} <span className="muted mono" style={{ fontSize: 12 }}>{p.coord}</span></>} meta={f.name} className="span2 planet-detail">
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <PlanetArt kind={p.kind} id={p.coord} size={84} />
          <div style={{ fontSize: 13 }}>
            <p style={{ margin: "0 0 10px" }}>{f.who} {isFriendly(s, f.id) ? "They are your friends: your supply lines may pass, and this planet counts when you complete the system." : "Win their trust and your supply lines may pass through here."}</p>
            <button className="btn sm" onClick={() => g.setView("factions")}>Talk to them</button>
          </div>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title={<>{p.name} <span className="muted mono" style={{ fontSize: 12 }}>{p.coord}</span></>} meta={c ? (c.occupier ? "occupied" : "yours") : owner ?? "unknown"} className="span2 planet-detail">
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <PlanetArt kind={p.kind} id={p.coord} size={84} hidden={!p.intel.surface && !p.colony && !p.faction && p.system !== 1} />
        {c ? <dl className="kv" style={{ flex: "1 1 240px" }}>
          <dt>Role</dt><dd>{roleDef(c.role).name} {c.level}</dd>
          {c.occupier ? <><dt>Occupiers</dt><dd className="gold"><ForceLine force={c.occupier} /></dd></> : <><dt>Turrets</dt><dd>{turretsAt(s, coord)}</dd><dt>Guard</dt><dd><ForceLine force={c.guard} /></dd></>}
        </dl> : <dl className="kv" style={{ flex: "1 1 240px" }}>
          <dt>Kind</dt><dd>{p.kind}</dd>
          <dt>Distance</dt><dd>{p.system - 1}</dd>
          <dt>Owner</dt><dd>{owner === "remnant" ? <span className="gold">Remnant</span> : owner === "wild" ? "unclaimed" : "? (surface scan)"}</dd>
          <dt>Defences</dt><dd>{p.defence ? <>{range(p.defence.drones)} drones · {range(p.defence.turrets)} turrets{!p.defence.exact && <span className="muted"> (estimate)</span>}</> : owner === "wild" ? "none" : "?"}</dd>
          {p.defence && <><dt>Seen</dt><dd className="muted">{ago(g.now - p.defence.at)}</dd></>}
          <dt>Loot</dt><dd>{p.intel.surface ? <RewardLine reward={p.intel.surface.loot} /> : "?"}</dd>
          <dt>Alert</dt><dd>{p.intel.activity ? <>{p.intel.activity.alert}/{MAX_ALERT} · {Math.round(p.intel.activity.reinforce * 100)}% calls for help <span className="muted">({ago(g.now - p.intel.activity.at)})</span></> : "?"}</dd>
        </dl>}
      </div>

      {!c && <><h3 className="sub-h">Scan</h3>
      <div className="scan-grid">
        {SCANS.map((k) => {
          const cost = F.scanCost(s, k.id, coord);
          const running = p.scanning.includes(k.id);
          return (
            <div key={k.id} className="scan-opt">
              <b>{k.name}</b>
              <span className="muted">{k.blurb}</span>
              <span className="mono" style={{ fontSize: 11 }}>{F.scanMinutes(s, k.id, coord, g.levels)} min · {cost.data} Data · {Math.round(F.noticeChance(s, k.id, coord) * 100)}% they notice</span>
              <button className="btn sm" disabled={running || !g.canAfford(cost)} onClick={() => g.run((sv, t) => F.scan(sv, k.id, coord, t), `${k.name} started.`)}>{running ? "Scanning…" : "Scan"}</button>
            </div>
          );
        })}
      </div></>}

      <TurnWorld coord={coord} />

      <h3 className="sub-h">{c ? (c.occupier ? "Free this planet" : "Send ships to stand guard") : "Send a fleet"}</h3>
      {busy ? <p className="muted" style={{ fontSize: 13 }}>A fleet is already there or on its way.</p> : F.shipCount(s.ships) === 0 ? <p className="muted" style={{ fontSize: 13 }}>No ships at home. Build some at the Shipyard.</p> : (
        <>
          <ShipPicker value={send} onChange={setSend} max={s.ships} />
          <dl className="kv" style={{ margin: "10px 0" }}>
            <dt>Travel</dt><dd>{duration(mins * 60_000)} each way</dd>
            <dt>Fuel</dt><dd>{fuel.minerals} Minerals</dd>
            <dt>{along ? "Power together" : "Your power"}</dt><dd className="teal">{mine}</dd>
            {(!c || c.occupier) && <><dt>Their power</dt><dd>{theirLo === null ? (owner === "wild" ? "0" : "unknown") : theirLo === theirHi ? theirLo : `${theirLo}–${theirHi}`}{p.defence && !p.defence.exact ? " (estimate)" : ""}</dd></>}
            {!c && <><dt>Cargo</dt><dd>{F.cargoRoom(s, send)}</dd></>}
          </dl>
          {!c && send.lander === 0 && F.shipCount(send) > 0 && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>{F.cargoRoom(s, send) > 0 ? "No landers: you can win and plunder, but not claim the planet." : "No landers: you can win the fight, but not claim or plunder the planet."}</p>}
          {!c && s.factions && (
            <label className="order-pick">Attack together
              <select className="field" value={partner} onChange={(e) => setWish(e.target.value as FactionId | "")}>
                <option value="">On my own</option>
                {FACTIONS.map((f) => { const why = jointBlocked(s, f.id, g.now); return <option key={f.id} value={f.id} disabled={!!why}>{f.name}{why ? ` (${why})` : ""}</option>; })}
              </select>
            </label>
          )}
          {partner && along && <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>{F.shipCount(along) ? <>They bring <ForceLine force={along} /> and take {Math.round(cutOf(partner, send, along) * 100)}% of the loot.</> : "Pick your ships: the more you send, the more they bring."} {JOINT_TRAIT[partner]} Once every {JOINT_EVERY_H} h.</p>}
          {!c && <OrderPicker value={order} onChange={setOrder} />}
          <button className="btn primary" style={{ width: "100%" }} disabled={F.shipCount(send) === 0 || !g.canAfford(fuel)} onClick={() => { if (g.run((sv, t) => F.launch(sv, coord, send, t, undefined, c ? undefined : parseOrder(order), partner || undefined), `Fleet launched to ${coord}.`)) setSend(F.fleetSet({})); }}>Launch to {coord}</button>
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
          <Panel key={sys} title={<>{nameOfSystem(g.save, sys)} <span className="muted mono" style={{ fontSize: 12 }}>7:{sys}</span></>} meta={sys === 1 ? "home" : `${g.save.factions?.camp === sys ? "Drift camp · " : ""}distance ${sys - 1}`}>
            <div className="rows">
              {all.filter((p) => p.system === sys).map((p) => {
                const owner = p.owner === "home" ? "home" : p.colony ? "yours" : p.intel.surface?.owner ?? (sys === 1 ? "wild" : null);
                return (
                  <button key={p.coord} className={`row planet-row ${sel === p.coord ? "on" : ""}`} disabled={p.owner === "home"} onClick={() => { g.setTarget(p.coord); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    <PlanetArt kind={p.kind} id={p.coord} size={30} hidden={!p.intel.surface && !p.colony && !p.faction && sys !== 1} />
                    <span className="grow" style={{ textAlign: "left" }}>
                      <span className="mono" style={{ fontSize: 12 }}>{p.coord}</span> {p.owner === "home" ? g.save.homeName : p.name}
                      <div className="muted" style={{ fontSize: 11 }}>
                        {owner === "home" ? "your base" : p.colony ? <span className={p.colony.occupier ? "danger-text" : "teal"}>{p.colony.occupier ? "occupied by the Remnant" : `yours · ${roleDef(p.colony.role).name} ${p.colony.level}`}</span> : p.faction ? <span className="blue-text">{factionDef(p.faction).name}</span> : owner === "remnant" ? `Remnant${p.defence ? ` · ${range(p.defence.drones)}D ${range(p.defence.turrets)}T` : ""}` : owner === "wild" ? "unclaimed" : "unknown"}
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
      <PageHead path="fleet" title="Fleet" sub="Escorts beat drones, strikers beat turrets, landers carry plunder and found colonies. A fleet flies at the speed of its slowest ship." />
      <div className="grid g3">
        <Decisions />
        <Panel title="Out in the sector" className="span2"><FleetRows /></Panel>
        <Panel title="At home">
          <dl className="kv">
            {SHIP_IDS.filter((k) => COMMON_SHIPS.includes(k) || s.ships[k] > 0).map((k) => <Fragment key={k}><dt>{UNITS[k].name}s</dt><dd>{s.ships[k]}</dd></Fragment>)}
            <dt>Lost so far</dt><dd>{s.stats.shipsLost}</dd>
          </dl>
          <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={() => g.setView("base")}>Build ships</button>
        </Panel>
        <StandingOrders />
        <Panel title="Who beats whom" className="span2">
          <div className="rows">
            {([...F.yardShips(s), "drone", "turret", "raider"] as UnitId[]).map((k) => (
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
            <dt>Planets claimed</dt><dd>{s.stats.claimed ?? 0}</dd>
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
    { id: "factions", label: "Factions", sub: "Trust, promises, trade and an ally", icon: I.IconSignal },
    { id: "research", label: "Research", sub: "Studies and breakthroughs", icon: I.IconResearch },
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
