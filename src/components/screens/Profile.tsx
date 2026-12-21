"use client";

import { useState } from "react";
import { useGame } from "../state";
import * as L from "@/game/local";
import { badCodeMessage, exportCode, importCode, readClipboard, wipe } from "@/game/storage";
import { PageHead, Panel, when } from "../ui";
import { GrowthChart } from "../growth";
import { switchRun } from "../frontier/FShell";

const TIERS = [["Drifter", 0], ["Surveyor", 0.25], ["Cartographer", 0.5], ["Archivist", 0.8]] as const;

export function ProfileScreen() {
  const g = useGame();
  const me = g.v.me;
  const share = g.v.codexShare;
  const next = TIERS.find(([, at]) => at > share);
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState(me.bio);
  const [code, setCode] = useState("");
  const [incoming, setIncoming] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const copy = async () => {
    // iOS only allows clipboard writes that start synchronously in the tap, so hand it a promise.
    const pending = exportCode(g.save, g.now);
    let copied = false;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": pending.then((c) => new Blob([c], { type: "text/plain" })) })]);
        copied = true;
      } else {
        await navigator.clipboard.writeText(await pending);
        copied = true;
      }
    } catch { /* fall back to manual copy below */ }
    setCode(await pending);
    g.setToast({ text: copied ? "Save code copied. Paste it on the other device." : "Select the code below and copy it.", tone: "ok" });
  };
  const load = async (text: string) => {
    const t = await importCode(text);
    if (!t) { g.setToast({ text: badCodeMessage(text), tone: "error" }); return; }
    g.replaceSave(t); setIncoming(""); g.setToast({ text: `Loaded ${t.save.alias}'s universe.`, tone: "ok" });
  };

  return (
    <>
      <PageHead path={`explorers/${me.alias}`} title={<span className="mono">{me.alias}</span>} sub={me.bio || "No log entry yet."}>
        <button className="btn sm" onClick={() => setEditing((e) => !e)}>{editing ? "Cancel" : "Edit"}</button>
      </PageHead>
      {editing && (
        <form className="panel" style={{ marginBottom: 16 }} onSubmit={(e) => { e.preventDefault(); if (g.run((s, t) => L.setBio(s, bio, t), "Saved.")) setEditing(false); }}>
          <textarea className="field" rows={3} maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} aria-label="Captain's log" />
          <button className="btn primary" style={{ marginTop: 8 }}>Save</button>
        </form>
      )}
      <div className="grid g3">
        <Panel title="Standing">
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span className="mono" style={{ fontSize: 40, lineHeight: 1 }}>{Math.round(share * 100)}%</span>
            <span className="muted">of the Codex · {me.title}</span>
          </div>
          {next && (
            <>
              <div className="bar gold" style={{ margin: "14px 0 6px" }}><i style={{ width: `${(share / next[1]) * 100}%` }} /></div>
              <div className="muted" style={{ fontSize: 12 }}>{next[0]} at {Math.round(next[1] * 100)}%</div>
            </>
          )}
          <dl className="kv" style={{ marginTop: 16 }}>
            <dt>Started</dt><dd>{when(me.joined, g.now)}</dd>
            {me.origin && <><dt>Origin</dt><dd>{me.origin.name}</dd></>}
            <dt>Home</dt><dd>{g.v.planet.name}</dd>
            <dt>Discoveries</dt><dd>{g.v.journal.length}/{g.v.totalDiscoveries}</dd>
            <dt>Objectives</dt><dd>{g.v.objectivesDone}/{g.v.objectivesTotal}</dd>
          </dl>
          <button className="btn sm" style={{ marginTop: 12 }} onClick={() => g.setView("codex")}>Open the Codex</button>
        </Panel>

        <Panel title="Growth" meta={g.v.rank.name} className="span2">
          <GrowthChart />
        </Panel>

        <Panel title="Badges" meta={`${g.v.badges.length}/${g.v.contracts.length || 0}`}>
          {g.v.badges.length === 0 && <div className="empty">Finish side contracts on Command to earn badges.</div>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {g.v.badges.map((b) => <span key={b.badge} className="chip gold" title={b.text}>{b.badge}</span>)}
          </div>
        </Panel>

        <Panel title="Discovery history" meta={`${g.v.journal.length} discoveries`} className="span2">
          {g.v.journal.length === 0 && <div className="empty">No discoveries yet.</div>}
          <div className="rows">
            {g.v.journal.map((j) => (
              <div className="row" key={j.discoveryId}>
                <span className="grow">
                  <span style={{ color: j.fragment ? "var(--gold)" : undefined, fontWeight: 500 }}>{j.title}</span>
                  <div className="muted" style={{ fontSize: 12 }}>{j.location} · {when(j.at, g.now)}</div>
                </span>
                {j.fragment && <span className="chip gold">fragment</span>}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Save game" className="span2">
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Your game saves automatically in this browser. To continue on another device, copy the save code here and load it there.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button className="btn" onClick={copy}>Copy save code</button>
          </div>
          {code && <textarea className="field mono" rows={3} value={code} onChange={() => {}} inputMode="none" style={{ fontSize: 11, marginTop: 10 }} onFocus={(e) => { const el = e.currentTarget; setTimeout(() => el.setSelectionRange(0, el.value.length), 0); }} aria-label="Save code" />}
          <form style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); load(incoming); }}>
            <label className="muted" style={{ fontSize: 12 }} htmlFor="incoming">Load a save code (replaces this game)</label>
            <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
              <textarea id="incoming" className="field mono" rows={2} value={incoming} onChange={(e) => setIncoming(e.target.value)} style={{ fontSize: 12 }} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              <button className="btn" disabled={!incoming.trim()}>Load</button>
            </div>
            <button type="button" className="btn" style={{ marginTop: 8 }} onClick={async () => { const c = await readClipboard(); if (c) load(c); else g.setToast({ text: "Couldn't read the clipboard. Long-press the box and choose Paste.", tone: "error" }); }}>Paste from clipboard and load</button>
          </form>
        </Panel>

        <Panel title="Frontier">
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>A second run with its own save: scan Remnant worlds, send fleets, land, and defend your base against raids. This universe is kept and keeps running.</p>
          <button className="btn primary" onClick={() => switchRun("frontier")}>Play Frontier</button>
        </Panel>

        <Panel title="Start over">
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Deletes this universe from this browser. Copy your save code first if you might want it back.</p>
          {!confirmReset ? (
            <button className="btn" onClick={() => setConfirmReset(true)}>Start a new universe</button>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn gold" onClick={() => { wipe(); location.hash = ""; location.reload(); }}>Yes, delete this universe</button>
              <button className="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
