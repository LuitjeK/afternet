"use client";

import { useState } from "react";
import { useGame } from "../state";
import { PageHead, Panel } from "../ui";

export function OrgScreen() {
  const g = useGame();
  const s = g.snap;
  const mine = s.me.org ? s.orgs.find((o) => o.id === s.me.org!.id) : null;
  const [form, setForm] = useState({ name: "", tag: "", description: "" });

  if (mine) {
    const channel = s.channels.find((c) => c.kind === "org");
    return (
      <>
        <PageHead path={`orgs/${mine.tag.toLowerCase()}`} title={<>{mine.name} <span className="mono muted" style={{ fontSize: "0.6em" }}>[{mine.tag}]</span></>} sub={mine.description || "No description."}>
          {channel && <button className="btn" onClick={() => { g.setChannel(channel.id); g.setView("comms"); }}>Open {channel.label}</button>}
        </PageHead>
        <div className="grid g3">
          <Panel title="Members" meta={`${mine.members.length}`} className="span2">
            <div className="rows">
              {mine.members.map((m) => {
                const p = s.players.find((x) => x.alias === m);
                return (
                  <div className="row" key={m}>
                    <span className="dot" style={{ color: g.online.includes(m) ? "var(--teal)" : "#3a4756" }} />
                    <span className="grow mono">{m}</span>
                    {m === mine.founder && <span className="chip teal">founder</span>}
                    <span className="mono muted" style={{ fontSize: 12 }}>rep {p?.reputation ?? 0}</span>
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel title="About">
            <dl className="kv">
              <dt>Founded</dt><dd>{new Date(mine.createdAt).toISOString().slice(0, 10)}</dd>
              <dt>Founder</dt><dd>{mine.founder}</dd>
            </dl>
            <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>You can be in one organization at a time.</p>
            <button className="btn sm" style={{ width: "100%" }} disabled={g.pending} onClick={() => g.run(() => g.actions.leaveOrg(), "You left the organization.")}>Leave organization</button>
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead path="orgs" title="Organizations" sub="Explorers band together to share charts and talk in their own channel. You can be in one at a time." />
      <div className="grid g3">
        <Panel title="Existing organizations" meta={`${s.orgs.length}`} className="span2">
          {s.orgs.length === 0 && <div className="empty">None yet. Found the first one.</div>}
          <div className="rows">
            {s.orgs.map((o) => (
              <div className="row" key={o.id}>
                <span className="grow">
                  <b style={{ fontWeight: 600 }}>{o.name}</b> <span className="mono muted">[{o.tag}]</span>
                  <div className="muted" style={{ fontSize: 12 }}>{o.members.length} member{o.members.length === 1 ? "" : "s"} · founded by {o.founder}</div>
                  {o.description && <div style={{ fontSize: 13, marginTop: 2 }}>{o.description}</div>}
                </span>
                <button className="btn sm" disabled={g.pending} onClick={() => g.run(() => g.actions.joinOrg(o.id), `Welcome to ${o.name}.`)}>Join</button>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Found an organization" meta="500 Metals">
          <form onSubmit={async (e) => { e.preventDefault(); await g.run(() => g.actions.createOrg(form), `${form.name} founded.`); }}>
            <label className="muted" style={{ fontSize: 12 }} htmlFor="org-name">Name</label>
            <input id="org-name" className="field" value={form.name} maxLength={32} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ marginBottom: 8 }} />
            <label className="muted" style={{ fontSize: 12 }} htmlFor="org-tag">Tag (3–4 characters)</label>
            <input id="org-tag" className="field mono" value={form.tag} maxLength={4} onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })} style={{ marginBottom: 8 }} />
            <label className="muted" style={{ fontSize: 12 }} htmlFor="org-desc">Description</label>
            <textarea id="org-desc" className="field" rows={3} maxLength={280} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={g.pending || !form.name || form.tag.length < 3 || !g.canAfford({ metals: 500 })}>Found organization</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
