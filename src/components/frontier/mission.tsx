"use client";

// The main mission on screen (Plan 6, 2.1): what to do now, why, and where. And the story you have uncovered so far.

import { MISSIONS, missionDef, missionNow, type Go } from "@/game/frontier/missions";
import { planetAt } from "@/game/frontier/sector";
import { sightAt } from "@/game/frontier/fog";
import { systemOf } from "@/game/frontier/colonies";
import { Countdown, RewardLine } from "../ui";
import { useFrontier } from "./state";

export function MissionCard({ onEvent, onPick, onStory }: { onEvent: () => void; onPick: (system: number) => void; onStory: () => void }) {
  const g = useFrontier(), s = g.save, m = missionNow(s);
  const told = s.story?.done.length ?? 0;
  if (!m) return <div className="mission"><span className="eyebrow">The story is told</span><h2>What remains is the ending</h2><button className="linkish muted" onClick={onStory}>Read it again</button></div>;
  const go = (to: Go) => {
    if ("event" in to) onEvent();
    else if ("target" in to) { onPick(systemOf(to.target)); g.setTarget(to.target); }
    else g.setView(to.view);
  };
  const place = m.place?.(s), soon = m.id === "scout" && s.story?.scoutAt;
  return (
    <div className="mission">
      <span className="eyebrow">Your mission · {m.chapter}</span>
      <h2>{m.title}</h2>
      <p>{m.why}</p>
      <ul className="steps">{m.steps.map((x) => { const ok = x.done(s); return <li key={x.text} className={ok ? "ok" : ""}><i aria-hidden>{ok ? "✓" : ""}</i>{x.text}</li>; })}</ul>
      {place && place !== "7:1:1" && <p className="muted" style={{ fontSize: 12 }}>Place: {sightAt(s, place) === "open" ? `${planetAt(s.seed, place)!.name}, ` : "an unknown signal, "}{place}</p>}
      {soon ? <button className="btn primary wide" disabled>It drifts closer: <Countdown endsAt={soon} now={g.now} /></button> : <button className="btn primary wide" onClick={() => go(m.go(s))}>{m.button}</button>}
      <div className="mission-foot"><RewardLine reward={m.reward} />{told > 0 && <button className="linkish muted" onClick={onStory}>Story so far</button>}</div>
    </div>
  );
}

export function StorySoFar() {
  const s = useFrontier().save, done = s.story?.done ?? [];
  return (
    <div className="story">
      {done.map((d) => { const m = missionDef(d.id); return <article key={d.id}><span className="eyebrow">{m.chapter}</span><h3>{m.title}</h3><p>{m.after}</p></article>; })}
      <p className="muted" style={{ fontSize: 13 }}>{done.length} of {MISSIONS.length} chapters.</p>
    </div>
  );
}
