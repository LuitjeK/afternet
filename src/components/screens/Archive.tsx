"use client";

import { ARCHIVE, REPORTS } from "@/game/mock";
import { PageHead, Panel } from "../ui";

const TONE = { first: "var(--gold)", event: "var(--blue)", org: "var(--teal)", system: "var(--muted)" } as const;

export function ArchiveScreen() {
  return (
    <>
      <PageHead path="archive" title="The Archive" sub="The shared memory of this universe. First discoveries are written here, along with everything that changed." />
      <div className="grid g3">
        <Panel title="Universe log" meta="day 6" className="span2">
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {ARCHIVE.map((a, i) => (
              <li key={i} style={{ display: "grid", gridTemplateColumns: "14px minmax(0,1fr)", gap: 12, paddingBottom: 16, position: "relative" }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", marginTop: 7, background: TONE[a.kind], boxShadow: `0 0 0 4px ${a.kind === "first" ? "#d6a75c22" : "transparent"}` }} />
                <div>
                  <div className="mono muted" style={{ fontSize: 12 }}>{a.when}</div>
                  <div style={{ fontStyle: a.kind === "system" ? "italic" : undefined, color: a.kind === "system" ? "var(--muted)" : undefined }}>{a.text}</div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Your journal" meta={`${REPORTS.length} entries`}>
          {REPORTS.map((r) => (
            <div key={r.id} style={{ marginBottom: 14 }}>
              <div style={{ fontWeight: 600, color: r.first ? "var(--gold)" : undefined }}>{r.title}</div>
              <div className="mono muted" style={{ fontSize: 12 }}>{r.location} · {r.when}</div>
            </div>
          ))}
          <p className="muted" style={{ fontSize: 12 }}>Members of Verdant Relay can read this journal.</p>
        </Panel>
      </div>
    </>
  );
}
