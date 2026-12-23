"use client";

// The morning paper (Plan 6, 7.2), on an old terminal that glows in the colour of the people who write it.
// What it says comes from game/frontier/news.ts, the picture from pixels.ts.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { newsToday, readNews, type StoryKind } from "@/game/frontier/news";
import { PIX_H, PIX_W, drawStory } from "./pixels";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

function StoryPicture({ kind, seed, style }: { kind: StoryKind; seed: number; style: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, PIX_W, PIX_H);
    ctx.fillStyle = getComputedStyle(canvas).color;
    drawStory(kind, seed).forEach((v, i) => { if (!v) return; ctx.globalAlpha = [0, 0.55, 0.8, 1][v]; ctx.fillRect(i % PIX_W, Math.floor(i / PIX_W), 1, 1); });
  }, [kind, seed]);
  return <canvas ref={ref} width={PIX_W} height={PIX_H} style={style} aria-hidden />;
}

/** `fold` gives it a button to put it away; without, looking at it is reading it. */
export function Newspaper({ fold }: { fold?: boolean }) {
  const g = useFrontier(), issue = newsToday(g.save, g.now), day = issue?.day ?? 0, unread = !!issue && (g.save.newsRead ?? 0) < day;
  const [fresh, setFresh] = useState(unread);
  useEffect(() => { if (!fold && unread) g.run((s) => readNews(s, day)); }, [fold, unread, day]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!issue) return null;
  const { reporter: r, lead, short } = issue, line = (i: number) => ({ ["--i"]: i }) as CSSProperties, after = 7 + short.length * 2;
  return (
    <article className={`paper ${fresh ? "fresh" : ""}`} style={{ ["--from" as string]: PEOPLE_COLOR[r.id] }} onClick={() => setFresh(false)}>
      <p className="paper-dim" style={line(0)}>AFTERNET WIRE {"//"} day {day}</p>
      <p className="paper-dim" style={line(1)}>receiving issue {day} ........ ok</p>
      <header style={line(2)}><Emblem people={r.id} size={46} /><div><h2>{r.paper}</h2><p className="paper-dim">{r.motto}</p></div></header>
      <section className="paper-lead">
        <h3 style={line(4)}><span>{lead.head}</span></h3>
        <StoryPicture kind={lead.kind} seed={g.save.seed + day} style={line(5)} />
        <div style={line(6)}><p>{lead.body}</p><p className="paper-dim paper-by">-- {r.name}</p></div>
      </section>
      {short.length > 0 && <div className="paper-cols">{short.map((x, i) => <section key={x.head} style={line(8 + i * 2)}><h4>{x.head}</h4><p>{x.body}</p></section>)}</div>}
      <footer style={line(after + 1)}><span><b>Weather:</b> {issue.weather}</span><span><b>Small ads:</b> {issue.ad}</span></footer>
      <p className="paper-dim paper-end" style={line(after + 2)}>end of issue <i /></p>
      {fold && <button className="btn sm" onClick={() => g.run((s) => readNews(s, day))}>Switch it off</button>}
    </article>
  );
}
