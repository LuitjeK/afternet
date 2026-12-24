"use client";

// The end of a season and the start of the next (Plan 5, 2.3 and 2.4): the report, the hall of honour, a new people.

import { Standings } from "./rivals";
import { useState } from "react";
import { createPortal } from "react-dom";
import { LEADERS } from "@/game/frontier/leaders";
import { Face } from "./faces";
import { ENDINGS, closeReport, lastWords, nextSeason, scoreOf, type Honour } from "@/game/frontier/finale";
import { raceDef } from "@/game/frontier/races";
import { armName } from "@/game/frontier/sector";
import { projectDef, warOf } from "@/game/frontier/war";
import { IconClose } from "../icons";
import { Panel, fmt } from "../ui";
import { SeasonStart } from "./season";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

/** Choosing your people for the next season, over everything else. */
export function NewSeason({ onClose }: { onClose: () => void }) {
  const g = useFrontier(), s = g.save;
  return createPortal(
    <div className="over">
      <section className="panel wide-panel">
        <div style={{ display: "flex", justifyContent: "flex-end", margin: "-6px -6px 0" }}><button className="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button></div>
        <SeasonStart alias={s.alias} home={s.homeName} n={s.ending ? s.season.n + 1 : s.season.n} onStart={(alias, home, race) => { if (g.run((old, t) => nextSeason(old, alias, home, race, t), "A new season begins.")) { onClose(); g.setView("command"); } }} />
      </section>
    </div>, document.body);
}

const SKY = { broken: ["#3a1a10", "#ffb45e"], peace: ["#10303a", "#9ff0dd"], held: ["#1a1c46", "#8fb4ff"] } as const;
function EndingArt({ kind, color }: { kind: keyof typeof SKY; color: string }) {
  const [sky, light] = SKY[kind];
  return (
    <svg className="project-art" viewBox="0 0 640 170" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs><radialGradient id="ea" cx=".5" cy=".55"><stop offset="0" stopColor={light} stopOpacity=".9" /><stop offset=".3" stopColor={light} stopOpacity=".3" /><stop offset="1" stopColor={light} stopOpacity="0" /></radialGradient><linearGradient id="eb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0c0920" /><stop offset="1" stopColor={sky} /></linearGradient></defs>
      <rect width="640" height="170" fill="url(#eb)" />
      {Array.from({ length: 70 }, (_, i) => <circle key={i} cx={(i * 97) % 640} cy={(i * 53) % 130} r={i % 4 ? 0.9 : 1.6} fill="#fff" opacity=".6" className={i % 6 ? undefined : "twinkle"} />)}
      <circle cx="320" cy="92" r="150" fill="url(#ea)" />
      {kind === "broken" && <g stroke="#ffcf9a" strokeWidth="3" fill="#241022">{[[-38, -8, -14], [6, -22, 10], [30, 14, 24], [-14, 26, -30]].map(([x, y, r], i) => <path key={i} d="M-22 -14L16 -20L24 10L-10 20Z" transform={`translate(${320 + x * 1.4} ${88 + y}) rotate(${r})`} />)}</g>}
      {kind === "peace" && <g fill="none" stroke={light} strokeWidth="2.5"><circle cx="320" cy="90" r="34" fill="#0d2530" /><path d="M302 90V72H338V90M302 90V110H338V90M320 72V110" />{[52, 68, 84].map((r) => <circle key={r} cx="320" cy="90" r={r} strokeOpacity=".3" />)}</g>}
      {kind === "held" && <g><circle cx="320" cy="84" r="36" fill="#241a3e" stroke="#e2503f" strokeWidth="2.5" /><ellipse cx="320" cy="84" rx="62" ry="12" fill="none" stroke="#e2503f" strokeWidth="2.5" transform="rotate(-14 320 84)" /></g>}
      <path d="M0 152Q160 132 320 148T640 146V170H0Z" fill="#0b0a1c" />
      {Array.from({ length: 24 }, (_, i) => <rect key={i} x={40 + i * 24} y={148 - ((i * 7) % 5)} width="3" height="3" fill={i % 3 ? "#ffe3a0" : color} className={i % 5 ? undefined : "twinkle"} />)}
    </svg>
  );
}

export function SeasonReport({ onClose }: { onClose: () => void }) {
  const g = useFrontier(), s = g.save;
  const [next, setNext] = useState(false);
  if (!s.ending) return null;
  if (next) return <NewSeason onClose={() => setNext(false)} />;
  const e = ENDINGS[s.ending.kind], rows = scoreOf(s), built = warOf(s).projects.filter((p) => p.done >= 3).map((p) => projectDef(p.id).name);
  return createPortal(
    <div className="over">
      <section className="panel wide-panel" role="dialog" aria-modal aria-label="Season report">
        <EndingArt kind={s.ending.kind} color={PEOPLE_COLOR[s.race]} />
        <p className="mono muted" style={{ margin: "14px 0 0", fontSize: 12 }}>Season {s.season.n} · {armName(s.seed)}</p>
        <h1 style={{ margin: "2px 0 6px", fontSize: 26 }}>{e.name}</h1>
        <p style={{ margin: "0 0 14px", fontSize: 15 }}>{e.text}</p>
        <div className="ending-cols">
          <div>
            <h3 className="sub-h" style={{ marginTop: 0 }}>What you did</h3>
            <dl className="kv strength">
              {rows.filter((r) => r.points > 0).map((r) => <div key={r.label}><dt>{r.label}{r.n > 1 && <span className="muted"> {r.n}</span>}</dt><dd>{r.points}</dd></div>)}
              <div><dt><b>Honour</b></dt><dd className="teal">{rows.reduce((a, r) => a + r.points, 0)}</dd></div>
            </dl>
            <p className="muted" style={{ fontSize: 12 }}>{fmt(s.stats.plundered)} resources brought home, {s.stats.shipsLost} ships lost, {s.stats.scans} scans{built.length ? `. Built: ${built.join(" and ")}` : ""}.</p>
          </div>
          <div>
            <h3 className="sub-h" style={{ marginTop: 0 }}>What they said</h3>
            {lastWords(s).map((w) => <div key={w.from} className="crt letter" style={{ ["--from" as string]: PEOPLE_COLOR[w.from] }}><Face name={LEADERS[w.from].name} size={44} /><div className="grow"><div className="letter-h"><b>{LEADERS[w.from].name}</b></div><p>{w.text}</p></div></div>)}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => { g.run(closeReport); onClose(); }}>Look around first</button>
          <button className="btn primary" style={{ marginLeft: "auto" }} onClick={() => setNext(true)}>Begin season {s.season.n + 1}</button>
        </div>
      </section>
    </div>, document.body);
}

/** On Command once the season is over. */
export function SeasonOver() {
  const { save: s } = useFrontier();
  const [open, setOpen] = useState<"" | "report" | "next">("");
  if (!s.ending) return null;
  return (
    <Panel className="season event-card" title={`Season ${s.season.n} is over: ${ENDINGS[s.ending.kind].name.toLowerCase()}`}>
      <Standings />
      <p style={{ margin: "0 0 12px", fontSize: 14 }}>The Remnant leaves you alone now. Your worlds go on for as long as you like. A new season plays in another arm of the sector, and the hall of honour comes with you.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button className="btn" onClick={() => setOpen("report")}>See the report</button><button className="btn primary" onClick={() => setOpen("next")}>Begin season {s.season.n + 1}</button></div>
      {open === "report" && <SeasonReport onClose={() => setOpen("")} />}
      {open === "next" && <NewSeason onClose={() => setOpen("")} />}
    </Panel>
  );
}

const Row = ({ h }: { h: Honour }) => (
  <div className="row" style={{ alignItems: "flex-start", fontSize: 13 }}>
    <Emblem people={h.race} size={26} />
    <span className="grow"><b style={{ fontWeight: 600 }}>{ENDINGS[h.kind].title}</b><div className="muted">Season {h.n} · {h.alias} of the {raceDef(h.race).name} · {h.worlds} worlds, {h.wins} battles won, over on day {h.day}</div></span>
    <span className="mono teal">{h.score}</span>
  </div>
);
export function HallOfHonour() {
  const list = [...(useFrontier().save.honours ?? [])].reverse();
  return (
    <Panel title="Hall of honour" meta={list.length ? `${list.length}` : undefined} className="span2">
      {list.length ? <div className="rows">{list.map((h) => <Row key={`${h.n}${h.at}`} h={h} />)}</div> : <div className="empty">Empty. Every season you finish gets a line here, and stays.</div>}
    </Panel>
  );
}
