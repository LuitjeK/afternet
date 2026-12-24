"use client";

// The race against three other commanders (Plan 7, 4.3): who is ahead, and what you can do with each of them.

import { useState } from "react";
import * as R from "@/game/frontier/rivals";
import { Countdown, Panel, fmt } from "../ui";
import { Face } from "./faces";
import { Price } from "./parts";
import { useFrontier } from "./state";
import { PEOPLE_COLOR } from "./ships";

const mood = (n: number) => (n >= 40 ? "warm" : n >= 10 ? "polite" : n > -10 ? "neutral" : n > -30 ? "wary" : n > -60 ? "hostile" : "out for blood");

export function Standings() {
  const s = useFrontier().save, list = R.standings(s), top = Math.max(...list.map((x) => x.score), 1);
  if (list.length < 2) return null;
  return (
    <ol className="standings">
      {list.map((x) => (
        <li key={x.id} className={x.id === "you" ? "you" : x.out ? "out" : ""} style={{ ["--tone" as string]: x.id === "you" ? PEOPLE_COLOR[s.race] : R.rivalDef(x.id).color }}>
          <b>{x.id === "you" ? `${x.name} (you)` : x.name.replace("Commander ", "")}</b><span className="muted">{x.out ? "out of the race" : `${x.worlds} world${x.worlds === 1 ? "" : "s"} · ${x.id === "you" ? "" : "about "}${fmt(x.ships)} ships`}</span><i style={{ width: `${(x.score / top) * 100}%` }} />
        </li>
      ))}
    </ol>
  );
}

function RivalCard({ id }: { id: R.RivalId }) {
  const g = useFrontier(), s = { ...g.save, stock: g.stock }, r = R.rivalsOf(s)[id]!, d = R.rivalDef(id), others = R.alive(s).filter((x) => x !== id);
  const [foe, setFoe] = useState<R.RivalId | "">("");
  if (r.out) return <article style={{ ["--tone" as string]: d.color }} className="rival"><div className="who"><Face name={d.name} size={72} state="held" /><div><b>{d.name}</b><div className="muted">Out of the race.</div></div></div></article>;
  const deal = R.dealOf(s, id, g.now), noDeal = R.dealBlocked(s, id, g.now), pact = R.pactCost(s, id, g.now), noPact = R.pactBlocked(s, id, g.now), on = R.hasPact(s, id, g.now), cost = R.inciteCost(s, g.now), pick = foe && others.includes(foe) ? foe : "";
  return (
    <article className="rival" style={{ ["--tone" as string]: d.color }}>
      <div className="who"><Face name={d.name} size={104} /><div><b>{d.name}</b><div style={{ color: d.color, fontSize: 13 }}>{d.title}</div><div className="muted" style={{ fontSize: 12 }}>Towards you: {mood(r.trust)} ({Math.round(r.trust)})</div></div></div>
      <p className="muted">{d.who}</p>
      <p>{d.style}</p>
      <p><b>Worlds.</b> {R.whereIs(s, id).join(", ")}.</p>
      {r.last && <p><b>Last heard.</b> {r.last}</p>}
      {r.plotting && <p className="danger-text">Ships are moving your way.</p>}
      <div className="deal"><div className="deal-h"><b>Trade</b><span className="muted">{deal.text}. {deal.note}</span></div>
        <div className="deal-b"><Price cost={deal.cost} /><button className="btn sm" disabled={!!noDeal || !g.canAfford(deal.cost)} onClick={() => g.run((x, t) => R.trade(x, id, t), "Deal.")}>{noDeal ?? "Buy"}</button></div></div>
      <div className="deal"><div className="deal-h"><b>{on ? "You have a pact" : `Pact, ${R.PACT_H / 24} days`}</b><span className="muted">{on ? <>They leave you alone for <Countdown endsAt={r.pact!} now={g.now} />, if they keep their word.</> : <>Neither attacks the other. {d.word}.</>}</span></div>
        <div className="deal-b">{on ? <button className="btn sm danger" onClick={() => g.run((x, t) => R.endPact(x, id, t), "The pact is over.")}>End it (−25 trust)</button> : <><Price cost={pact} /><button className="btn sm" disabled={!!noPact || !g.canAfford(pact)} onClick={() => g.run((x, t) => R.makePact(x, id, t), "Signed.")}>{noPact ?? "Offer a pact"}</button></>}</div></div>
      {others.length > 0 && <div className="deal"><div className="deal-h"><b>Set them on somebody</b><span className="muted">Their next move is an attack, if they can. Three in ten: the other one finds out who paid.</span></div>
        <div className="deal-b"><Price cost={cost} /><select className="field" aria-label="Against whom" value={pick} onChange={(e) => setFoe(e.target.value as R.RivalId | "")}><option value="">Against…</option>{others.map((x) => <option key={x} value={x}>{R.rivalDef(x).short}</option>)}</select>
          <button className="btn sm" disabled={!pick || r.grudge === pick || r.trust <= -40 || !g.canAfford(cost)} onClick={() => pick && g.run((x, t) => R.incite(x, id, pick, t), "The money is on its way.")}>Pay</button></div></div>}
    </article>
  );
}

export function RivalsPanel() {
  const s = useFrontier().save, list = R.RIVAL_IDS.filter((id) => R.rivalsOf(s)[id] && (R.rivalsOf(s)[id]!.worlds.length || R.rivalsOf(s)[id]!.out));
  if (!list.length) return null;
  return (
    <Panel title="The other commanders" meta={`you stand ${["first", "second", "third", "last"][R.rankOf(s) - 1] ?? "last"}`} className="generals">
      <Standings />
      <div className="captains rivals">{list.map((id) => <RivalCard key={id} id={id} />)}</div>
      <p className="muted" style={{ fontSize: 13, margin: "12px 0 0" }}>You can attack their worlds like any other: no Heat, but they remember it. Whoever loses the last world is out. In the last week every pact makes you 5% stronger at The Bastion.</p>
    </Panel>
  );
}
