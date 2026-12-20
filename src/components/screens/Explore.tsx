"use client";

import { useState } from "react";
import { useGame } from "../state";
import { useLaunch } from "./Galaxy";
import * as L from "@/game/local";
import { PROBE_TYPES, RISKS, failChance, probeCost, probeSeconds, probeType, type ProbeType, type Risk } from "@/game/config";
import { jumpsOn, type MissionKind } from "@/game/map";
import { CostLine, Countdown, PageHead, Panel, Progress, RewardLine, duration, when } from "../ui";

const KINDS: { id: MissionKind; label: string; help: string }[] = [
  { id: "scan", label: "Scan", help: "Reveal the planets and signals of a detected system." },
  { id: "survey", label: "Survey", help: "Land instruments on a scanned planet. This is how discoveries are made." },
  { id: "investigate", label: "Investigate", help: "Follow an unknown signal to its source. Long, risky, and rarely boring." },
];

export function ExploreScreen() {
  const g = useGame();
  const s = g.v;
  const { minutesFor, launch } = useLaunch();
  const [kind, setKind] = useState<MissionKind>("scan");
  const [target, setTarget] = useState("");
  const [probeId, setProbeId] = useState("");
  const [risk, setRisk] = useState<Risk>("normal");
  const [buildType, setBuildType] = useState<ProbeType>("surveyor");
  const probeJob = g.activeQueue("probe");
  const sysName = (id: string) => s.map.systems.find((x) => x.id === id)?.name ?? id;
  const inFlight = new Set(g.missions.map((m) => m.targetId));

  const targets = (kind === "scan"
    ? s.map.systems.filter((x) => x.state === "detected").map((x) => ({ id: x.id, label: x.name, systemId: x.id, strength: 1, locked: false }))
    : kind === "survey"
      ? s.map.planets.filter((p) => !p.home && p.state === "scanned").map((p) => ({ id: p.id, label: `${p.name} (${sysName(p.systemId)})`, systemId: p.systemId, strength: 1, locked: false }))
      : s.map.signals.filter((x) => x.state === "detected").map((x) => ({ id: x.id, label: `${x.label} · str ${x.strength}`, systemId: x.systemId, strength: x.strength, locked: (g.tech.signal_analysis ?? 0) < x.strength }))
  ).filter((x) => !inFlight.has(x.id));
  const t = targets.find((x) => x.id === target && !x.locked) ?? targets.find((x) => !x.locked);
  const docked = s.probes.filter((p) => p.status === "docked");
  const probe = docked.find((p) => p.id === probeId) ?? L.defaultProbe(docked);
  const mins = t ? minutesFor(kind, t.systemId, t.strength, probe?.type, risk) : 0;
  const chance = failChance(probe?.type, risk, g.tech);
  const slotsFree = g.slots - s.probes.length;
  const pType = probe ? probeType(probe.type) : null;

  return (
    <>
      <PageHead path="exploration" title="Exploration" sub="Probes are your only ships. Each returns home after its mission, unless something out there keeps it." />

      <div className="grid g3">
        <Panel title="Launch a probe" meta={`${g.probesDocked}/${s.probes.length} docked`}>
          <div role="tablist" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 6, marginBottom: 12 }}>
            {KINDS.map((k) => (
              <button key={k.id} role="tab" aria-selected={kind === k.id} className={`btn sm ${kind === k.id ? "primary" : ""}`} onClick={() => { setKind(k.id); setTarget(""); }}>{k.label}</button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>{KINDS.find((k) => k.id === kind)?.help}</p>
          <label className="muted" style={{ fontSize: 12 }} htmlFor="target">Target</label>
          <select id="target" className="field" value={t?.id ?? ""} onChange={(e) => setTarget(e.target.value)} style={{ margin: "4px 0 12px" }}>
            {targets.length === 0 && <option value="">No valid targets right now</option>}
            {targets.map((x) => <option key={x.id} value={x.id} disabled={x.locked}>{x.label}{x.locked ? " (needs Signal Analysis)" : ""}</option>)}
          </select>
          {docked.length > 0 && (
            <>
              <label className="muted" style={{ fontSize: 12 }} htmlFor="probe">Probe</label>
              <select id="probe" className="field" value={probe?.id ?? ""} onChange={(e) => setProbeId(e.target.value)} style={{ margin: "4px 0 12px" }}>
                {docked.map((p) => <option key={p.id} value={p.id}>{p.name} · {probeType(p.type).name}</option>)}
              </select>
            </>
          )}
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Approach</div>
          <div className="seg" role="group" aria-label="Approach" style={{ marginBottom: 6, width: "100%" }}>
            {RISKS.map((r) => <button key={r.id} style={{ flex: 1 }} aria-pressed={risk === r.id} onClick={() => setRisk(r.id)}>{r.name}</button>)}
          </div>
          <p className="muted" style={{ fontSize: 12, margin: "0 0 10px" }}>{RISKS.find((r) => r.id === risk)?.blurb}</p>
          {t && (
            <dl className="kv" style={{ marginBottom: 12 }}>
              <dt>Distance</dt><dd>{jumpsLabel(s, t.systemId)}</dd>
              <dt>Duration</dt><dd>{duration(mins * 60_000)}</dd>
              <dt>Chance to lose probe</dt><dd style={{ color: chance > 0 ? "var(--gold)" : undefined }}>{Math.round(chance * 100)}%{kind !== "scan" && !pType?.hazardProof ? " + hazards" : ""}</dd>
              {pType && pType.reward !== 1 && <><dt>Yield</dt><dd>{pType.reward > 1 ? "+" : ""}{Math.round((pType.reward - 1) * 100)}%</dd></>}
            </dl>
          )}
          <button className="btn primary" style={{ width: "100%" }} disabled={!t || !probe} onClick={() => t && probe && launch(kind, t.id, t.label, { probeId: probe.id, risk })}>
            {g.probesDocked < 1 ? "No probes docked" : "Launch"}
          </button>
        </Panel>

        <Panel title="In flight" meta={`${g.missions.length}`} className="span2">
          {g.missions.length === 0 && <div className="empty">No probes in flight.</div>}
          <div className="rows">
            {g.missions.map((m) => (
              <div className="row" key={m.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <span><span style={{ textTransform: "capitalize" }}>{m.kind}</span> · <b style={{ fontWeight: 500 }}>{m.label}</b><div className="muted mono" style={{ fontSize: 11 }}>{m.probe}</div></span>
                  <Countdown endsAt={m.arrivesAt} now={g.now} />
                </div>
                <Progress startedAt={m.launchedAt} endsAt={m.arrivesAt} now={g.now} tone="gold" />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Probe bay" meta={`${s.probes.length}/${g.slots} slots`}>
          {s.probes.map((p) => (
            <div key={p.id} className="row" style={{ padding: "6px 0" }}>
              <span className="grow mono" style={{ fontSize: 13 }}>{p.name} <span className="muted">· {probeType(p.type).name}</span></span>
              <span className={`chip ${p.status === "docked" ? "teal" : "gold"}`}>{p.status === "docked" ? "docked" : "in flight"}</span>
            </div>
          ))}
          {s.probesLost > 0 && <p className="muted" style={{ fontSize: 12 }}>{s.probesLost} probe{s.probesLost === 1 ? "" : "s"} lost.</p>}
          {probeJob ? (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><span className="teal">Building {probeJob.target}</span><Countdown endsAt={probeJob.finishesAt} now={g.now} /></div>
              <Progress startedAt={probeJob.startedAt} endsAt={probeJob.finishesAt} now={g.now} />
            </div>
          ) : (
            <div style={{ marginTop: 10 }}>
              <div className="seg" role="group" aria-label="Probe type" style={{ width: "100%", marginBottom: 6 }}>
                {PROBE_TYPES.map((p) => <button key={p.id} style={{ flex: 1 }} aria-pressed={buildType === p.id} onClick={() => setBuildType(p.id)}>{p.name}</button>)}
              </div>
              <p className="muted" style={{ fontSize: 12, margin: "0 0 8px" }}>{probeType(buildType).blurb}</p>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div><CostLine cost={probeCost(buildType, g.tech)} have={g.stock} /><div className="mono muted" style={{ fontSize: 12 }}>{duration(probeSeconds(buildType, g.tech) * 1000)}</div></div>
                <button className="btn sm" disabled={slotsFree < 1 || !g.canAfford(probeCost(buildType, g.tech))} onClick={() => g.run((sv, t) => L.buildProbe(sv, t, buildType), `${probeType(buildType).name} construction started.`)}>
                  {slotsFree < 1 ? "Bay full" : `Build ${probeType(buildType).name.toLowerCase()}`}
                </button>
              </div>
            </div>
          )}
        </Panel>

        <section style={{ gridColumn: "1 / -1" }}>
          <h2 style={{ fontSize: 14, margin: "8px 0 12px" }}>Mission reports</h2>
          {s.reports.length === 0 && <div className="empty">No reports yet. Your first probe will write one when it returns.</div>}
          <div className="grid g2">
            {s.reports.map((r) => (
              <article key={r.id} className={r.kind === "scan" ? "panel" : "disc-card"}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className={r.kind === "scan" ? "" : "h"} style={{ fontWeight: 600 }}>{r.title}</span>
                  {r.pending && <span className="chip gold">decide</span>}
                  {r.choice && r.choice !== "auto" && <span className="chip">{r.choice === "study" ? "studied" : r.choice === "harvest" ? "harvested" : "left untouched"}</span>}
                  {r.probeLost && <span className="chip">probe lost</span>}
                </div>
                <div className="mono muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>{r.location} · {when(r.at, g.now)}</div>
                <p className="lead" style={{ margin: "0 0 8px" }}>{r.body}</p>
                {r.decoded && <p className="gold mono" style={{ fontSize: 13, margin: "0 0 8px" }}>{r.decoded}</p>}
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  {r.pending ? <button className="btn sm gold" onClick={() => g.setView("command")}>Decide what to do</button> : r.choice === "preserve" ? <span className="mono muted" style={{ fontSize: 12 }}>waiting for the site to answer</span> : <RewardLine reward={r.reward} />}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function jumpsLabel(s: L.View, systemId: string) {
  const j = jumpsOn(s.map.lanes, s.homeSystem, systemId);
  return j === 0 ? "home system" : `${j} jump${j === 1 ? "" : "s"}`;
}
