"use client";

import { useGame } from "../state";
import { PageHead, Panel, when } from "../ui";

const TONE: Record<string, string> = { first: "var(--gold)", event: "var(--blue)", org: "var(--teal)", join: "var(--teal)", system: "var(--muted)" };

export function ArchiveScreen() {
  const g = useGame();
  const s = g.snap;
  return (
    <>
      <PageHead path="archive" title="The Archive" sub="The shared memory of this universe. First discoveries are written here, along with everything that changed." />
      <div className="grid g3">
        <Panel title="Universe log" meta={`day ${s.universeDay}`} className="span2">
          {s.archive.length === 0 && <div className="empty">The Archive is empty.</div>}
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {s.archive.map((a) => (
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
          <Panel title="Your journal" meta={`${s.journal.length} discoveries`}>
            {s.journal.length === 0 && <div className="empty">Survey planets and investigate signals to fill your journal.</div>}
            {s.journal.map((j) => (
              <div key={j.discoveryId} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 600, color: j.isFirst ? "var(--gold)" : undefined }}>{j.title}</div>
                <div className="mono muted" style={{ fontSize: 12 }}>{j.location} · {when(j.at, g.now)}{j.isFirst ? " · first" : ""}</div>
              </div>
            ))}
          </Panel>
          <Panel title="The Relay" meta={`${s.fragmentsFound}/6 fragments`}>
            <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
              {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < s.fragmentsFound ? "var(--gold)" : "#ffffff12" }} />)}
            </div>
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>Some signals carry pieces of a larger message. Everyone&apos;s finds count together.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
