"use client";

import { useGame } from "../state";
import { PLAYER, REPORTS } from "@/game/mock";
import { PageHead, Panel } from "../ui";

const TIERS = [["Drifter", 0], ["Surveyor", 25], ["Cartographer", 75], ["Archivist", 150]] as const;

export function ProfileScreen() {
  const g = useGame();
  const next = TIERS.find(([, at]) => at > PLAYER.reputation);
  return (
    <>
      <PageHead path={`players/${PLAYER.alias}`} title={<span className="mono">{PLAYER.alias}</span>} sub={PLAYER.bio} />
      <div className="grid g3">
        <Panel title="Standing">
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span className="mono" style={{ fontSize: 40, lineHeight: 1 }}>{PLAYER.reputation}</span>
            <span className="muted">reputation · {PLAYER.title}</span>
          </div>
          {next && (
            <>
              <div className="bar gold" style={{ margin: "14px 0 6px" }}><i style={{ width: `${(PLAYER.reputation / next[1]) * 100}%` }} /></div>
              <div className="muted" style={{ fontSize: 12 }}>{next[1] - PLAYER.reputation} to {next[0]}</div>
            </>
          )}
          <dl className="kv" style={{ marginTop: 16 }}>
            <dt>Joined</dt><dd>{PLAYER.joined}</dd>
            <dt>Organization</dt><dd><button className="btn sm" onClick={() => g.setView("org")}>[{PLAYER.org.tag}] {PLAYER.org.name}</button></dd>
            <dt>Home</dt><dd>{PLAYER.planet.name}, {PLAYER.planet.system}</dd>
          </dl>
        </Panel>
        <Panel title="Discovery history" meta="2 discoveries · 1 first" className="span2">
          <div className="rows">
            {REPORTS.map((r) => (
              <div className="row" key={r.id}>
                <span className="grow">
                  <span style={{ color: r.first ? "var(--gold)" : undefined, fontWeight: 500 }}>{r.title}</span>
                  <div className="muted" style={{ fontSize: 12 }}>{r.location} · {r.when}</div>
                </span>
                {r.first ? <span className="chip gold">first · +10</span> : <span className="chip">+2</span>}
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
