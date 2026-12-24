"use client";

// The great things of a season (Plan 7, 5.1 and 6.1): omens, what comes of them, and the Leviathan.

import { nameOfSystem } from "@/game/frontier/colonies";
import { baitBlocked, baitCost, headsFor, layBait, leviathanOf, nextTo, smellOf } from "@/game/frontier/leviathan";
import { sightAt } from "@/game/frontier/fog";
import { SECRETS, secretText, secretsOf } from "@/game/frontier/secrets";
import { coordOf } from "@/game/frontier/sector";
import { Countdown, Panel, Progress } from "../ui";
import { Price } from "./parts";
import { useFrontier } from "./state";

/** Omens and great events you know about. */
export function OmenCard() {
  const g = useFrontier(), s = g.save, list = secretsOf(s).filter((x) => x.stage > 0 && x.stage < 4);
  if (!list.length) return null;
  return (
    <Panel title={list.some((x) => x.stage === 3) ? "It is happening" : "An omen"} className="span2">
      <div className="threats">
        {list.map((x) => (
          <article key={x.id} style={{ ["--tone" as string]: x.stage === 3 ? "#ffcb85" : "#c9b8ff" }}>
            <header><b>{x.stage === 1 ? "Nobody knows what it means yet" : SECRETS[x.id].name}</b>{x.stage > 1 && <Countdown endsAt={x.stage === 3 ? x.until : x.at} now={g.now} />}</header>
            {x.stage === 3 && <Progress startedAt={x.at} endsAt={x.until} now={g.now} tone="gold" />}
            <p>{secretText(s, x)}</p>
            {x.stage === 3 && x.system && <button className="btn sm" onClick={() => { g.setSystem(x.system!); g.setView("sector"); }}>Show me where</button>}
          </article>
        ))}
      </div>
    </Panel>
  );
}

const STRONG = (n: number) => (n >= 60 ? "strong" : n >= 25 ? "clear" : n >= 8 ? "faint" : "nothing");
export function LeviathanCard() {
  const g = useFrontier(), s = g.save, l = leviathanOf(s);
  if (!l || s.ending) return null;
  const name = (n: number) => (sightAt(s, coordOf(n, 1)) === "dark" ? "Somewhere in the fog" : nameOfSystem(s, n)), to = headsFor(s), cost = baitCost(s, g.now);
  return (
    <Panel title="The Leviathan" meta={<Countdown endsAt={l.here ? l.leavesAt : l.arrivesAt} now={g.now} />} className="span2 leviathan-card">
      <Beast />
      <p style={{ margin: "10px 0", fontSize: 14 }}>{l.here ? `It lies over ${name(l.system)}. Nobody can land there, and colonies there are silent until it leaves.` : `It is on its way to ${name(l.system)}.`} {l.here ? "" : "Where it stops it eats 60% of the drones and 40% of the guns. A colony there makes nothing while it stays. Nothing is lost for good."}</p>
      <h3 className="sub-h">Where it goes after that</h3>
      <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>It follows the strongest smell of wrecks. Every fight leaves some. You can tow old hulls to a place next to it, and lead it to a Remnant fortress. Strike as soon as it has left.</p>
      <div className="rows">
        {nextTo(l.system).map((n) => {
          const why = baitBlocked(s, n, g.now);
          return (
            <div key={n} className="row" style={{ flexWrap: "wrap" }}>
              <span className="grow"><b>{name(n)}</b>{to === n && <span className="gold"> · it leans this way</span>}<br /><span className="muted" style={{ fontSize: 12 }}>Smell of wrecks: {STRONG(smellOf(s, n))}</span></span>
              <Price cost={cost} />
              <button className="btn sm" disabled={!!why || !g.canAfford(cost)} onClick={() => g.run((x, t) => layBait(x, n, t), "The hulls are on their way. It lifted its head.")}>Lay wrecks</button>
            </div>
          );
        })}
      </div>
      {(s.world?.baitAt ?? 0) > g.now && <p className="gold" style={{ fontSize: 12, margin: "8px 0 0" }}>{baitBlocked(s, nextTo(l.system)[0], g.now)}</p>}
    </Panel>
  );
}

/** Drawn in code: a long body with ribs of light and one small eye. About 120 by 50 around 0,0, facing right. */
export function BeastShape() {
  const spine = Array.from({ length: 13 }, (_, i) => ({ x: 44 - i * 9.4, y: Math.sin(i * 0.62) * 7, r: Math.max(1.4, 13 * Math.sin(Math.PI * Math.min(1, (i + 2.2) / 15.2)) ) }));
  const edge = (k: 1 | -1) => spine.map((p) => `${p.x.toFixed(1)},${(p.y + k * p.r).toFixed(1)}`);
  return (
    <g className="beast">
      <path d={`M${edge(-1).join(" L")} L${edge(1).reverse().join(" L")} Z`} fill="#10243a" stroke="#6fe0d2" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M44,-6 Q62,-5 60,2 Q56,9 44,7 Z" fill="#10243a" stroke="#6fe0d2" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M59,3 Q52,3.5 46,6" fill="none" stroke="#6fe0d2" strokeWidth=".9" opacity=".8" />
      <path d="M20,9 Q14,26 0,29 Q4,18 6,10 Z M18,-10 Q10,-26 -4,-28 Q2,-17 4,-10 Z" fill="#17395a" stroke="#6fe0d2" strokeWidth="1" opacity=".9" />
      <path d={`M${spine[12].x},${spine[12].y} q-14,-14 -24,-13 q8,8 8,13 q0,6 -7,14 q12,-1 23,-14 Z`} fill="#17395a" stroke="#6fe0d2" strokeWidth="1" />
      {spine.slice(1, 12).map((p, i) => <g key={i}><path d={`M${p.x},${p.y - p.r * 0.7} q4,${p.r * 0.7} 0,${p.r * 1.4}`} fill="none" stroke="#8ff5e4" strokeWidth=".8" opacity=".45" /><circle cx={p.x} cy={p.y} r="1.5" fill="#c9fff4" className="twinkle" style={{ animationDelay: `${i * 0.23}s` }} /></g>)}
      <circle cx="51" cy="-1" r="2.1" fill="#ffd9a0" /><circle cx="51" cy="-1" r="4.6" fill="#ffd9a0" opacity=".25" />
    </g>
  );
}
function Beast() {
  return <svg viewBox="-100 -40 200 80" className="beast-art" aria-hidden><rect x="-100" y="-40" width="200" height="80" fill="#060a14" />{Array.from({ length: 26 }, (_, i) => <circle key={i} cx={-96 + (i * 73) % 192} cy={-36 + (i * 47) % 72} r={0.5 + (i % 3) * 0.3} fill="#fff" opacity={0.25 + (i % 4) * 0.15} />)}<g transform="translate(6 0) scale(1.15)"><BeastShape /></g></svg>;
}
