"use client";

import { useGame } from "../state";
import { ORG, PLAYERS } from "@/game/mock";
import { PageHead, Panel } from "../ui";

export function OrgScreen() {
  const g = useGame();
  return (
    <>
      <PageHead path={`orgs/${ORG.tag.toLowerCase()}`} title={<>{ORG.name} <span className="mono muted" style={{ fontSize: "0.6em" }}>[{ORG.tag}]</span></>} sub={ORG.description}>
        <button className="btn" onClick={() => { g.setChannel("vrd"); g.setView("comms"); }}>Open #vrd</button>
      </PageHead>
      <div className="grid g3">
        <Panel title="Members" meta={`${ORG.members.length}`} className="span2">
          <div className="rows">
            {ORG.members.map((m) => {
              const p = PLAYERS.find((x) => x.alias === m)!;
              return (
                <div className="row" key={m}>
                  <span className="dot" style={{ color: p.status === "online" ? "var(--teal)" : "#3a4756" }} />
                  <span className="grow mono">{m}</span>
                  {m === ORG.founder && <span className="chip teal">founder</span>}
                  <span className="mono muted" style={{ fontSize: 12 }}>rep {p.rep}</span>
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="About">
          <dl className="kv">
            <dt>Founded</dt><dd>{ORG.founded}</dd>
            <dt>Founder</dt><dd>{ORG.founder}</dd>
            <dt>Shared journals</dt><dd>on</dd>
          </dl>
          <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>You can be in one organization at a time. Founding one costs 500 Metals.</p>
          <button className="btn sm" style={{ width: "100%" }}>Leave organization</button>
        </Panel>
      </div>
    </>
  );
}
