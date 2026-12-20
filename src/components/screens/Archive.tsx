"use client";

import { useGame } from "../state";
import { PageHead, Panel, when } from "../ui";

const TONE: Record<string, string> = { first: "var(--gold)", event: "var(--blue)", system: "var(--teal)" };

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
          <Panel title="Your journal" meta={`${s.journal.length}/${s.totalDiscoveries}`}>
            {s.journal.length === 0 && <div className="empty">Survey planets and investigate signals to fill your journal.</div>}
            {s.journal.map((j) => (
              <div key={j.discoveryId} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 600, color: j.fragment ? "var(--gold)" : undefined }}>{j.title}</div>
                <div className="mono muted" style={{ fontSize: 12 }}>{j.location} · {when(j.at, g.now)}</div>
              </div>
            ))}
          </Panel>
          <Panel title="The Relay" meta={`${s.fragmentsFound}/6 fragments`}>
            <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
              {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < s.fragmentsFound ? "var(--gold)" : "#ffffff12" }} />)}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>Some signals carry pieces of a larger message. Find enough of them and something may answer.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
