"use client";

// The commander path (Plan 4, 2.2): the choice, and its action once chosen.

import { useState } from "react";
import * as F from "@/game/frontier/engine";
import { PATHS, TURN_H, pathDef, type PathId } from "@/game/frontier/paths";
import { UNITS, type RoleId } from "@/game/frontier/config";
import { planetAt } from "@/game/frontier/sector";
import { worldAt } from "@/game/frontier/front";
import { Countdown, Panel, Progress } from "../ui";
import { RolePicker } from "./realm";
import { Price } from "./parts";
import { useFrontier } from "./state";

/** Shown on Command: the choice while it is open, then what your path can do right now. */
export function PathCard() {
  const g = useFrontier();
  const s = g.save;
  const [pick, setPick] = useState<PathId | null>(null);
  if (!s.path) {
    if (!F.pathOpen(s)) return null;
    return (
      <Panel title={<span className="teal">Choose your commander path</span>} meta="once per run" className="span2 event-card">
        <p style={{ margin: "0 0 12px", fontSize: 13 }}>Three ways to rule Sector 7. Each has a ship nobody else can build and an action of its own. You choose once, and there is no hurry.</p>
        <div className="offer-grid" role="radiogroup" aria-label="Commander path">
          {PATHS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={pick === p.id} className={`role-opt ${pick === p.id ? "on" : ""}`} onClick={() => setPick(p.id)}>
              <b>{p.name}</b>
              <span className="muted">{p.style}</span>
              <span><span className="teal">Always: </span>{p.passive}</span>
              <span><span className="teal">{UNITS[p.ship].name}: </span>{UNITS[p.ship].blurb.replace(/^\w+ ship\. /, "")}</span>
              <span><span className="teal">{p.action}: </span>{p.actionText} <span className="muted">Ready again after {p.cooldownH} h.</span></span>
            </button>
          ))}
        </div>
        <button className="btn primary" style={{ width: "100%", marginTop: 12 }} disabled={!pick} onClick={() => pick && g.run((sv, t) => F.choosePath(sv, pick, t), `You are a ${pathDef(pick).name} now.`)}>{pick ? `Become a ${pathDef(pick).name} for this run` : "Pick a path"}</button>
      </Panel>
    );
  }
  const d = pathDef(s.path.id), turning = s.path.turning, ready = g.now >= s.path.readyAt;
  return (
    <Panel title={d.name} meta={ready ? <span className="teal">{d.action} ready</span> : <>{d.action} in <Countdown endsAt={s.path.readyAt} now={g.now} /></>}>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{d.passive}</p>
      <p style={{ margin: "8px 0 0", fontSize: 13 }}><b style={{ fontWeight: 600 }}>{d.action}</b> <span className="muted">{d.actionText}</span></p>
      {turning && (
        <div style={{ marginTop: 10 }}>
          <div className="queue-line"><span className="teal">Turning {planetAt(s.seed, turning.coord)?.name}</span><Countdown endsAt={turning.until} now={g.now} /></div>
          <Progress startedAt={turning.startedAt} endsAt={turning.until} now={g.now} />
        </div>
      )}
    </Panel>
  );
}

/** Warden, on the raid card. */
export function CallToArms() {
  const g = useFrontier();
  const { path, incoming } = g.save;
  if (path?.id !== "warden" || !incoming) return null;
  if (incoming.rally) return <p className="teal" style={{ fontSize: 13, margin: "10px 0 0" }}>Call to Arms: the turrets there count double.</p>;
  const ready = g.now >= path.readyAt;
  return <button className="btn" style={{ marginTop: 10, marginRight: 8 }} disabled={!ready} onClick={() => g.run((s, t) => F.callToArms(s, t), "Every gun is manned.")}>{ready ? "Call to Arms: double the turrets" : <>Call to Arms in <Countdown endsAt={path.readyAt} now={g.now} /></>}</button>;
}

/** Shade, on a Remnant planet. */
export function TurnWorld({ coord }: { coord: string }) {
  const g = useFrontier();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<RoleId | null>(null);
  const s = g.save;
  // Only offered once a scan told you who lives there, so it gives nothing away.
  const held = s.colonies[coord];
  if (s.path?.id !== "shade") return null;
  if (held ? !held.occupier : worldAt(s, coord)?.owner !== "remnant" || !(s.intel[coord]?.surface || s.intel[coord]?.activity)) return null;
  if (s.path.turning?.coord === coord) return <><h3 className="sub-h">Turn this world</h3><div className="queue-line"><span className="teal">Your agents are at work</span><Countdown endsAt={s.path.turning.until} now={g.now} /></div>{!held && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Don&apos;t scan or attack here now: if they get alarmed, it fails.</p>}</>;
  const o = F.turnOption({ ...s, stock: g.stock }, coord, g.now);
  return (
    <>
      <h3 className="sub-h">Turn this world</h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>{held ? `Agents talk the occupiers off the planet in ${TURN_H} h, without a fight.` : `Agents talk the planet over in ${TURN_H} h, without a fight. It fails if anything alarms them before then.`}</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Price cost={o.cost} />
        <button className="btn sm" style={{ marginLeft: "auto" }} disabled={!o.ok} aria-expanded={open} onClick={() => held ? g.run((sv, t) => F.turnWorld(sv, coord, held.role, t), "Your agents are on their way.") : setOpen(!open)}>Send agents</button>
      </div>
      {o.why && <p className="gold" style={{ fontSize: 12, margin: "6px 0 0" }}>{o.why}</p>}
      {open && o.ok && !held && (
        <div style={{ marginTop: 10 }}>
          <RolePicker coord={coord} value={role} onChange={setRole} />
          <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={!role} onClick={() => { if (role && g.run((sv, t) => F.turnWorld(sv, coord, role, t), "Your agents are on their way.")) setOpen(false); }}>{role ? "Turn this world" : "Pick a role"}</button>
        </div>
      )}
    </>
  );
}
