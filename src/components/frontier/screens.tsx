"use client";

// The screens: Command (what needs you now), Base, Sector, Fleet, Reports, Profile. They read the save directly and act through the pure engine.

import { Fragment, useEffect, useState, type CSSProperties } from "react";
import { maxLevel, productionAt } from "@/game/config";
import * as F from "@/game/frontier/engine";
import { ECON_BUILDINGS, FRONTIER_BUILDINGS, MAX_HEAT, MAX_SHIP_BATCH, SCANS, COMMON_SHIPS, SHIP_IDS, UNITS, baseSeconds, roleDef, shipDef, type RoleId, type ShipId, type UnitId } from "@/game/frontier/config";
import * as R from "@/game/frontier/raids";
import { nameOfSystem, systemOf } from "@/game/frontier/colonies";
import { sightAt } from "@/game/frontier/fog";
import { HOME_COORD, coordOf, planetAt, systemName } from "@/game/frontier/sector";
import { exportCode, importFrontierCode, badCodeMessage, readClipboard } from "@/game/storage";
import { PlanetArt } from "../art";
import { Columns, Countdown, PageHead, Panel, Progress, RewardLine, duration, fmt, usePhone, when } from "../ui";
import { useFrontier } from "./state";
import { ExchangePanel, OfferCard } from "./lab";
import { forecastMeet, forecastRaid } from "@/game/frontier/forecast";
import { allShips, partnerName } from "@/game/frontier/joint";
import { Promises, TradePost } from "./factions";
import { CallToArms, PathCard } from "./path";
import { buildingNeeds, missing, shipNeeds } from "@/game/frontier/needs";
import { buildLanes, perOrder, raceDef } from "@/game/frontier/races";
import { specOf } from "@/game/frontier/specs";
import { Needs, SpecChoices, useLive } from "./needs";
import { RaceCard, SeasonPanel } from "./season";
import { HallOfHonour, NewSeason, SeasonOver } from "./ending";
import { SiegePanel } from "./war";
import { SyncPanel } from "./sync";
import { EventCard, NewMessage, PlanCard } from "./world";
import { LeviathanCard, OmenCard } from "./sky";
import { rivalDef } from "@/game/frontier/rivals";
import { Face } from "./faces";
import { APPROACHES, FORMATIONS, RAID_SALVAGE } from "@/game/frontier/tactics";
import { CaptainsPanel, FindCard, GeneralLine, LeadLine, LeadPicker, lossCell, oddsCell } from "./command";
import { readRaid } from "@/game/frontier/generals";
import { ForceLine, ForecastLine, ShipPicker, orderText, Price } from "./parts";
import { DotPicture } from "./paper";
import { RolePicker } from "./realm";
import { BaseScene } from "./base";
import { BuildingArt } from "./buildings";
import { TIME_H, refuseTime, trapChance } from "@/game/frontier/fights";
import { LessonPicker, openOffer } from "./lesson";
import { WatchButton } from "./replay";
import { ShipArt } from "./ships";
import * as I from "../icons";

const H = 3_600_000;


// ---------- shared panels ----------

function HeatMeter() {
  const g = useFrontier();
  const heat = F.heatNow(g.save, g.now);
  return (
    <Panel fold="heat" open title="Remnant heat" meta={`${heat.toFixed(1)} / ${MAX_HEAT}`}>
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

export function Incoming() {
  const g = useFrontier();
  const r = g.save.incoming;
  if (!r) return null;
  const home = F.defenceAgainst(g.save, r);
  const place = r.target ? planetAt(g.save.seed, r.target)?.name : g.save.homeName;
  const away = g.save.fleets.filter((f) => f.phase !== "home");
  return (
    <Panel title={<span className="danger-text">Raid heading for {place}{r.target ? ` (${r.target})` : ""}</span>} meta={<Countdown endsAt={r.arrivesAt} now={g.now} />} className="span2 danger-panel">
      <Progress startedAt={r.launchedAt} endsAt={r.arrivesAt} now={g.now} tone="gold" />
      <GeneralLine id={r.general} />
      {r.rival && <div className="general-line"><Face name={rivalDef(r.rival).name} size={48} /><p><b>{rivalDef(r.rival).name}, {rivalDef(r.rival).title}.</b> <span className="muted">{rivalDef(r.rival).style}</span></p></div>}
      <dl className="kv" style={{ marginTop: 12 }}>
        <dt>{r.rival ? "Their force" : "Remnant force"}</dt><dd><ForceLine human={!!r.rival} force={r.force} /></dd>
        <dt>Their power</dt><dd>{F.power(r.force)}</dd>
        <dt>Defending {place}</dt><dd><ForceLine force={home} /></dd>
        <dt>Your power there</dt><dd className={F.power(home) >= F.power(r.force) ? "teal" : "gold"}>{F.power(home)}{!r.target && g.levels.shield_generator ? ` + shield ${g.levels.shield_generator * 10}%` : ""}</dd>
        <dt>Arrives</dt><dd>{when(r.arrivesAt, g.now)}</dd>
      </dl>
      <div style={{ marginTop: 12 }}><ForecastLine f={forecastRaid({ ...g.save, levels: g.levels }, r)} goal={r.target ? "to keep the planet" : "to lose no stock"} /></div>
      <p className="muted" style={{ fontSize: 13, margin: "10px 0 0" }}>
        {r.target ? "If they break through, they occupy the planet until you free it. Send ships to stand guard, or raise its Bulwark in time." : <>Surviving raiders take up to {Math.round(F.raidShare(g.save) * 100)}% of each stockpile. Buildings are never harmed. {away.length > 0 ? `${away.length} fleet${away.length === 1 ? " is" : "s are"} away: recall them on the Fleet screen to help defend.` : "Build escorts, Gun Platforms or a Shield Generator before they arrive."}</>}
      </p>
      <CallToArms />
      <Meet r={r} />
      {r.target && <button className="btn" style={{ marginTop: 10 }} onClick={() => g.setTarget(r.target!)}>Send guards to {place}</button>}
    </Panel>
  );
}

/** Catch a raid on its way, hold it up, or go for the world it left. */
function Meet({ r }: { r: F.Raid }) {
  const g = useFrontier(), s = { ...g.save, stock: g.stock, levels: g.levels };
  const spots = R.meetPoints(s, r, g.now), waiting = s.fleets.find((f) => f.hunt?.raid === r.id && f.phase === "out");
  const [spot, setSpot] = useState<number | null>(null);
  const [send, setSend] = useState<Record<ShipId, number>>(F.fleetSet({}));
  const [lead, setLead] = useState<R.Lead>({});
  const at = spots.find((p) => p.system === spot) ?? spots[0], name = (n: number) => (sightAt(s, coordOf(n, 1)) === "open" ? nameOfSystem(s, n) : `system ${n}`);
  const home = r.home && sightAt(s, r.home) !== "dark" ? r.home : null;
  const known = readRaid(s, r), all = at ? APPROACHES.map((a) => ({ id: a.id, odds: forecastMeet(s, send, r, { ...lead, approach: a.id }) })) : [];
  const plan = (mode: R.HuntMode) => R.meetPlan(s, r, at.system, send, mode, g.now, lead.captain), go = (mode: R.HuntMode) => g.run((sv, t) => R.intercept(sv, at.system, send, mode, t, undefined, lead), "Your ships are on their way to the ambush.");
  return (
    <div className="meet">
      <h3 className="sub-h">Meet them on the way</h3>
      {waiting && <p className="teal" style={{ fontSize: 13, margin: "0 0 8px" }}>{F.shipCount(waiting.ships)} ships lie in wait near {name(systemOf(waiting.coord))}. They meet in <Countdown endsAt={waiting.arrivesAt} now={g.now} />.</p>}
      {at ? <>
        <div className="seg" role="group" aria-label="Where" style={{ marginBottom: 10 }}>{spots.map((p) => <button key={p.system} aria-pressed={p === at} onClick={() => setSpot(p.system)}>{name(p.system)} <span className="mono" style={{ opacity: 0.75, fontSize: 12 }}>{duration(p.at - g.now)}</span></button>)}</div>
        <ShipPicker value={send} onChange={(v) => setSend({ ...v, lander: 0 })} max={s.ships} armed />
        {F.shipCount(send) > 0 && <>
          <div style={{ marginTop: 12 }}><LeadPicker value={lead} onChange={setLead} formation={known} unknown="You will read this general once you have met before." where="raid" rows={[
            { label: "You destroy them", cells: all.map((o) => oddsCell(o.odds?.win)) },
            { label: "Ships lost", cells: all.map((o) => lossCell(o.odds)) },
            { label: "Salvage", cells: all.map((o) => `×${+(RAID_SALVAGE[o.id] * (known ? FORMATIONS[known].raid.salvage : 1)).toFixed(2)}`) },
            { label: "If they get through", cells: all.map((o) => (o.id === "siege" && !r.delayed ? `${R.DELAY_H} h later` : "they fly on")) },
          ]} /></div>
          {plan("catch").why ? <p className="gold" style={{ fontSize: 13, margin: "8px 0 0" }}>{plan("catch").why}</p> : <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>Fuel {plan("catch").fuel.minerals} Minerals{plan("catch").burn ? ", on full burn to be there in time" : ""}. You fire first, but there are no turrets out there. What gets through flies on.</p>}
          <div className="choices" style={{ marginTop: 10 }}>
            <button className="btn primary" disabled={!!plan("catch").why || !lead.approach} onClick={() => go("catch")}>{lead.approach ? "Catch them" : "Pick how you attack"}</button>
            <button className="btn" disabled={!!plan("delay").why} title={plan("delay").why ?? undefined} onClick={() => go("delay")}>Hold them up {R.DELAY_H} h</button>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>{plan("delay").why && !plan("catch").why ? plan("delay").why : `Holding them up costs a quarter of the ships you send, and a tenth of theirs.`}</p>
        </>}
      </> : <p className="muted" style={{ fontSize: 13, margin: 0 }}>They already passed the last place where you could meet them.</p>}
      {home && <p style={{ fontSize: 13, margin: "12px 0 0" }}>They left {sightAt(s, home) === "open" ? planetAt(s.seed, home)!.name : "a signal"} ({home}) nearly empty. Win there before they arrive and the raid falls apart. <button className="linkish teal" onClick={() => g.setTarget(home)}>Look at it</button></p>}
    </div>
  );
}

export function ReinforceCard({ f }: { f: F.Fleet }) {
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

/** They want a few hours to leave. Waiting is cheap, unless they are lying. */
export function PleaCard({ f }: { f: F.Fleet }) {
  const g = useFrontier(), name = planetAt(g.save.seed, f.coord)?.name ?? f.coord;
  return (
    <Panel title={<span className="gold">{name} asks for time</span>} meta={<>until <Countdown endsAt={f.arrivesAt} now={g.now} /></>} className="span2 event-card">
      <p style={{ margin: "0 0 10px" }}>&quot;Give us {TIME_H} hours and the planet is yours.&quot; Most of them keep their word. About {Math.round(trapChance(g.save) * 100)}% use the hours to call for help. If you say nothing, your fleet waits.</p>
      <button className="btn" onClick={() => g.run((s, t) => refuseTime(s, f.id, t), "The attack has begun.")}>No. Attack now</button>
    </Panel>
  );
}
export const pleading = (f: F.Fleet) => f.phase === "out" && !!f.plea && !f.plea.fight;

export function LandingCard({ f }: { f: F.Fleet }) {
  const g = useFrontier();
  const [claiming, setClaiming] = useState(false);
  const [role, setRole] = useState<RoleId | null>(null);
  const opts = F.landingOptions({ ...g.save, stock: g.stock }, f, g.now);
  const price = F.claimPrice(g.save, f), later = !!opts.find((o) => o.id === "claim")?.later;
  const p = F.planets(g.save).find((x) => x.coord === f.coord)!, full = F.claimWaitsFor(g.save) === "slot";
  return (
    <Panel title={<span className="teal">Landed on {p.name}</span>} meta={f.coord} className="span2 event-card">
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 10 }}>
        <span style={{ flex: "none" }}><PlanetArt kind={p.kind} id={p.coord} size={56} /></span>
        <div style={{ fontSize: 13 }}>Your fleet holds the surface: <ForceLine force={f.ships} />. {f.waitClaim ? <span className="teal">It claims the planet as a {roleDef(f.waitClaim).name.toLowerCase()} by itself, as soon as {full ? "you have a free colony slot" : "you can pay"}. You can still choose something else.</span> : <>Orders expire in <Countdown endsAt={(f.landedAt ?? f.arrivesAt) + 12 * H} now={g.now} />, then your commander plunders if possible.</>}{f.partner?.cut ? ` ${partnerName(f.partner)} takes ${Math.round(f.partner.cut * 100)}% of the loot and wrecks.` : ""}</div>
      </div>
      <WatchButton report={g.save.reports.find((r) => r.kind === "battle" && r.coord === f.coord && r.at === f.landedAt)} />
      <div className="rows" style={{ marginTop: 6 }}>
        {opts.map((o) => (
          <div key={o.id} className="row" style={{ alignItems: "flex-start" }}>
            <span className="grow" style={{ fontSize: 13 }}><b style={{ fontWeight: 600, opacity: o.ok ? 1 : 0.5 }}>{o.label}</b><div className={o.ok ? "muted" : "muted dim"}>{o.ok ? o.text : o.later && !f.waitClaim ? `${o.why} Pick a role now and the fleet waits, then claims it by itself.` : o.why}</div>{o.id === "claim" && <Price cost={price} />}</span>
            {o.id === "claim" && full ? <button className="btn sm" onClick={() => g.setView("realm")}>Open Colonies</button> : <button className={`btn sm ${o.id === "claim" && o.ok ? "primary" : ""}`} disabled={!o.ok && !o.later} onClick={() => o.id === "claim" ? setClaiming(!claiming) : g.run((s, t) => F.chooseLanding(s, f.id, o.id, t))}>{o.ok ? "Choose" : o.later ? (f.waitClaim ? "Change role" : "Claim later") : "Locked"}</button>}
          </div>
        ))}
      </div>
      {claiming && !full && (
        <div style={{ marginTop: 12 }}>
          <h3 className="sub-h">What will {p.name} do for you?</h3>
          <RolePicker coord={f.coord} value={role} onChange={setRole} />
          <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={!role} onClick={() => role && g.run((s, t) => F.chooseLanding(s, f.id, "claim", t, role), later ? `Your fleet waits on ${p.name} until you can pay.` : `Your fleet holds ${p.name}.`)}>{role ? `Claim as ${roleDef(role).name.toLowerCase()}${later ? " as soon as I can pay" : ""}` : "Pick a role"}</button>
        </div>
      )}
    </Panel>
  );
}

function Decisions() {
  const g = useFrontier();
  return (
    <>
      <EventCard />
      <OfferCard />
      {g.save.fleets.filter((f) => f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer).map((f) => <ReinforceCard key={f.id} f={f} />)}
      {g.save.fleets.filter(pleading).map((f) => <PleaCard key={f.id} f={f} />)}
      {g.save.fleets.filter((f) => f.phase === "landed").map((f) => <LandingCard key={f.id} f={f} />)}
      {g.save.fleets.filter((f) => f.phase === "exploring").map((f) => <FindCard key={f.id} f={f} />)}
    </>
  );
}

function StandingOrders() {
  const g = useFrontier();
  const o = g.save.orders;
  const set = (x: Partial<F.Orders>) => g.run((s, t) => F.setOrders(s, x, t), "Standing orders changed.");
  return (
    <Panel fold="orders" title="Standing orders" meta="while away" className="span2">
      <div className="orders">
        <label>When reinforcements head for a fleet&apos;s target
          <select className="field" value={o.reinforce} onChange={(e) => set({ reinforce: e.target.value as F.Orders["reinforce"] })}>
            <option value="press">Fly on, unless I say otherwise</option>
            <option value="careful">Turn back if they are strong</option>
            <option value="retreat">Always turn back</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={o.defend} onChange={(e) => set({ defend: e.target.checked })} /><span>Send half my warships at home to a colony that will be raided<span className="muted"> They fly home after the fight. Your base has fewer defenders meanwhile.</span></span></label>
        <label className="check"><input type="checkbox" checked={o.meet} onChange={(e) => set({ meet: e.target.checked })} /><span>Send half my warships at home to catch a raid on its way<span className="muted"> Only if they will probably win. Your base has fewer defenders meanwhile.</span></span></label>
        {g.save.path?.id === "warden" && <label className="check"><input type="checkbox" checked={o.arms} onChange={(e) => set({ arms: e.target.checked })} /><span>Use Call to Arms as soon as a raid is seen</span></label>}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Strong means more than a third of the fleet&apos;s power. You give each fleet its landing order at launch, on the Map screen.</p>
    </Panel>
  );
}

function FleetRows() {
  const g = useFrontier();
  const fleets = g.save.fleets.filter((f) => f.phase !== "home");
  if (!fleets.length) return <div className="empty">No fleets out. Pick a target on the Map screen.</div>;
  return (
    <div className="rows">
      {fleets.map((f) => {
        const end = f.phase === "holding" ? f.claim!.until : f.phase === "out" ? f.arrivesAt : f.phase === "back" ? f.returnsAt! : (f.landedAt ?? f.arrivesAt) + 12 * H;
        const start = f.phase === "out" ? f.launchedAt : f.phase === "back" ? f.backAt ?? f.arrivesAt : f.landedAt ?? f.arrivesAt;
        const near = `the signal near ${nameOfSystem(g.save, systemOf(f.coord))}`;
        const label = f.find ? (f.phase === "out" ? `To ${near}` : f.phase === "back" ? `Back from ${near}` : `At ${near}, waiting for orders`) : f.hunt && f.phase === "out" ? `Lying in wait near ${nameOfSystem(g.save, systemOf(f.coord))}` : f.phase === "out" ? (f.wait && g.now >= f.arrivesAt - f.wait ? `Around ${f.coord}, wearing them down` : `To ${f.coord}`) : f.phase === "back" ? `Back from ${f.hunt ? nameOfSystem(g.save, systemOf(f.coord)) : f.coord}` : f.phase === "holding" ? `Holding ${f.coord} for your outpost` : f.waitClaim ? `On ${f.coord}, claims it once ${F.claimWaitsFor(g.save) === "slot" ? "a colony slot is free" : "you can pay"}` : `On ${f.coord}, waiting for orders`;
        return (
          <div className="row" key={f.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
              <span><b style={{ fontWeight: 500 }}>{label}</b>{f.reinforce?.seen && f.phase === "out" && <span className="chip gold" style={{ marginLeft: 6 }}>+{f.reinforce.drones} drones</span>}<div><ForceLine force={f.ships} /></div>{f.siege && <div className="danger-text" style={{ fontSize: 12 }}>The siege of The Bastion</div>}{f.phase === "out" && f.partner && <div className="blue-text" style={{ fontSize: 12 }}>With {partnerName(f.partner)}: <ForceLine force={f.partner.ships} /></div>}{f.phase === "out" && f.order && <div className="muted" style={{ fontSize: 12 }}>On landing: {orderText(f.order)}</div>}<LeadLine f={f} /></span>
              <span style={{ display: "flex", gap: 8, alignItems: "center", flex: "none" }}>
                {!f.waitClaim && <Countdown endsAt={end} now={g.now} />}
                {f.phase === "out" && <button className="btn sm" onClick={() => g.run((s, t) => F.recall(s, f.id, t), "Fleet turned back.")}>Recall</button>}
                {f.phase === "holding" && <button className="btn sm" title="The outpost materials are lost." onClick={() => g.run((s, t) => F.recall(s, f.id, t), "Claim given up. The fleet is flying home.")}>Give up claim</button>}
              </span>
            </div>
            {f.waitClaim ? <Price cost={F.claimPrice(g.save, f)} /> : <Progress startedAt={start} endsAt={end} now={g.now} tone={f.phase === "back" ? "blue" : "gold"} />}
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
    ...g.save.queues.filter((q) => q.finishesAt > g.now).map((q) => ({ id: q.id, label: q.kind === "ship" ? `${q.count} × ${UNITS[q.target as ShipId].name}` : `${nameOfBuilding(q.target)} → ${q.targetLevel}`, start: q.startedAt, end: q.finishesAt })),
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
    <Panel fold="objectives" title="Side goals" meta={`${g.save.objectivesDone.length}/${F.F_OBJECTIVES.length}`}>
      {open.length === 0 && <div className="empty">There is nothing left to prove. What remains is how this season ends.</div>}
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
      <PageHead path={`overview/${HOME_COORD}`} title={<>Commander <span className="teal">{s.alias}</span></>}
        sub={away > 15 * 60_000 ? `You were away for ${duration(away)}. ${s.homeName} kept working.` : `${s.homeName} · ${raceDef(s.race).name} · Sector 7`} />
      <Columns items={[
        [0, <SeasonOver key="over" />],
        [0, <SeasonPanel key="season" />],
        [0, <SiegePanel key="siege" />],
        [0, <Incoming key="raid" />],
        [0, <Decisions key="decisions" />],
        [0, <PlanCard key="plans" />],
        [0, <OmenCard key="omens" />],
        [0, <LeviathanCard key="leviathan" />],
        [1, <NewMessage key="message" />],
        !s.path && [0, <PathCard key="path" />],
        [1, <Panel key="fleets" title="Fleets" meta={`${F.shipCount(s.ships)} ships at home`} className="span2"><FleetRows /></Panel>],
        [1, <HeatMeter key="heat" />],
        [2, <Promises key="promises" />],
        s.path && [1, <PathCard key="path" />],
        [2, <Panel key="running" title="Running" className="span2"><Running /></Panel>],
        [1, <Objectives key="goals" />],
        [2, <Panel key="log" fold="log" title="Log" className="span2">
          <div className="rows">
            {s.log.slice(0, 8).map((l) => (
              <div key={l.id} className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
                <span className={`chip ${l.kind === "raid" ? "gold" : l.kind === "battle" ? "blue" : l.kind === "objective" ? "teal" : ""}`}>{l.kind}</span>
                <span className="grow">{l.text}</span>
                <span className="muted mono" style={{ fontSize: 11 }}>{when(l.at, g.now)}</span>
              </div>
            ))}
          </div>
        </Panel>],
      ]} />
    </>
  );
}

// ---------- Base ----------

/** Orders that run one after the other: the first with its progress, the rest waiting. */
function QueueLines({ jobs, lanes = 1 }: { lanes?: number; jobs: { id: string; label: string; start: number; end: number }[] }) {
  const g = useFrontier();
  if (!jobs.length) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      {jobs.map((j, i) => (
        <div key={j.id} style={{ marginBottom: 6 }}>
          <div className="queue-line"><span className={i < lanes && j.start <= g.now ? "teal" : "muted"}>{j.label}</span><Countdown endsAt={j.end} now={g.now} /></div>
          {i < lanes && j.start <= g.now && <Progress startedAt={j.start} endsAt={j.end} now={g.now} />}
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
  const live = useLive(), blocked = !!missing(live, shipNeeds(type)), each = perOrder(g.save, type), edge = F.shipEdge(live);
  return (
    <Panel title="Shipyard" meta={`level ${g.levels.shipyard ?? 0}`} className="span2">
      <QueueLines jobs={queue.map((q) => ({ id: q.id, label: `${q.count} × ${UNITS[q.target as UnitId].name}`, start: q.startedAt, end: q.finishesAt }))} />
      {queue.length < F.queueLength(g.save) && (
        <>
          <div className="seg" role="group" aria-label="Ship type" style={{ width: "100%", marginBottom: 8 }}>
            {F.yardShips(g.save).map((k) => <button key={k} style={{ flex: 1 }} aria-pressed={type === k} onClick={() => setType(k)}>{UNITS[k].name}</button>)}
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "0 0 8px" }}><ShipArt unit={type} people={g.save.race} size={132} /><p className="muted" style={{ fontSize: 12, margin: 0 }}>{UNITS[type].blurb}</p></div>
          <dl className="kv" style={{ marginBottom: 10 }}>
            <dt>Attack / hull</dt><dd>{UNITS[type].attack} / {UNITS[type].hull}{edge !== 1 && <span className={edge > 1 ? "teal" : "gold"}> {edge > 1 ? "+" : "−"}{Math.round(Math.abs(edge - 1) * 100)}%</span>}</dd>
            {UNITS[type].cargo && <><dt>Cargo</dt><dd>{F.shipCargo(g.save, type)}</dd></>}
            <dt>Speed</dt><dd>{d.speed < 1 ? "very fast" : d.speed === 1 ? "fast" : d.speed < 1.2 ? "medium" : "slow"}</dd>
            <dt>Build time</dt><dd>{duration(F.shipsSeconds(g.save, type, count, g.levels) * 1000)}</dd>
          </dl>
          <Needs needs={shipNeeds(type)} />
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="stepper">
              <button type="button" className="btn sm" aria-label="Fewer" onClick={() => setCount(Math.max(1, count - 1))}><I.IconMinus /></button>
              <input className="field mono" inputMode="numeric" value={count} onChange={(e) => setCount(Math.max(1, Math.min(MAX_SHIP_BATCH, Number(e.target.value.replace(/\D/g, "")) || 1)))} aria-label="How many" />
              <button type="button" className="btn sm" aria-label="More" onClick={() => setCount(Math.min(MAX_SHIP_BATCH, count + 1))}><I.IconPlus /></button>
            </span>
            <Price cost={cost} />
            <button className="btn primary" style={{ marginLeft: "auto" }} disabled={blocked || !g.canAfford(cost)} onClick={() => g.run((s, t) => F.buildShips(s, type, count, t), `Building ${count * each} ${UNITS[type].name.toLowerCase()}${count * each === 1 ? "" : "s"}.`)}>Build {count}{each > 1 ? `, get ${count * each}` : ""}</button>
          </div>
        </>
      )}
    </Panel>
  );
}

/** What the next level brings, in a few words. */
function effectOf(s: F.FSave, { def, target }: ReturnType<typeof orderFor>, lvl: number) {
  const guns = F.gunsPerLevel(s);
  return def.produces ? `${productionAt(def as never, lvl)} → ${productionAt(def as never, target)} ${def.produces.resource}/h` : def.id === "gun_platform" ? `+${guns} home turret${guns === 1 ? "" : "s"}` : def.effect;
}
function OrderButton({ id, o, small }: { id: string; o: ReturnType<typeof orderFor>; small?: boolean }) {
  const g = useFrontier(), live = useLive(), full = g.queue("building").length >= F.queueLength(g.save), first = o.target === 1;
  return <button className={`btn ${small ? "sm" : ""} primary`} aria-label={small ? `${first ? "Build" : "Upgrade"} ${o.def.name}${first ? "" : ` to level ${o.target}`}` : undefined} disabled={!!missing(live, o.needs) || full || !g.canAfford(o.cost)} onClick={() => g.run((sv, t) => F.upgrade(sv, id, t), `${o.def.name} ordered.`)}>{full ? "Queue full" : first ? (small ? "Build" : "Build it") : small ? `To ${o.target}` : `Upgrade to ${o.target}`}</button>;
}

/** On a desktop: every building under each other, to compare and order without opening one by one. */
function BuildingList({ picked, onPick }: { picked: string; onPick: (id: string) => void }) {
  const g = useFrontier(), live = useLive();
  return (
    <Panel title="Buildings" className="building-list">
      {BUILDINGS.map((b) => {
        const o = orderFor(live, g.levels, b.id), lvl = g.levels[b.id] ?? 0, special = specOf(g.save, b.id), maxed = o.target > maxLevel(b as never), open = picked === b.id;
        return (
          <div key={b.id} className={`build-row ${open ? "on" : ""}`}>
            <BuildingArt id={b.id} lvl={lvl} race={g.save.race} /><button className="build-name" aria-expanded={open} onClick={() => onPick(b.id)}><b>{b.name}</b> <span className="muted mono">{lvl || "not built"}{o.target - lvl > 1 && <span className="teal"> +{o.target - lvl - 1}</span>}</span><span className="muted build-effect">{maxed ? "This is as large as it gets." : effectOf(g.save, o, lvl)}</span></button>
            {!maxed && <><span className="build-price"><Price cost={o.cost} /><span className="muted mono">{duration(baseSeconds(b, o.target) * 1000)}</span></span><OrderButton id={b.id} o={o} small /></>}
            {!maxed && <div className="build-needs"><Needs needs={o.needs} /></div>}
            {open && <div className="build-more">{b.blurb}{special && <div><b className="teal">{special.name}</b> {special.good} <span className="gold">{special.price}</span></div>}</div>}
          </div>
        );
      })}
    </Panel>
  );
}

/** What you can do with one building: everything the long list used to say. */
function BuildingCard({ id }: { id: string }) {
  const g = useFrontier(), live = useLive(), o = orderFor(live, g.levels, id), { def, target } = o, lvl = g.levels[id] ?? 0, special = specOf(g.save, id);
  const waiting = target - lvl - 1, maxed = target > maxLevel(def as never), effect = effectOf(g.save, o, lvl);
  return (
    <Panel title={def.name} meta={lvl ? `level ${lvl}` : "not built yet"} className="span2 building-card">
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 10 }}><BuildingArt id={id} lvl={lvl} race={g.save.race} size={104} /><p className="muted" style={{ margin: 0, fontSize: 13.5 }}>{def.blurb}</p></div>
      {effect && <div className="mono" style={{ fontSize: 13, marginBottom: 10 }}>{effect}</div>}
      {special && <div className="spec-line"><b className="teal">{special.name}</b> {special.good} <span className="gold">{special.price}</span></div>}
      {waiting > 0 && <div className="teal" style={{ fontSize: 13, marginBottom: 8 }}>{waiting} level{waiting === 1 ? "" : "s"} queued</div>}
      {maxed ? <div className="muted" style={{ fontSize: 13 }}>This is as large as it gets.</div> : <>
        <Needs needs={o.needs} />
        <div className="act-row">
          <span><Price cost={o.cost} /> <span className="muted mono" style={{ fontSize: 12 }}>{duration(baseSeconds(def, target) * 1000)}</span></span>
          <OrderButton id={id} o={o} />
        </div>
      </>}
    </Panel>
  );
}
const BUILDINGS = [...FRONTIER_BUILDINGS, ...ECON_BUILDINGS];
function orderFor(s: F.FSave, levels: Record<string, number>, id: string) {
  const def = BUILDINGS.find((b) => b.id === id)!, target = (levels[id] ?? 0) + s.queues.filter((q) => q.kind === "building" && q.target === id && (levels[id] ?? 0) < q.targetLevel).length + 1;
  return { def, target, cost: F.buildCost(s, def, target), needs: buildingNeeds(s, id, target) };
}

export function BaseScreen() {
  const g = useFrontier();
  const s = g.save;
  const queue = g.queue("building");
  const home = F.homeForce(s);
  const live = useLive(), phone = usePhone();
  const ready = new Set(queue.length >= F.queueLength(s) ? [] : BUILDINGS.filter((b) => { const o = orderFor(live, g.levels, b.id); return o.target <= maxLevel(b as never) && !missing(live, o.needs) && g.canAfford(o.cost); }).map((b) => b.id));
  // Opens on something you can do, the lowest building first.
  const [picked, setPicked] = useState<string>(() => [...ready].sort((a, b) => (g.levels[a] ?? 0) - (g.levels[b] ?? 0))[0] ?? "metal_extractor");
  // Brought here by a "Needs" label: open that building, also when you were on this screen already.
  const [sought, setSought] = useState<typeof g.seek>(null);
  if (g.seek !== sought) {
    setSought(g.seek);
    if (g.seek && "building" in g.seek) setPicked(g.seek.building);
  }
  useEffect(() => {
    if (sought) document.querySelector(".building-card, .build-row.on")?.scrollIntoView({ block: "center" });
  }, [sought]);
  return (
    <>
      <PageHead path={`base/${HOME_COORD}`} title={s.homeName} sub={!phone ? "Everything you can build, with what it costs and what it does." : "Tap a building to work on it. An arrow means you can upgrade it now."} />
      <BaseScene picked={picked} onPick={setPicked} ready={ready} />
      <Columns items={[
        [0, phone ? <BuildingCard key={picked} id={picked} /> : <BuildingList key="list" picked={picked} onPick={setPicked} />],
        [1, <Panel key="queue" title="Construction" meta={`${queue.length}/${F.queueLength(s)} orders`}>
          {queue.length === 0 ? <div className="empty">Nothing is being built. Line up {F.queueLength(s)} orders. {buildLanes(s) > 1 ? "Two are built at the same time." : "They run one after the other."}</div> : <>
            <QueueLines lanes={buildLanes(s)} jobs={queue.map((q) => ({ id: q.id, label: `${nameOfBuilding(q.target)} to ${q.targetLevel}`, start: q.startedAt, end: q.finishesAt }))} />
            <button className="linkish muted" onClick={() => g.run((sv, t) => F.cancelBuilding(sv, t), "Last order cancelled and refunded.")}>Cancel last order</button>
          </>}
        </Panel>],
        phone && [0, <SpecChoices key="spec" />],
        [1, <Shipyard key="yard" />],
        !phone && [1, <SpecChoices key="spec" />],
        [2, <Panel key="defence" fold="defence" title="Home defence" meta={`power ${F.power(home)}`}>
          <dl className="kv">
            <dt>Ships at home</dt><dd><ForceLine force={s.ships} /></dd>
            <dt>Turrets</dt><dd>{home.turret ?? 0}</dd>
            <dt>Shield</dt><dd>{(g.levels.shield_generator ?? 0) * 10}%</dd>
            <dt>Power</dt><dd className="teal">{F.power(home)}</dd>
            <dt>Storage cap</dt><dd>{fmt(g.cap)}</dd>
          </dl>
        </Panel>],
        !phone && [2, <TradePost key="trade" />],
        !phone && [2, <ExchangePanel key="exchange" />],
      ]} />
      {phone && <div style={{ marginTop: 16 }}><TradePost /><ExchangePanel /></div>}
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
      <Columns items={[
        [0, <Decisions key="decisions" />],
        [0, <Panel key="out" title="Out in the sector" className="span2"><FleetRows /></Panel>],
        [1, <Panel key="home" fold="athome" title="At home" meta={`${F.shipCount(s.ships)} ships`}>
          <dl className="kv">
            {SHIP_IDS.filter((k) => COMMON_SHIPS.includes(k) || s.ships[k] > 0).map((k) => <Fragment key={k}><dt>{UNITS[k].name}s</dt><dd>{s.ships[k]}</dd></Fragment>)}
            <dt>Lost so far</dt><dd>{s.stats.shipsLost}</dd>
          </dl>
          <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={() => g.setView("base")}>Build ships</button>
        </Panel>],
        [1, <CaptainsPanel key="captains" />],
        [2, <StandingOrders key="orders" />],
        [2, <Panel key="units" fold="units" title="Who beats whom" className="span2">
          <div className="rows">
            {([...F.yardShips(s), "drone", "turret", "raider"] as UnitId[]).map((k) => (
              <div key={k} className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
                <ShipArt unit={k} people={k === "drone" || k === "turret" || k === "raider" ? "remnant" : s.race} size={84} />
                <span style={{ minWidth: 70 }}><b style={{ fontWeight: 600 }}>{UNITS[k].name}</b><div className="muted mono" style={{ fontSize: 11 }}>{UNITS[k].attack}/{UNITS[k].hull}</div></span>
                <span className="grow muted">{UNITS[k].blurb}</span>
              </div>
            ))}
          </div>
        </Panel>],
      ]} />
    </>
  );
}

// ---------- Reports ----------

/** Scans on an old screen: tap a line and it prints what the scan found, a sentence at a time. */
function ScanLog({ list, unread, open, setOpen }: { list: F.Report[]; unread: Set<string>; open: string | null; setOpen: (id: string | null) => void }) {
  const g = useFrontier(), line = (i: number) => ({ ["--i"]: i }) as CSSProperties;
  return (
    <div className="crt scan-log">
      {list.map((r) => (
        <div key={r.id}>
          <button className="report-h" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
            <span className="grow">{open === r.id ? "v" : ">"} {r.title}{unread.has(r.id) && <> <span className="new">new</span></>}</span>
            <span className="crt-dim">{when(r.at, g.now)}</span>
          </button>
          {open === r.id && (
            <div className="crt scan-out fresh">
              <DotPicture kind="scan" seed={Number((r.coord ?? "").replace(/\D/g, ""))} style={line(0)} />
              <div>{(r.body.match(/[^.]+\.+/g) ?? [r.body]).map((x, i, all) => <p key={i} className={r.won === false && i === all.length - 1 ? "warn" : ""} style={line(i * 2 + 2)}>{x.trim()}</p>)}</div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function ReportsScreen() {
  const g = useFrontier();
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"fights" | "scans">("fights");
  // New reports stay bold for this visit; the badge clears as soon as you look.
  const [unread] = useState(() => new Set(g.save.unread));
  const lists = { fights: g.save.reports.filter((r) => r.kind !== "scan"), scans: g.save.reports.filter((r) => r.kind === "scan") };
  const hasUnread = g.save.unread.length > 0;
  useEffect(() => { if (hasUnread) g.run((s) => F.markRead(s)); }, [hasUnread]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHead path="reports" title="Reports" sub="Battles, raids, landings and scans. New ones stand out." />
      <div className="seg report-tabs" role="group" aria-label="Which reports">
        {(["fights", "scans"] as const).map((k) => { const n = lists[k].filter((r) => unread.has(r.id)).length; return <button key={k} aria-pressed={tab === k} onClick={() => { setTab(k); setOpen(null); }}>{k === "fights" ? "Fights and landings" : "Scans"}{n > 0 ? ` (${n} new)` : ""}</button>; })}
      </div>
      {tab === "scans" && lists.scans.length > 0 ? <ScanLog list={lists.scans} unread={unread} open={open} setOpen={setOpen} /> : <Panel>
        {lists[tab].length === 0 && <div className="empty">{tab === "scans" ? "No scans yet. Pick a planet on the Map screen." : "No fights yet."}</div>}
        <div className="rows">
          {lists[tab].map((r) => (
            <div key={r.id} className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <button className="report-h" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <span className={`dot ${r.won === false ? "gold" : "teal"}`} />
                <span className="grow" style={{ textAlign: "left", fontWeight: unread.has(r.id) ? 600 : 400 }}>{r.title}{openOffer(r, g.now) && <span className="chip gold" style={{ marginLeft: 8 }}>choose</span>}</span>
                <span className="muted mono" style={{ fontSize: 11 }}>{when(r.at, g.now)}</span>
              </button>
              {open === r.id && (
                <div style={{ fontSize: 13 }}>
                  <p style={{ margin: "4px 0 8px" }}>{r.body}</p>
                  {r.moment && <p className={r.moment.good ? "teal" : "gold"} style={{ margin: "0 0 8px" }}><b>{r.moment.good ? "A stroke of luck." : "Bad luck."}</b> {r.moment.text}</p>}
                  <WatchButton report={r} />
                  <LessonPicker report={r} />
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
      </Panel>}
    </>
  );
}

// ---------- Profile ----------

export const SPEEDS = [1, 10, 60];
export function SpeedButtons() {
  const g = useFrontier();
  return <>{SPEEDS.map((sp) => <button key={sp} className={`btn sm ${g.speed === sp ? "primary" : ""}`} aria-pressed={g.speed === sp} onClick={() => g.setSpeed(sp)}>{sp}×</button>)}</>;
}

/** On a phone the speed buttons live here instead of in the top bar. */
function TestSpeed() {
  return (
    <Panel title="Test speed" className="phone-only">
      <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>1× is the real pace. 10× and 60× are for testing. While the game is closed, time runs at 1×.</p>
      <div style={{ display: "flex", gap: 8 }} role="group" aria-label="Test speed"><SpeedButtons /></div>
    </Panel>
  );
}

/** For old phones, and for people who like it still. */
function CalmMode() {
  const { calm, setCalm } = useFrontier();
  return (
    <Panel title="Calm map">
      <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>Everything stays visible, but nothing blinks or drifts. Easier on an older phone and its battery.</p>
      <button className="btn" aria-pressed={calm} onClick={() => setCalm(!calm)}>{calm ? "Turn movement back on" : "Make it calm"}</button>
    </Panel>
  );
}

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
    g.replaceSave(t); g.sync.acted(); setIncoming(""); g.setToast({ text: `Loaded ${t.save.alias}'s run.`, tone: "ok" });
  };
  return (
    <>
      <PageHead path={`commanders/${s.alias}`} title={<span className="mono">{s.alias}</span>} sub={`Commander since ${when(s.createdAt, g.now)}`} />
      <div className="grid g3">
        <RaceCard />
        <Panel fold="record" title="Record">
          <dl className="kv">
            <dt>Landings won</dt><dd>{s.stats.wins}</dd>
            <dt>Landings lost</dt><dd>{s.stats.losses}</dd>
            <dt>Brought home</dt><dd>{fmt(s.stats.plundered)}</dd>
            <dt>Planets claimed</dt><dd>{s.stats.claimed ?? 0}</dd>
            <dt>Raids survived</dt><dd>{s.stats.raidsSurvived}</dd>
            <dt>Raids repelled</dt><dd>{s.stats.raidsRepelled}</dd>
            <dt>Ships lost</dt><dd>{s.stats.shipsLost}</dd>
            <dt>Farthest win</dt><dd>{s.stats.farthestWin ? systemName(s.seed, s.stats.farthestWin) : "none yet"}</dd>
          </dl>
        </Panel>
        <SyncPanel />
        <Panel fold="code" title="Save code" className="span2">
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>A copy of your game as text: a backup, or a way to move it without linking.</p>
          <button className="btn" onClick={copy}>Copy save code</button>
          {code && <textarea className="field mono" rows={3} readOnly value={code} onFocus={(e) => e.currentTarget.select()} style={{ fontSize: 11, marginTop: 8 }} />}
          <textarea className="field mono" rows={2} placeholder="Paste a save code" value={incoming} onChange={(e) => setIncoming(e.target.value)} style={{ fontSize: 11, marginTop: 10 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={async () => { const c = await readClipboard(); if (c) load(c); }}>Paste from clipboard</button>
            <button className="btn" disabled={!incoming.trim()} onClick={() => load(incoming)}>Load</button>
          </div>
        </Panel>
        <TestSpeed />
        <CalmMode />
        <HallOfHonour />
        <Panel title="Start over">
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>A new season replaces this one{g.sync.link ? ", on your linked devices too" : ""}. Your hall of honour stays. Copy your save code first if you want to keep the rest.</p>
          <button className="btn" onClick={() => setConfirm(true)}>Start a new season</button>
          {confirm && <NewSeason onClose={() => setConfirm(false)} />}
        </Panel>
      </div>
    </>
  );
}
