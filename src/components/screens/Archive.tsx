"use client";

import { useGame } from "../state";
import { PageHead, Panel, when } from "../ui";

const TONE: Record<string, string> = { first: "var(--gold)", event: "var(--blue)", system: "var(--teal)", trace: "#b48ad6", objective: "var(--ink)" };

export function ArchiveScreen() {
  const g = useGame();
  const s = g.v;
  return (
    <>
      <PageHead path="archive" title="The Archive" sub="The memory of this universe: what you found, and everything that changed while you watched or slept." />
      <div className="grid g3">
        <Panel title="Universe log" meta={`day ${s.universeDay}`} className="span2">
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {s.log.map((a) => (
              <li key={a.id} style={{ display: "grid", gridTemplateColumns: "14px minmax(0,1fr)", gap: 12, paddingBottom: 16 }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", marginTop: 7, background: TONE[a.kind] ?? "var(--muted)" }} />
                <div>
                  <div className="mono muted" style={{ fontSize: 12 }}>{when(a.at, g.now)}{a.at > s.lastVisit ? <span className="teal"> · new</span> : null}</div>
                  <div>{a.text}</div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="grid" style={{ alignContent: "start" }}>
          <Panel title="Traces of others" meta={`${s.traces.length}/${s.tracesTotal}`}>
            {s.traces.length === 0 && <div className="empty">Others came this way before you. Scan systems to find what they left behind.</div>}
            {s.traces.map((t) => (
              <figure key={t.id} style={{ margin: "0 0 14px" }}>
                <blockquote style={{ margin: 0, fontStyle: "italic", color: "#c4ccd6" }}>“{t.text}”</blockquote>
                <figcaption className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>{t.author} · {t.ago} · {s.map.systems.find((x) => x.id === t.systemId)?.name}</figcaption>
              </figure>
            ))}
          </Panel>
          <Panel title="Codex" meta={`${s.journal.length}/${s.totalDiscoveries}`}>
            <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>Every discovery you made, and the empty pages still waiting.</p>
            <button className="btn sm" onClick={() => g.setView("codex")}>Open the Codex</button>
          </Panel>
          <Panel title="The Relay" meta={`${s.fragmentsFound}/6 fragments`}>
            <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
              {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < s.fragmentsFound ? "var(--gold)" : "#ffffff12" }} />)}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>Some signals carry pieces of a larger message. Find five of them and something may answer.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
