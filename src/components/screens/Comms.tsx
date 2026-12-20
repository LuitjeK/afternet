"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useGame } from "../state";
import { CHANNELS, PLAYERS } from "@/game/mock";
import { IconSend } from "../icons";

const STATUS = { online: "var(--teal)", away: "var(--gold)", offline: "#3a4756" } as const;
const nickColor = (n: string) => ["#55c7b0", "#7796c8", "#d6a75c", "#b39ddb", "#8fc9e8", "#c9a0a0"][[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 6];

export function ChatPanel({ compact = false }: { compact?: boolean }) {
  const g = useGame();
  const lines = g.messages[g.channel] ?? [];
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines.length, g.channel]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    g.send(g.channel, t.slice(0, 500));
    setText("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 4, padding: compact ? "12px 12px 8px" : "0 0 10px", overflowX: "auto", borderBottom: "1px solid var(--line)" }}>
        {CHANNELS.map((c) => (
          <button key={c.id} className={`btn sm ${g.channel === c.id ? "primary" : ""}`} onClick={() => g.setChannel(c.id)} style={{ flex: "none" }}>
            {c.kind === "dm" ? `@${c.label}` : c.label}
            {c.unread && g.channel !== c.id ? <span className="badge">{c.unread}</span> : null}
          </button>
        ))}
      </div>
      <div className="term" style={{ flex: 1, overflowY: "auto", padding: compact ? "10px 12px" : "12px 2px", minHeight: compact ? 0 : 320 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ marginBottom: l.card ? 8 : 0 }}>
            <span className="t">{l.at}</span>
            {l.from ? (
              <>
                <span style={{ color: nickColor(l.from) }}>&lt;{l.from}&gt;</span> <span>{l.text}</span>
              </>
            ) : (
              <span className={l.text.startsWith("*") ? "ev" : "sys"}>{l.text}</span>
            )}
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
        <input className="field mono" value={text} onChange={(e) => setText(e.target.value)} placeholder={`message ${CHANNELS.find((c) => c.id === g.channel)?.label}`} aria-label="Message" maxLength={500} />
        <button className="btn primary" aria-label="Send"><IconSend /></button>
      </form>
    </div>
  );
}

export function CommsScreen() {
  return (
    <>
      <div className="grid comms-grid">
        <section className="panel" style={{ display: "flex", flexDirection: "column", height: "calc(100dvh - 190px)", minHeight: 420 }}>
          <ChatPanel />
        </section>
        <section className="panel comms-users">
          <div className="panel-h"><h2>Online</h2><span className="mono">{PLAYERS.filter((p) => p.status !== "offline").length}/{PLAYERS.length}</span></div>
          <div className="rows">
            {PLAYERS.map((p) => (
              <div className="row" key={p.alias} style={{ padding: "7px 0" }}>
                <span className="dot" style={{ color: STATUS[p.status] }} />
                <span className="grow mono" style={{ fontSize: 13, color: p.status === "offline" ? "var(--muted)" : undefined }}>{p.org ? <span className="muted">[{p.org}] </span> : null}{p.alias}</span>
                <span className="mono muted" style={{ fontSize: 11 }}>{p.rep}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
