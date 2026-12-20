"use client";

import { useGame } from "../state";
import { Countdown, Panel, PageHead, Progress, PlanetGlyph, fmt } from "../ui";
import { BUILDINGS, TECHS } from "@/game/config";
import { ARCHIVE, PLAYER, REPORTS, SIGNALS, SYSTEMS } from "@/game/mock";

export function CommandScreen() {
  const g = useGame();
  const b = g.build && BUILDINGS.find((x) => x.id === g.build!.building);
  const r = g.researchJob && TECHS.find((x) => x.id === g.researchJob!.tech);
  const active = g.missions.filter((m) => m.endsAt > g.now);
  const latest = REPORTS[0];

  return (
    <>
      <PageHead
        path="command"
        title={<>Welcome back, <span className="teal">{PLAYER.alias}</span></>}
        sub="You were away for 9 hours. Kestrel kept working: +2,940 Metals, +1,510 Minerals, +180 Data. One probe returned, one new signal appeared."
      />

      <div className="grid g3">
        <Panel title="While you were away" meta="6 events" className="span2">
          <div className="rows">
            {ARCHIVE.slice(0, 5).map((a, i) => (
              <div className="row" key={i}>
                <span className="mono muted" style={{ fontSize: 12, width: 64, flex: "none" }}>{a.when.replace("Yesterday ", "yday ")}</span>
                <span className="grow" style={{ color: a.kind === "event" ? "var(--gold)" : a.kind === "system" ? "var(--muted)" : undefined, fontStyle: a.kind === "system" ? "italic" : undefined }}>{a.text}</span>
              </div>
            ))}
          </div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => g.setView("archive")}>Open the Archive</button>
        </Panel>

        <Panel title="Kestrel" meta="Halcyon · 3">
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <PlanetGlyph size={92} />
            <dl className="kv" style={{ flex: 1 }}>
              <dt>Metals</dt><dd>+{fmt(g.rates.metals)}/h</dd>
              <dt>Minerals</dt><dd>+{fmt(g.rates.minerals)}/h</dd>
              <dt>Data</dt><dd>+{fmt(g.rates.data)}/h</dd>
              <dt>Storage</dt><dd>{fmt(g.cap)}</dd>
            </dl>
          </div>
          <button className="btn sm" style={{ marginTop: 12, width: "100%" }} onClick={() => g.setView("planet")}>Manage planet</button>
        </Panel>

        <Panel title="Construction" meta="1 slot">
          {g.build && b ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span>{b.name} <span className="muted">→ {g.build.targetLevel}</span></span>
                <Countdown endsAt={g.build.endsAt} now={g.now} />
              </div>
              <Progress {...g.build} now={g.now} />
            </>
          ) : (
            <div className="empty">Idle. <button className="btn sm" onClick={() => g.setView("planet")}>Queue a building</button></div>
          )}
        </Panel>

        <Panel title="Research" meta="1 slot">
          {g.researchJob && r ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span>{r.name} <span className="muted">→ {g.researchJob.targetLevel}</span></span>
                <Countdown endsAt={g.researchJob.endsAt} now={g.now} />
              </div>
              <Progress {...g.researchJob} now={g.now} tone="blue" />
            </>
          ) : (
            <div className="empty">No active project. <button className="btn sm" onClick={() => g.setView("research")}>Start research</button></div>
          )}
        </Panel>

        <Panel title="Probes in flight" meta={`${g.probesFree}/${g.probesTotal} docked`}>
          {active.length === 0 && <div className="empty">All probes docked.</div>}
          {active.map((m) => (
            <div key={m.id} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                <span>{m.kind} <span className="muted">· {m.target}</span></span>
                <Countdown endsAt={m.endsAt} now={g.now} />
              </div>
              <Progress {...m} now={g.now} tone="gold" />
            </div>
          ))}
          <button className="btn sm" onClick={() => g.setView("explore")}>Launch a probe</button>
        </Panel>

        <Panel title="Latest discovery" meta="first discoverer" className="span2">
          <div className="disc-card">
            <div className="h">{latest.title}</div>
            <div className="mono muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>{latest.location} · {latest.when}</div>
            <p className="lead" style={{ margin: 0 }}>{latest.body}</p>
            <div className="mono teal" style={{ fontSize: 12, marginTop: 8 }}>{latest.reward} · +10 reputation</div>
          </div>
        </Panel>

        <Panel title="Unresolved signals" meta={`${SIGNALS.length} known`}>
          <div className="rows">
            {SIGNALS.map((s) => (
              <button key={s.id} className="row" style={{ background: "none", border: 0, borderTop: "1px solid var(--line)", textAlign: "left", width: "100%", color: "inherit" }}
                onClick={() => { g.setFocusSystem(s.systemId); g.setView("galaxy"); }}>
                <span className="dot gold" />
                <span className="grow">{s.label}<div className="muted" style={{ fontSize: 12 }}>{SYSTEMS.find((x) => x.id === s.systemId)?.name} · strength {s.strength}</div></span>
                {s.fading && <span className="chip gold">fading</span>}
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
