"use client";

// The morning paper (Plan 6, 7.2). What it says comes from game/frontier/news.ts.

import { useEffect } from "react";
import { newsToday, readNews } from "@/game/frontier/news";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

/** `fold` gives it a button to put it away; without, looking at it is reading it. */
export function Newspaper({ fold }: { fold?: boolean }) {
  const g = useFrontier(), issue = newsToday(g.save, g.now), day = issue?.day ?? 0, unread = !!issue && (g.save.newsRead ?? 0) < day;
  useEffect(() => { if (!fold && unread) g.run((s) => readNews(s, day)); }, [fold, unread, day]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!issue) return null;
  const { reporter: r } = issue;
  return (
    <article className="paper" style={{ ["--from" as string]: PEOPLE_COLOR[r.id] }}>
      <header><Emblem people={r.id} size={30} /><div><h2>{r.paper}</h2><span>{r.motto}</span></div><span className="paper-day">Day {issue.day}</span></header>
      <section className="paper-lead"><h3>{issue.lead.head}</h3><p>{issue.lead.body}</p><p className="paper-by">By {r.name}</p></section>
      {issue.short.length > 0 && <div className="paper-cols">{issue.short.map((x) => <section key={x.head}><h4>{x.head}</h4><p>{x.body}</p></section>)}</div>}
      <footer><span><b>Weather.</b> {issue.weather}</span><span><b>Small ads.</b> {issue.ad}</span></footer>
      {fold && <button className="btn sm" onClick={() => g.run((s) => readNews(s, day))}>Fold it up</button>}
    </article>
  );
}
