"use client";

import { useState } from "react";
import { useGame } from "../state";
import { HOME_SYSTEM, PLANETS, REPORTS, SIGNALS, SYSTEMS } from "@/game/mock";
import { jumps, missionMinutes } from "@/game/map";
import { Countdown, PageHead, Panel, Progress } from "../ui";

type Kind = "Scan" | "Survey" | "Investigate";

export function ExploreScreen() {
  const g = useGame();
  const [kind, setKind] = useState<Kind>("Scan");
  const optics = g.research.survey_optics ?? 0;

  const targets = kind === "Scan"
    ? SYSTEMS.filter((s) => s.knowledge === "detected").map((s) => ({ id: s.id, label: s.name, systemId: s.id, strength: 1, locked: false }))
    : kind === "Survey"
      ? PLANETS.filter((p) => !p.owner && p.knowledge === "scanned").map((p) => ({ id: p.id, label: `${p.name} (${SYSTEMS.find((s) => s.id === p.systemId)?.name})`, systemId: p.systemId, strength: 1, locked: false }))
      : SIGNALS.filter((x) => SYSTEMS.find((s) => s.id === x.systemId)?.knowledge !== "unknown").map((x) => ({ id: x.id, label: `${x.label} · str ${x.strength}`, systemId: x.systemId, strength: x.strength, locked: (g.research.signal_analysis ?? 0) < x.strength }));

  const [target, setTarget] = useState<string>("");
  const t = targets.find((x) => x.id === target) ?? targets.find((x) => !x.locked);
  const mins = t ? missionMinutes(kind, jumps(HOME_SYSTEM, t.systemId), optics, t.strength) : 0;
  const [launched, setLaunched] = useState<string | null>(null);

  const active = g.missions.filter((m) => m.endsAt > g.now);

  return (
    <>
      <PageHead path="exploration" title="Exploration" sub="Probes are your only ships. Each returns home after its mission, unless something out there keeps it." />

      <div className="grid g3">
        <Panel title="Launch a probe" meta={`${g.probesFree}/${g.probesTotal} docked`}>
          <div role="tablist" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 6, marginBottom: 12 }}>
            {(["Scan", "Survey", "Investigate"] as Kind[]).map((k) => (
              <button key={k} role="tab" aria-selected={kind === k} className={`btn sm ${kind === k ? "primary" : ""}`} onClick={() => { setKind(k); setTarget(""); setLaunched(null); }}>{k}</button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>
            {kind === "Scan" && "Reveal the planets and signals of a detected system."}
            {kind === "Survey" && "Land instruments on a scanned planet. This is how discoveries are made."}
            {kind === "Investigate" && "Follow an unknown signal to its source. Long, risky, and rarely boring."}
          </p>
          <label className="muted" style={{ fontSize: 12 }} htmlFor="target">Target</label>
          <select id="target" className="field" value={t?.id ?? ""} onChange={(e) => setTarget(e.target.value)} style={{ margin: "4px 0 12px" }}>
            {targets.length === 0 && <option value="">No valid targets</option>}
            {targets.map((x) => <option key={x.id} value={x.id} disabled={x.locked}>{x.label}{x.locked ? " (locked)" : ""}</option>)}
          </select>
          {t && (
            <dl className="kv" style={{ marginBottom: 12 }}>
              <dt>Distance</dt><dd>{jumps(HOME_SYSTEM, t.systemId)} jumps</dd>
              <dt>Duration</dt><dd>{mins} min</dd>
              <dt>Probe risk</dt><dd>{kind === "Investigate" ? "unknown" : "low"}</dd>
            </dl>
          )}
          <button className="btn primary" style={{ width: "100%" }} disabled={!t || g.probesFree < 1}
            onClick={() => { if (!t) return; g.launch({ kind, target: t.label, systemId: t.systemId, probe: `Probe KS-${g.probesTotal + 1}`, totalMin: mins }); setLaunched(`${kind} launched. Back in ${mins} min.`); }}>
            {g.probesFree < 1 ? "No probes docked" : "Launch"}
          </button>
          {launched && <p className="teal" style={{ fontSize: 13, margin: "10px 0 0" }}>{launched}</p>}
        </Panel>

        <Panel title="In flight" meta={`${active.length}`} className="span2">
          {active.length === 0 && <div className="empty">No probes in flight.</div>}
          <div className="rows">
            {active.map((m) => (
              <div className="row" key={m.id} style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <span>{m.kind} · <b style={{ fontWeight: 500 }}>{m.target}</b><div className="muted mono" style={{ fontSize: 11 }}>{m.probe}</div></span>
                  <Countdown endsAt={m.endsAt} now={g.now} />
                </div>
                <Progress {...m} now={g.now} tone="gold" />
              </div>
            ))}
          </div>
        </Panel>

        <section className="span2" style={{ gridColumn: "1 / -1" }}>
          <h2 style={{ fontSize: 14, margin: "8px 0 12px" }}>Mission reports</h2>
          <div className="grid g2">
            {REPORTS.map((r) => (
              <article key={r.id} className={r.first ? "disc-card" : "panel"}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className={r.first ? "h" : ""} style={{ fontWeight: 600 }}>{r.title}</span>
                  {r.first && <span className="chip gold">first</span>}
                </div>
                <div className="mono muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>{r.location} · {r.when}</div>
                <p className="lead" style={{ margin: "0 0 8px" }}>{r.body}</p>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span className="mono teal" style={{ fontSize: 12 }}>{r.reward}</span>
                  <button className="btn sm" onClick={() => { g.send("universe", `found something: ${r.title}`, { title: r.title, location: r.location }); g.setChannel("universe"); g.setView("comms"); }}>Share in #universe</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
