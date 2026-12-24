"use client";

// One planet, as a panel over whatever you were looking at: from below on a phone, at the side on a desktop (Plan 5, 7.1).

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as F from "@/game/frontier/engine";
import { LANDING_WAIT_H, MAX_ALERT, MAX_ROLE_LEVEL, ROLES, SCANS, roleDef, type RoleId, type ShipId } from "@/game/frontier/config";
import { turretsAt } from "@/game/frontier/colonies";
import { FACTIONS, factionDef, isFriendly, type FactionId } from "@/game/frontier/factions";
import { Face } from "./faces";
import { hasPact, rivalDef } from "@/game/frontier/rivals";
import { itShuts } from "@/game/frontier/leviathan";
import { FEATURES, SHIFTS, TERRAIN, aptitude, aptLine, closedUntil, featureHinted, featureKnown, kindOf, madeFor, shiftAt, terrainOf } from "@/game/frontier/kinds";
import { mine } from "@/game/frontier/breakthroughs";
import { compareLandings, forecastLanding, type Forecast, type LandingOption } from "@/game/frontier/forecast";
import { sightAt } from "@/game/frontier/fog";
import { JOINT_EVERY_H, JOINT_TRAIT, cutOf, jointBlocked, partnerShips } from "@/game/frontier/joint";
import { PlanetArt } from "../art";
import { IconClose } from "../icons";
import { RewardLine, ago, duration, range, usePhone } from "../ui";
import { flightNeeds, missing, roleNeeds } from "@/game/frontier/needs";
import { knownFormation } from "@/game/frontier/tactics";
import type { Lead } from "@/game/frontier/raids";
import { LeadPicker, LordHere, lossCell, oddsCell, type CompareRow } from "./command";
import { Needs, useLive } from "./needs";
import { ForceLine, ForecastLine, ORDER_LABEL, Price, ScanBar, ShipPicker } from "./parts";
import { TurnWorld } from "./path";
import { PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

export function Sheet({ title, coord, meta, onClose, children }: { title: ReactNode; coord?: string; meta?: ReactNode; onClose: () => void; children: ReactNode }) {
  const phone = usePhone();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  // On a phone the page behind it stays put.
  useEffect(() => {
    if (!phone) return;
    document.documentElement.classList.add("held");
    return () => document.documentElement.classList.remove("held");
  }, [phone]);
  return (
    <>
      {phone && <div className="sheet-backdrop" onClick={onClose} />}
      <section ref={box} className="planet-sheet" role="dialog" aria-modal={phone} aria-label={coord ? `Planet ${coord}` : typeof title === "string" ? title : undefined} tabIndex={-1}>
        <header className="sheet-h">
          <h2>{title}{coord && <> <span className="muted mono">{coord}</span></>}</h2>
          {meta && <span className="mono muted">{meta}</span>}
          <button className="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </>
  );
}

/** What this planet is made for and what is special about it, as far as your scans tell (Plan 7, 2.1 to 2.4). */
function Character({ coord, ground }: { coord: string; /** you know how a fight goes there */ ground: boolean }) {
  const g = useFrontier(), s = g.save, k = kindOf(s, coord), rare = featureKnown(s, coord), shift = shiftAt(s, coord), t = TERRAIN[terrainOf(s, coord)];
  return (
    <section className="character" aria-label="What this planet is like">
      <b className="verdict">{madeFor(s, coord)}</b>
      <p>{k.text}</p>
      <p className="traits"><span className="teal">+ {aptLine(k.good, aptitude(s, coord, k.good))}</span><span className="gold">− {aptLine(k.bad, aptitude(s, coord, k.bad))}</span></p>
      {ground && <p><b>{t.name}.</b> <span className="muted">{t.text}</span></p>}
      {rare ? <p className="rare"><b>{FEATURES[rare].name}.</b> {FEATURES[rare].text} <span className="teal">{FEATURES[rare].gives}, while you hold it.</span></p>
        : featureHinted(s, coord) && <p className="rare">There is something here your instruments can&apos;t name. An activity scan might.</p>}
      {shift && <p className="shift"><b>{shift.on ? `${SHIFTS[shift.id].name}, over in ` : `${SHIFTS[shift.id].name} in `}{duration((shift.on ? shift.until : shift.from) - g.now)}.</b> {shift.on ? SHIFTS[shift.id].now : `${SHIFTS[shift.id].soon} It lasts ${SHIFTS[shift.id].hours} h.`}</p>}
    </section>
  );
}

/** What a fleet is sent for. It decides which order it takes along (4.3). */
type Goal = "take" | "raid" | "wait";
const GOALS: { id: Goal; name: string; text: string }[] = [
  { id: "take", name: "Take the planet", text: "It becomes your colony. Needs a lander." },
  { id: "raid", name: "Raid it", text: "Grab something and fly home." },
  { id: "wait", name: "Decide there", text: "The fleet waits for your orders." },
];
function GoalPicker({ value, onChange, full }: { value: Goal; onChange: (v: Goal) => void; /** no room for another colony */ full: boolean }) {
  return (
    <div className="tactics goals" role="group" aria-label="What is this fleet for?">
      {GOALS.map((x) => (
        <button key={x.id} type="button" aria-pressed={value === x.id} disabled={x.id === "take" && full} onClick={() => onChange(x.id)}>
          <b>{x.name}</b><span className="muted">{x.id === "take" && full ? F.SLOTS_FULL : x.text}</span>
        </button>
      ))}
    </div>
  );
}
function RaidPicker({ value, onChange }: { value: F.LandingOption; onChange: (v: F.LandingOption) => void }) {
  const g = useFrontier();
  const plain = (["plunder", "ransack", "salvage", "archives", "sabotage", "leave"] as F.LandingOption[]).filter((c) => c !== "ransack" || g.save.path?.id === "privateer");
  return (
    <label className="order-pick">After the landing
      <select className="field" value={value} onChange={(e) => onChange(e.target.value as F.LandingOption)}>{plain.map((c) => <option key={c} value={c}>{ORDER_LABEL[c]}</option>)}</select>
    </label>
  );
}
/** Everything about taking this planet in one place: what it becomes, what it costs and whether it will work. */
function TakePlan({ coord, landers, odds, how, role, onRole }: { coord: string; landers: number; odds: Forecast | null; /** the approach you picked */ how?: LandingOption; role: RoleId; onRole: (r: RoleId) => void }) {
  const g = useFrontier(), s = g.save, live = useLive();
  const remnant = F.planets(s).find((p) => p.coord === coord)?.known !== "wild", price = how?.outpost ?? F.nextClaimCost(s), hold = how?.hold ?? F.holdHours(s, coord);
  const chance = odds?.claim;
  return (
    <div className="take-plan">
      <label className="order-pick">It becomes a
        <select className="field" value={role} onChange={(e) => onRole(e.target.value as RoleId)}>
          {ROLES.map((r) => { const why = missing(live, roleNeeds(r.id)); return <option key={r.id} value={r.id} disabled={!!why}>{r.name}{aptitude(s, coord, r.id) > 1 ? ", strong here" : aptitude(s, coord, r.id) < 1 ? ", weak here" : ""}{why ? ` (${why.replace(/\.$/, "").toLowerCase()})` : ""}</option>; })}
        </select>
      </label>
      {landers === 0 ? <p className="gold">{s.ships.lander > 0 ? "Add a lander: without one you can win, but not take the planet." : "You have no landers at home. Build one at the Shipyard first."}</p>
        : chance !== undefined ? <ForecastLine f={{ win: chance, loss: [0, 0], share: 0, rough: false }} goal="that the planet becomes yours" bare />
        : remnant && !how ? <p className="gold">Pick how you attack to see your chance of taking it.</p>
        : <p className="gold">Scan the planet first to see your chance of taking it.</p>}
      {landers > 0 && chance !== undefined && odds!.win - chance > 0.1 && <p className="gold">They shoot at your landers too, and one has to survive. A quarter more escorts and strikers helps most, a few extra landers too.</p>}
      <p className="muted">{remnant ? `After the fight your fleet holds the planet for ${hold} h, and they may strike back.` : `Your fleet stays ${hold} h while the outpost goes up.`} Then it flies home{mine(s, "prefabs") ? "" : ", and one lander stays behind"}.</p>
      <div className="take-cost"><span className="muted">Outpost, paid on arrival</span><Price cost={price} /></div>
      {!g.canAfford(price) && <p className="muted">Can&apos;t pay yet when you land? Then the fleet waits there and takes the planet as soon as you can.</p>}
    </div>
  );
}

function PlanetDetail({ coord, onDone }: { coord: string; onDone: () => void }) {
  const g = useFrontier();
  const s = g.save;
  const p = F.planets(s).find((x) => x.coord === coord)!;
  const [send, setSend] = useState<Record<ShipId, number>>(() => F.fleetSet({ lander: !p.colony && p.known === "wild" && F.colonySlotsLeft(s) > 0 ? Math.min(1, s.ships.lander) : 0 }));
  const owner = p.known, open = sightAt(s, coord) === "open";
  const [loot, setLoot] = useState<F.LandingOption>("plunder"), [role, setRole] = useState<RoleId>(() => { const best = kindOf(s, coord).good; return missing(s, roleNeeds(best)) ? "mine" : best; });
  const [wanted, setGoal] = useState<Goal>(owner === "wild" ? "take" : "wait"), full = F.colonySlotsLeft(s) <= 0;
  const goal = full && wanted === "take" ? "wait" : wanted;
  const order: F.LandingOrder | undefined = goal === "take" ? { choice: "claim", role } : goal === "raid" ? { choice: loot } : undefined;
  // Taking a planet starts with landers on board: one for a free planet, a few where they shoot back.
  const pickGoal = (v: Goal) => { setGoal(v); if (v === "take" && send.lander === 0) setSend({ ...send, lander: Math.min(s.ships.lander, owner === "wild" ? 1 : 3) }); };
  const [burn, setBurn] = useState(false);
  const [lead, setLead] = useState<Lead>({});
  const mins = F.flightMinutes(s, coord, send, burn, lead.captain);
  const fuel = F.flightFuel(s, coord, send, burn);
  const c = p.colony;
  const flight = flightNeeds(s, coord), far = !!missing({ ...s, levels: g.levels }, flight);
  const busy = p.fleet && p.fleet.phase !== "back";
  const theirLo = c?.occupier ? F.power(c.occupier) : p.defence ? F.power({ drone: p.defence.drones[0], turret: p.defence.turrets[0] }) : null;
  const theirHi = c?.occupier ? theirLo : p.defence ? F.power({ drone: p.defence.drones[1], turret: p.defence.turrets[1] }) : null;
  const [wish, setWish] = useState<FactionId | "">("");
  const partner = wish && !c && !jointBlocked(s, wish, g.now) ? wish : "";
  const along = partner ? partnerShips(s, partner, send) : null;
  const power = F.power(send) + (along ? F.power(along) : 0);
  // Nobody shoots on a free planet, and then there is nothing to choose.
  const fight = c ? !!c.occupier : owner !== "wild", options = fight ? compareLandings(s, coord, send, partner || undefined, lead, g.now) : [];
  const how = options.find((o) => o.id === lead.approach), odds = fight ? how?.odds ?? null : forecastLanding(s, coord, send, partner || undefined, lead, g.now);
  const shut = closedUntil(s, coord, g.now + mins * 60_000 + (fight ? how?.wait[0] ?? 0 : 0) * 3_600_000);
  const flown = fight ? lead : { captain: lead.captain }, some = F.shipCount(send) > 0, hours = (h: number) => duration(h * 3_600_000), away = mins / 60;
  const row = (label: string, cell: (o: LandingOption) => ReactNode): CompareRow => ({ label, cells: options.map(cell) });
  const rows: CompareRow[] = [
    row("You win", (o) => oddsCell(some ? o.odds?.win : undefined)),
    ...(goal === "take" && !c ? [row("It becomes yours", (o) => oddsCell(some ? (send.lander ? o.odds?.claim : 0) : undefined))] : []),
    row("Ships lost", (o) => lossCell(some ? o.odds : null)),
    row("Fight in", (o) => (o.wait[0] === o.wait[1] ? hours(away + o.wait[0]) : `${Math.round(away + o.wait[0])}–${Math.round(away + o.wait[1])}h`)),
    ...(c ? [row("Planet level", (o) => (o.id === "storm" ? Math.max(1, c.level - 1) : o.id === "precision" ? Math.min(MAX_ROLE_LEVEL, c.level + 1) : c.level))]
      : goal === "take" ? [row("Hold it for", (o) => hours(o.hold)), row("Outpost", (o) => <>{o.outpost.metals} Met<br />{o.outpost.minerals} Min</>), row("Starts at level", (o) => (o.level[0] === o.level[1] ? o.level[0] : `${o.level[0]}–${o.level[1]}`))]
      : [row("Plunder", (o) => (some && o.odds?.loot !== undefined ? o.odds.loot.toLocaleString("en-US") : o.id === "storm" ? "less" : o.id === "precision" ? "more" : "normal"))]),
    ...(c ? [] : [row("They call for help", (o) => `${Math.round(o.help * 100)}%`), row("Heat", (o) => (p.rival ? "none" : `+${o.heat}`))]),
  ];
  if (p.faction && open) {
    const f = factionDef(p.faction);
    return (
      <Sheet title={p.name} coord={p.coord} meta={f.name} onClose={onDone}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <PlanetArt kind={p.kind} id={p.coord} size={72} />
          <div style={{ fontSize: 13 }}>
            <p style={{ margin: "0 0 10px" }}>{f.who} {isFriendly(s, f.id) ? "They are your friends: your supply lines may pass, and this planet counts when you complete the system." : "Win their trust and your supply lines may pass through here."}</p>
            <button className="btn sm" onClick={() => g.setView("factions")}>Talk to them</button>
          </div>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title={open ? p.name : "Unknown world"} coord={p.coord} meta={c ? (c.occupier ? "occupied colony" : "your colony") : p.rival ? rivalDef(p.rival).name : owner === "wild" ? "unclaimed" : owner ?? "unknown"} onClose={onDone}>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <PlanetArt kind={p.kind} id={p.coord} size={72} hidden={!p.known && !p.colony && !p.faction} role={c?.role} level={c?.level} lost={!!c?.occupier} tone={PEOPLE_COLOR[s.race]} />
        {c ? <dl className="kv" style={{ flex: "1 1 240px" }}>
          <dt>Role</dt><dd>{roleDef(c.role).name} {c.level}</dd>
          {c.occupier ? <><dt>Occupiers</dt><dd className="gold"><ForceLine force={c.occupier} /></dd></> : <><dt>Turrets</dt><dd>{turretsAt(s, coord)}</dd><dt>Guard</dt><dd><ForceLine force={c.guard} /></dd></>}
        </dl> : <dl className="kv" style={{ flex: "1 1 240px" }}>
          <dt>Kind</dt><dd>{open ? p.kind : "?"}</dd>
          <dt>Distance</dt><dd>{p.system - 1}</dd>
          <dt>Owner</dt><dd>{p.rival ? <span style={{ color: rivalDef(p.rival).color }}>{rivalDef(p.rival).name}</span> : owner === "remnant" ? <span className="gold">Remnant</span> : owner === "wild" ? "unclaimed" : "? (surface scan)"}</dd>
          <dt>Defences</dt><dd>{p.defence ? <>{range(p.defence.drones)} drone{p.defence.drones[1] === 1 ? "" : "s"} · {range(p.defence.turrets)} turret{p.defence.turrets[1] === 1 ? "" : "s"}{!p.defence.exact && <span className="muted"> (estimate)</span>}</> : owner === "wild" ? "none" : "?"}</dd>
          {p.defence && <><dt>Source</dt><dd className="muted">{p.defence.from}, {ago(g.now - p.defence.at)}</dd></>}
          <dt>Loot</dt><dd>{p.intel.surface ? <RewardLine reward={p.intel.surface.loot} /> : "?"}</dd>
          <dt>Alert</dt><dd>{p.intel.activity ? <>{p.intel.activity.alert}/{MAX_ALERT} · {Math.round(p.intel.activity.reinforce * 100)}% calls for help <span className="muted">({ago(g.now - p.intel.activity.at)})</span></> : "?"}</dd>
        </dl>}
      </div>

      {open && !c && <LordHere coord={coord} />}
      {p.rival && <div className="general-line"><Face name={rivalDef(p.rival).name} size={48} /><p><b>{p.rival && hasPact(s, p.rival, g.now) ? "You have a pact." : "Held by a rival."}</b> {hasPact(s, p.rival, g.now) ? "End it first if you want to attack." : "Attack it like any other world: no Heat, but it costs trust, and somebody will want it back."} <button className="linkish" onClick={() => { onDone(); g.setView("factions"); }}>Talk to {rivalDef(p.rival).short}</button></p></div>}
      {open && (p.known || c) && <Character coord={coord} ground={!!c || !!p.intel.defence} />}

      {!c && <><h3 className="sub-h">Scan</h3>
      <div className="scan-grid">
        {SCANS.map((k) => {
          const cost = F.scanCost(s, k.id, coord);
          const running = p.scanning.find((j) => j.kind === k.id);
          return (
            <div key={k.id} className="scan-opt">
              <b>{k.name}</b>
              <span className="muted">{k.blurb}</span>
              <span className="mono" style={{ fontSize: 11 }}>{F.scanMinutes(s, k.id, coord, g.levels)} min · {cost.data} Data · {Math.round(F.noticeChance(s, k.id, coord) * 100)}% they notice</span>
              <button className="btn sm" disabled={!!running || !g.canAfford(cost)} onClick={() => g.run((sv, t) => F.scan(sv, k.id, coord, t), `${k.name} started.`)}>{running ? "Scanning…" : "Scan"}</button>
              {running && <ScanBar job={running} />}
            </div>
          );
        })}
      </div></>}

      <TurnWorld coord={coord} />

      <h3 className="sub-h">{c ? (c.occupier ? "Free this planet" : "Send ships to stand guard") : "Send a fleet"}</h3>
      {!busy && <Needs needs={flight} />}
      {far ? <p className="muted" style={{ fontSize: 13 }}>Your fleets can&apos;t fly this far yet. Scans can.</p> : busy ? <p className="muted" style={{ fontSize: 13 }}>A fleet is already there or on its way.</p> : F.shipCount(s.ships) === 0 ? <p className="muted" style={{ fontSize: 13 }}>No ships at home. Build some at the Shipyard.</p> : (
        <>
          {!c && <GoalPicker value={goal} onChange={pickGoal} full={full} />}
          <ShipPicker value={send} onChange={setSend} max={s.ships} />
          <dl className="kv" style={{ margin: "10px 0" }}>
            <dt>Travel</dt><dd>{duration(mins * 60_000)}{burn ? " out" : " each way"}</dd>
            <dt>Fuel</dt><dd>{fuel.minerals} Minerals</dd>
            <dt>{along ? "Power together" : "Your power"}</dt><dd className="teal">{power}</dd>
            {(!c || c.occupier) && <><dt>Their power</dt><dd>{theirLo === null ? (owner === "wild" ? "0" : "unknown") : theirLo === theirHi ? theirLo : `${theirLo}–${theirHi}`}{p.defence && !p.defence.exact ? " (estimate)" : ""}</dd></>}
            {!c && <><dt>Cargo</dt><dd>{F.cargoRoom(s, send)}</dd></>}
          </dl>
          <LeadPicker value={lead} onChange={setLead} formation={knownFormation(s, coord, g.now)} unknown="A defence scan shows it. They change it every two days." fight={fight} rows={rows} />
          <label className="check burn"><input type="checkbox" checked={burn} onChange={(e) => setBurn(e.target.checked)} /><span>Full burn<span className="muted"> There 40% sooner, for four times the fuel. Home at normal speed.</span></span></label>
          {odds && (!fight || odds.rough) ? <ForecastLine f={odds} /> : !odds && fight && some && (how || !options[0]?.odds) && <p className="gold" style={{ fontSize: 13, margin: "0 0 10px" }}>No forecast: you don&apos;t know who waits there. A surface scan gives a rough one, a defence scan an exact one.</p>}
          {!c && goal !== "take" && send.lander === 0 && F.shipCount(send) > 0 && <p className="gold" style={{ fontSize: 12, margin: "0 0 8px" }}>{F.cargoRoom(s, send) > 0 ? "No landers: you can win and plunder, but not claim the planet." : "No landers: you can win the fight, but not claim or plunder the planet."}</p>}
          {!c && s.factions && (
            <label className="order-pick">Attack together
              <select className="field" value={partner} onChange={(e) => setWish(e.target.value as FactionId | "")}>
                <option value="">On my own</option>
                {FACTIONS.map((f) => { const why = jointBlocked(s, f.id, g.now); return <option key={f.id} value={f.id} disabled={!!why}>{f.name}{why ? ` (${why})` : ""}</option>; })}
              </select>
            </label>
          )}
          {partner && along && <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>{F.shipCount(along) ? <>They bring <ForceLine force={along} /> and take {Math.round(cutOf(partner, send, along) * 100)}% of the loot.</> : "Pick your ships: the more you send, the more they bring."} {JOINT_TRAIT[partner]} Once every {JOINT_EVERY_H} h.</p>}
          {!c && goal === "take" && <TakePlan coord={coord} landers={send.lander} odds={odds} how={how} role={role} onRole={setRole} />}
          {!c && goal === "raid" && <RaidPicker value={loot} onChange={setLoot} />}
          {!c && goal === "wait" && F.shipCount(send) > 0 && <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>{send.lander > 0 ? "Your landers do nothing until you choose. " : ""}The fleet waits {LANDING_WAIT_H} h for your orders, then takes what it can carry and flies home.</p>}
          {shut && <p className="gold" style={{ fontSize: 13, margin: "0 0 10px" }}>{itShuts(s, coord, shut - 1) ? "The Leviathan lies over this place when you would arrive." : "The crust is open when you would arrive."} Nobody can land for another {duration(shut - g.now)}.</p>}
          <button className="btn primary" style={{ width: "100%" }} disabled={!!shut || !!(p.rival && hasPact(s, p.rival, g.now)) || F.shipCount(send) === 0 || (fight && !lead.approach) || (!c && goal === "take" && send.lander === 0) || !g.canAfford(fuel)} onClick={() => { if (g.run((sv, t) => F.launch(sv, coord, send, t, undefined, c ? undefined : order, partner || undefined, burn, flown), `Fleet launched to ${coord}.`)) onDone(); }}>{fight && !lead.approach && some ? "Pick how you attack first" : !c && goal === "take" ? `Launch and take ${open ? p.name : coord}` : `Launch to ${coord}`}</button>
        </>
      )}
    </Sheet>
  );
}

/** The planet you picked, on any screen. */
export function PlanetSheet() {
  const g = useFrontier();
  const { setTarget } = g;
  const known = g.target && F.planets(g.save).some((p) => p.coord === g.target && p.owner !== "home");
  if (!known) return null;
  return <PlanetDetail key={g.target} coord={g.target!} onDone={() => setTarget(null)} />;
}
