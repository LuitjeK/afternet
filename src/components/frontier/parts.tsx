"use client";

import type { Cost, Stock } from "@/game/config";
import type { Force } from "@/game/frontier/combat";
import { COMMON_SHIPS, SHIP_IDS, UNITS, roleDef, scanDef, type ShipId, type UnitId } from "@/game/frontier/config";
import type { LandingOption, LandingOrder, ScanJob } from "@/game/frontier/engine";
import { CostLine, Countdown, Progress, duration } from "../ui";
import type { Forecast } from "@/game/frontier/forecast";
import { ShipArt } from "./ships";
import { useFrontier } from "./state";
import * as I from "../icons";

export function ForceLine({ force, empty = "none", human }: { force: Force; empty?: string; /** a rival commander flies fighters, not drones */ human?: boolean }) {
  const parts = (Object.keys(force) as UnitId[]).filter((k) => (force[k] ?? 0) > 0).map((k) => `${force[k]} ${human && k === "drone" ? "Fighter" : UNITS[k].name}${force[k] === 1 ? "" : "s"}`);
  return <span className="mono" style={{ fontSize: 12 }}>{parts.join(" · ") || empty}</span>;
}

export function ShipPicker({ value, onChange, max, armed }: { /** no landers */ armed?: boolean; value: Record<ShipId, number>; onChange: (v: Record<ShipId, number>) => void; max: Record<ShipId, number> }) {
  const { race } = useFrontier().save;
  return (
    <div className="ship-picker">
      {SHIP_IDS.filter((k) => !(armed && k === "lander") && (COMMON_SHIPS.includes(k) || max[k] > 0)).map((k) => (
        <label key={k}>
          <span className="race-h"><ShipArt unit={k} people={race} size={48} /><span>{UNITS[k].name} <span className="muted">/ {max[k]}</span></span></span>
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

export const ORDER_LABEL: Record<LandingOption, string> = { claim: "Claim it", plunder: "Plunder", ransack: "Ransack", salvage: "Salvage the wrecks", archives: "Copy their archives", sabotage: "Sabotage their relay", leave: "Leave quietly" };
export const orderText = (o: LandingOrder) => (o.choice === "claim" && o.role ? `claim as ${roleDef(o.role).name.toLowerCase()}` : ORDER_LABEL[o.choice].toLowerCase());

/** A running scan: time left and a bar that fills. `named` says which scan it is. */
export function ScanBar({ job, named }: { job: ScanJob; named?: boolean }) {
  const { now } = useFrontier();
  return (
    <span className="scan-bar">
      <span>{named ? scanDef(job.kind).name : "Scanning"}<Countdown endsAt={job.finishesAt} now={now} /></span>
      <Progress startedAt={job.startedAt} endsAt={job.finishesAt} now={now} tone="blue" />
    </span>
  );
}

/** A price. When you can't pay it yet, it says how long until you can. */
export function Price({ cost }: { cost: Cost }) {
  const g = useFrontier();
  const short = (Object.keys(cost) as Stock[]).filter((k) => (cost[k] ?? 0) > g.stock[k]);
  const hours = Math.max(0, ...short.map((k) => ((cost[k] ?? 0) - g.stock[k]) / Math.max(1, g.rates[k])));
  const room = short.every((k) => (cost[k] ?? 0) <= g.cap);
  return (
    <span className="price">
      <CostLine cost={cost} have={g.stock} />
      {short.length > 0 && <span className="gold wait">{room ? `in ${duration(Math.ceil(hours * 60) * 60_000)}` : "needs more storage"}</span>}
    </span>
  );
}

const pct = (x: number) => (x >= 0.98 ? "over 95%" : x <= 0.02 ? "under 5%" : `about ${Math.round(x * 20) * 5}%`);
/** What will probably happen, in words you can act on. `goal` says what winning means here. */
export function ForecastLine({ f, goal = "to win", bare }: { f: Forecast; goal?: string; /** only the chance */ bare?: boolean }) {
  const tone = f.win >= 0.8 ? "teal" : f.win >= 0.4 ? "gold" : "danger-text";
  return (
    <div className="forecast">
      <div className="forecast-bar" aria-hidden><i className={tone} style={{ width: `${Math.max(3, f.win * 100)}%` }} /></div>
      <div><b className={tone}>{pct(f.win)}</b> {goal}{bare ? "" : f.loss[1] > 0 ? <>, losing {f.loss[0] === f.loss[1] ? f.loss[0] : `${f.loss[0]} to ${f.loss[1]}`} ship{f.loss[1] === 1 ? "" : "s"}</> : ", without losses"}</div>
      {!bare && f.win > 0.12 && f.win < 0.88 && <div className="muted">An open fight: one unexpected moment can decide it.</div>}
      {f.rough && <div className="muted">From a rough estimate. A defence scan makes this exact.</div>}
    </div>
  );
}
