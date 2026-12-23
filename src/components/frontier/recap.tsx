"use client";

// Back in one minute (Plan 6, 5.3): after an absence you go card by card through what happened and what waits for you.

import { useState, type ReactNode } from "react";
import type { Stock } from "@/game/config";
import * as F from "@/game/frontier/engine";
import { MAX_BREAKTHROUGHS } from "@/game/frontier/breakthroughs";
import { recapOf } from "@/game/frontier/recap";
import { duration, fmt, when } from "../ui";
import { newsUnread } from "@/game/frontier/news";
import { Newspaper } from "./paper";
import { useItems } from "./mapscreen";
import { ForceLine } from "./parts";
import { useFrontier, type FView } from "./state";

interface Card { key: string; title: string; tone?: "danger-text" | "teal"; body: ReactNode }

/** Things that stand still. Nothing urgent, but this is the moment to fix them. */
function useIdle(): { text: string; view: FView }[] {
  const g = useFrontier(), s = g.save, out: { text: string; view: FView }[] = [];
  if (!s.queues.some((q) => q.kind === "building")) out.push({ text: "Nothing is being built at your base", view: "base" });
  if (!s.lab.study && !s.lab.offer && s.lab.mine.length < MAX_BREAKTHROUGHS) out.push({ text: "The lab is idle", view: "research" });
  const idle = Object.values(s.colonies).filter((c) => !c.occupier && !c.queue.length && (c.level < F.workMax("role") || c.bulwark < F.workMax("bulwark"))).length;
  if (idle) out.push({ text: `${idle} ${idle === 1 ? "colony has" : "colonies have"} nothing to build`, view: "realm" });
  if (F.shipCount(s.ships) > 0 && !s.fleets.length) out.push({ text: `${F.shipCount(s.ships)} ships are waiting at home`, view: "sector" });
  return out;
}

export function Recap() {
  const g = useFrontier(), s = g.save, b = g.briefing!;
  const [i, setI] = useState(0);
  const items = useItems(), idle = useIdle(), close = () => g.setBriefing(null);
  // What happened doesn't change while you read; what waits for you does, as you decide.
  const [news] = useState(() => recapOf(s, b.at, b.until));
  const [asked] = useState(() => items.filter((x) => x.card && x.key !== "message" && x.key !== "news").map((x) => ({ key: x.key, title: x.text })));
  const [paper] = useState(() => newsUnread(s, g.now));
  const rows = (list: F.LogEntry[]) => <div className="rows">{list.map((l) => <div key={l.id} className="row" style={{ alignItems: "flex-start" }}><span className="grow">{l.text}</span><span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{when(l.at, g.now)}</span></div>)}</div>;
  const cards: Card[] = [
    { key: "hello", title: `Welcome back, ${s.alias}`, body: <>
      <p style={{ margin: 0 }}>You were away for {duration(b.until - b.at)}. {news.fights.length + news.more === 0 ? "Nobody fired a shot." : `There ${news.fights.length + news.more === 1 ? "was one fight" : `were ${news.fights.length + news.more} fights`}.`}{asked.length ? ` ${asked.length === 1 ? "One thing waits" : `${asked.length} things wait`} for your answer.` : ""}</p>
      <div className="recap-gain">{(["metals", "minerals", "data"] as Stock[]).map((k) => { const n = Math.round(b.now[k] - b.stock[k]); return <div key={k}><span className="muted" style={{ fontSize: 13 }}>{k[0].toUpperCase()}{k.slice(1)}</span><b className={n < 0 ? "gold" : "teal"}>{n < 0 ? "−" : "+"}{fmt(Math.abs(n))}</b></div>; })}</div>
      {news.yours.length > 0 && rows(news.yours)}
    </> },
    ...news.fights.map((r): Card => ({ key: r.id, title: r.title, tone: r.won ? "teal" : "danger-text", body: <>
      <p style={{ margin: "0 0 12px" }}>{r.body}</p>
      <dl className="kv">{r.lost && F.shipCount(r.lost as Partial<F.Ships>) > 0 && <><dt>You lost</dt><dd><ForceLine force={r.lost} /></dd></>}{r.killed && Object.values(r.killed).some(Boolean) && <><dt>They lost</dt><dd><ForceLine force={r.killed} /></dd></>}<dt>When</dt><dd>{when(r.at, g.now)}</dd></dl>
    </> })),
    ...(news.world.length ? [{ key: "world", title: "What the Remnant did", body: rows(news.world) }] : []),
    ...(paper ? [{ key: "news", title: "What they write about it", body: <Newspaper /> }] : []),
    ...asked.map((x): Card => ({ key: x.key, title: x.title, body: items.find((y) => y.key === x.key)?.card ?? <p className="teal">Done.</p> })),
    ...(idle.length ? [{ key: "idle", title: "Standing still", body: <div className="rows">{idle.map((x) => <button key={x.text} className="row planet-row" onClick={() => { g.setView(x.view); close(); }}><span className="grow" style={{ textAlign: "left" }}>{x.text}</span><span className="teal">Go</span></button>)}</div> }] : []),
  ];
  const at = Math.min(i, cards.length - 1), card = cards[at], last = at === cards.length - 1;
  // A card that sends you to a planet hands over to the planet panel.
  if (g.target) return null;
  return (
    <div className="over">
      <section className="panel recap" role="dialog" aria-label="While you were away">
        <div className="recap-dots" aria-label={`Card ${at + 1} of ${cards.length}`}>{cards.map((c, n) => <i key={c.key} className={n <= at ? "on" : ""} />)}</div>
        <div className="recap-body" key={card.key}><h2 className={`big ${card.tone ?? ""}`}>{card.title}</h2>{card.body}</div>
        <div className="recap-foot">
          <button className="linkish muted" onClick={close}>{last ? "" : "Skip the rest"}</button>
          <span style={{ display: "flex", gap: 8 }}>{at > 0 && <button className="btn" onClick={() => setI(at - 1)}>Back</button>}<button className="btn primary" autoFocus onClick={() => (last ? close() : setI(at + 1))}>{last ? "To the map" : "Next"}</button></span>
        </div>
      </section>
    </div>
  );
}
