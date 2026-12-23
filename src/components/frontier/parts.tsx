"use client";

import type { Force } from "@/game/frontier/combat";
import { COMMON_SHIPS, SHIP_IDS, UNITS, roleDef, scanDef, type ShipId, type UnitId } from "@/game/frontier/config";
import type { LandingOption, LandingOrder, ScanJob } from "@/game/frontier/engine";
import { Countdown, Progress } from "../ui";
import { ShipArt } from "./ships";
import { useFrontier } from "./state";
import * as I from "../icons";

export function ForceLine({ force, empty = "none" }: { force: Force; empty?: string }) {
  const parts = (Object.keys(force) as UnitId[]).filter((k) => (force[k] ?? 0) > 0).map((k) => `${force[k]} ${UNITS[k].name}${force[k] === 1 ? "" : "s"}`);
  return <span className="mono" style={{ fontSize: 12 }}>{parts.join(" · ") || empty}</span>;
}

export function ShipPicker({ value, onChange, max }: { value: Record<ShipId, number>; onChange: (v: Record<ShipId, number>) => void; max: Record<ShipId, number> }) {
  const { race } = useFrontier().save;
  return (
    <div className="ship-picker">
      {SHIP_IDS.filter((k) => COMMON_SHIPS.includes(k) || max[k] > 0).map((k) => (
        <label key={k}>
          <span className="race-h"><ShipArt unit={k} people={race} size={34} /><span>{UNITS[k].name} <span className="muted">/ {max[k]}</span></span></span>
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
