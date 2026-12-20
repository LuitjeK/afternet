"use client";

import { useState } from "react";
import { useGame } from "../state";
import { useLaunch } from "./Galaxy";
import { PROBE_COST, PROBE_SECONDS } from "@/game/config";
import { jumpsOn, type MissionKind } from "@/game/map";
import { CostLine, Countdown, PageHead, Panel, Progress, RewardLine, duration, when } from "../ui";

const KINDS: { id: MissionKind; label: string; help: string }[] = [
  { id: "scan", label: "Scan", help: "Reveal the planets and signals of a detected system." },
  { id: "survey", label: "Survey", help: "Land instruments on a scanned planet. This is how discoveries are made." },
  { id: "investigate", label: "Investigate", help: "Follow an unknown signal to its source. Long, risky, and rarely boring." },
];

export function ExploreScreen() {
  const g = useGame();
  const s = g.snap;
  const { minutesFor, launch } = useLaunch();
  const [kind, setKind] = useState<MissionKind>("scan");
  const [target, setTarget] = useState("");
  const probeJob = g.activeQueue("probe");
  const sysName = (id: string) => s.map.systems.find((x) => x.id === id)?.name ?? id;
  const inFlight = new Set(g.missions.map((m) => m.targetId));

  const targets = (kind === "scan"
    ? s.map.systems.filter((x) => x.state === "detected").map((x) => ({ id: x.id, label: x.name, systemId: x.id, strength: 1, locked: false }))
    : kind === "survey"
      ? s.map.planets.filter((p) => !p.owner && p.state === "scanned").map((p) => ({ id: p.id, label: `${p.name} (${sysName(p.systemId)})`, systemId: p.systemId, strength: 1, locked: false }))
      : s.map.signals.filter((x) => x.state === "detected").map((x) => ({ id: x.id, label: `${x.label} · str ${x.strength}`, systemId: x.systemId, strength: x.strength, locked: (g.tech.signal_analysis ?? 0) < x.strength }))
  ).filter((x) => !inFlight.has(x.id));
  const t = targets.find((x) => x.id === target && !x.locked) ?? targets.find((x) => !x.locked);
  const mins = t ? minutesFor(kind, t.systemId, t.strength) : 0;
  const universe = s.channels.find((c) => c.kind === "public");
  const slotsFree = (g.levels.probe_bay ?? 0) - s.probes.length;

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
          {t && (
            <dl className="kv" style={{ marginBottom: 12 }}>
              <dt>Distance</dt><dd>{jumpsLabel(s, t.systemId)}</dd>
              <dt>Duration</dt><dd>{duration(mins * 60_000)}</dd>
              <dt>Probe risk</dt><dd>{kind === "scan" ? "none" : "unknown"}</dd>
            </dl>
          )}
          <button className="btn primary" style={{ width: "100%" }} disabled={g.pending || !t || g.probesDocked < 1} onClick={() => t && launch(kind, t.id, t.label)}>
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

        <Panel title="Probe bay" meta={`${s.probes.length}/${g.levels.probe_bay} slots`}>
          {s.probes.map((p) => (
            <div key={p.id} className="row" style={{ padding: "6px 0" }}>
              <span className="grow mono" style={{ fontSize: 13 }}>{p.name}</span>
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
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10 }}>
              <div><CostLine cost={PROBE_COST} have={g.stock} /><div className="mono muted" style={{ fontSize: 12 }}>{duration(PROBE_SECONDS * 1000)}</div></div>
              <button className="btn sm" disabled={g.pending || slotsFree < 1 || !g.canAfford(PROBE_COST)} onClick={() => g.run(() => g.actions.buildProbe(), "Probe construction started.")}>
                {slotsFree < 1 ? "Bay full" : "Build probe"}
              </button>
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
                  {r.isFirst && <span className="chip gold">first</span>}
                  {r.probeLost && <span className="chip">probe lost</span>}
                </div>
                <div className="mono muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>{r.location} · {when(r.at, g.now)}</div>
                <p className="lead" style={{ margin: "0 0 8px" }}>{r.body}</p>
                {r.decoded && <p className="gold mono" style={{ fontSize: 13, margin: "0 0 8px" }}>{r.decoded}</p>}
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <RewardLine reward={r.reward} />
                  {r.discoveryId && universe && (
                    <button className="btn sm" disabled={g.pending} onClick={async () => {
                      if (await g.run(() => g.actions.sendMessage(universe.id, `found something: ${r.title}`, r.discoveryId), "Shared in #universe.")) { g.setChannel(universe.id); g.setView("comms"); }
                    }}>Share in #universe</button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function jumpsLabel(s: ReturnType<typeof useGame>["snap"], systemId: string) {
  const j = jumpsOn(s.map.lanes, s.homeSystem, systemId);
  return j === 0 ? "home system" : `${j} jump${j === 1 ? "" : "s"}`;
}
