"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useGame } from "../state";
import { IconSend } from "../icons";

const nickColor = (n: string) => ["#55c7b0", "#7796c8", "#d6a75c", "#b39ddb", "#8fc9e8", "#c9a0a0"][[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 6];
const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({ compact = false }: { compact?: boolean }) {
  const g = useGame();
  const channel = g.snap.channels.find((c) => c.id === g.channel) ?? g.snap.channels[0];
  const lines = channel ? g.snap.messages[channel.id] ?? [] : [];
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines.length, channel?.id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !channel) return;
    setText("");
    if (!(await g.run(() => g.actions.sendMessage(channel.id, t.slice(0, 500))))) setText(t);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 4, padding: compact ? "12px 12px 8px" : "0 0 10px", overflowX: "auto", borderBottom: "1px solid var(--line)" }}>
        {g.snap.channels.map((c) => (
          <button key={c.id} className={`btn sm ${channel?.id === c.id ? "primary" : ""}`} onClick={() => g.setChannel(c.id)} style={{ flex: "none" }}>
            {c.kind === "dm" ? `@${c.label}` : c.label}
            {c.unread > 0 && channel?.id !== c.id ? <span className="badge">{c.unread}</span> : null}
          </button>
        ))}
      </div>
      <div className="term" style={{ flex: 1, overflowY: "auto", padding: compact ? "10px 12px" : "12px 2px", minHeight: compact ? 0 : 320 }}>
        {lines.length === 0 && <div className="sys">* No messages yet. Say hello.</div>}
        {lines.map((l) => (
          <div key={l.id} style={{ marginBottom: l.card ? 8 : 0 }}>
            <span className="t">{hm(l.at)}</span>
            {l.from ? (<><span style={{ color: nickColor(l.from) }}>&lt;{l.from}&gt;</span> <span>{l.text}</span></>) : <span className="ev">* {l.text}</span>}
            {l.card && (
              <div className="disc-card" style={{ margin: "6px 0 0", fontFamily: "var(--font-plex)" }}>
                <div className="h" style={{ fontSize: 14 }}>{l.card.title}</div>
                <div className="muted" style={{ fontSize: 12 }}>{l.card.location} · shared discovery</div>
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={submit} style={{ display: "flex", gap: 6, padding: compact ? 12 : "10px 0 0", borderTop: "1px solid var(--line)" }}>
        <input className="field mono" value={text} onChange={(e) => setText(e.target.value)} placeholder={channel ? `message ${channel.kind === "dm" ? "@" : ""}${channel.label}` : ""} aria-label="Message" maxLength={500} />
        <button className="btn primary" aria-label="Send" disabled={!text.trim()}><IconSend /></button>
      </form>
    </div>
  );
}

export function CommsScreen() {
  const g = useGame();
  const online = new Set(g.online);
  const players = [...g.snap.players].sort((a, b) => Number(online.has(b.alias)) - Number(online.has(a.alias)) || b.reputation - a.reputation);
  return (
    <div className="grid comms-grid">
      <section className="panel" style={{ display: "flex", flexDirection: "column", height: "calc(100dvh - 190px)", minHeight: 420 }}>
        <ChatPanel />
      </section>
      <section className="panel comms-users">
        <div className="panel-h"><h2>Explorers</h2><span className="mono">{online.size} online</span></div>
        <div className="rows">
          {players.map((p) => (
            <div className="row" key={p.id} style={{ padding: "7px 0" }}>
              <span className="dot" style={{ color: online.has(p.alias) ? "var(--teal)" : "#3a4756" }} />
              <span className="grow mono" style={{ fontSize: 13, color: online.has(p.alias) ? undefined : "var(--muted)" }}>{p.org ? <span className="muted">[{p.org}] </span> : null}{p.alias}</span>
              {p.alias !== g.snap.me.alias && (
                <button className="btn sm" style={{ minHeight: 26, padding: "0 8px" }} title={`Message ${p.alias}`} onClick={async () => {
                  if (await g.run(() => g.actions.openDm(p.alias))) {
                    const c = g.snap.channels.find((x) => x.kind === "dm" && x.label === p.alias);
                    if (c) g.setChannel(c.id);
                  }
                }}>dm</button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
