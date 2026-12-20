"use client";

import { useState } from "react";
import { useGame } from "../state";
import { PageHead, Panel, when } from "../ui";

const TIERS = [["Drifter", 0], ["Surveyor", 25], ["Cartographer", 75], ["Archivist", 150]] as const;

export function ProfileScreen() {
  const g = useGame();
  const me = g.snap.me;
  const next = TIERS.find(([, at]) => at > me.reputation);
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(me.bio);
  const firsts = g.snap.journal.filter((j) => j.isFirst).length;

  return (
    <>
      <PageHead path={`players/${me.alias}`} title={<span className="mono">{me.alias}</span>} sub={me.bio || "No bio yet."}>
        <button className="btn sm" onClick={() => setEditing((e) => !e)}>{editing ? "Cancel" : "Edit bio"}</button>
      </PageHead>
      {editing && (
        <form className="panel" style={{ marginBottom: 16 }} onSubmit={async (e) => { e.preventDefault(); if (await g.run(() => g.actions.updateProfile({ bio }), "Profile saved.")) setEditing(false); }}>
          <textarea className="field" rows={3} maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} aria-label="Bio" />
          <button className="btn primary" style={{ marginTop: 8 }} disabled={g.pending}>Save</button>
        </form>
      )}
      <div className="grid g3">
        <Panel title="Standing">
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span className="mono" style={{ fontSize: 40, lineHeight: 1 }}>{me.reputation}</span>
            <span className="muted">reputation · {me.title}</span>
          </div>
          {next && (
            <>
              <div className="bar gold" style={{ margin: "14px 0 6px" }}><i style={{ width: `${(me.reputation / next[1]) * 100}%` }} /></div>
              <div className="muted" style={{ fontSize: 12 }}>{next[1] - me.reputation} to {next[0]}</div>
            </>
          )}
          <dl className="kv" style={{ marginTop: 16 }}>
            <dt>Joined</dt><dd>{me.joined}</dd>
            <dt>Organization</dt><dd>{me.org ? `[${me.org.tag}] ${me.org.name}` : "none"}</dd>
            <dt>Home</dt><dd>{g.snap.planet.name}</dd>
          </dl>
          <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>Reputation: 10 per first discovery, 2 per discovery, 5 per Relay fragment, 1 per first scan of a system.</p>
        </Panel>
        <Panel title="Discovery history" meta={`${g.snap.journal.length} discoveries · ${firsts} first`} className="span2">
          {g.snap.journal.length === 0 && <div className="empty">No discoveries yet.</div>}
          <div className="rows">
            {g.snap.journal.map((j) => (
              <div className="row" key={j.discoveryId}>
                <span className="grow">
                  <span style={{ color: j.isFirst ? "var(--gold)" : undefined, fontWeight: 500 }}>{j.title}</span>
                  <div className="muted" style={{ fontSize: 12 }}>{j.location} · {when(j.at, g.now)}</div>
                </span>
                {j.isFirst ? <span className="chip gold">first · +10</span> : <span className="chip">+2</span>}
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
