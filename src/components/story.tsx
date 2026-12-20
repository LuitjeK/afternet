"use client";

// Story UI: the discovery moment (1.2), discovery choices (2.1), events with a choice (4.2)
// and the chapter objectives tracker (1.1, 3.2).

import { useEffect, useState } from "react";
import { useGame } from "./state";
import { PlanetArt } from "./art";
import { chime, setSoundOn, soundOn } from "./sound";
import { Countdown, CostLine, Panel, RewardLine } from "./ui";
import * as L from "@/game/local";
import { CHOICE_LABELS, PRESERVE_HOURS, type Choice } from "@/game/story";
import type { Cost } from "@/game/config";

const CHOICES: Choice[] = ["study", "harvest", "preserve"];

export function ChoiceButtons({ discoveryId, kind, reward, onDone }: { discoveryId: string; kind: string; reward: Cost; onDone?: () => void }) {
  const g = useGame();
  const labels = CHOICE_LABELS[kind === "signal" ? "signal" : "planet"];
  const hours = PRESERVE_HOURS * (g.tech.resonance ? 0.5 : 1);
  return (
    <div className="choices">
      {CHOICES.map((c) => (
        <button key={c} className={`choice ${c}`} onClick={() => { if (g.run((s, t) => L.chooseDiscovery(s, discoveryId, c, t), c === "preserve" ? `Left untouched. Check back in ${hours} hours.` : undefined)) onDone?.(); }}>
          <b>{labels[c].label}</b>
          <span className="muted">{c === "preserve" ? `Nothing now. In ${hours} hours, the site may answer.` : labels[c].help}</span>
          <RewardLine reward={L.choiceReward(reward, c, g.tech)} />
        </button>
      ))}
    </div>
  );
}

/** Full-screen moment when a probe comes back with a discovery or a loss. */
export function DiscoveryMoment() {
  const g = useGame();
  const r = g.v.reveal[0];
  const [sound, setSound] = useState(soundOn);
  useEffect(() => {
    if (r) chime(r.failed || (r.probeLost && !r.discovery) ? "loss" : "discovery");
  }, [r?.missionId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const d = r.discovery;
  const close = () => g.run((s, t) => L.ackReveal(s, r.missionId, t));
  const more = g.v.reveal.length - 1;

  return (
    <div className="moment" role="dialog" aria-modal="true" aria-labelledby="moment-title" key={r.missionId}>
      <div className="moment-card">
        <div className="moment-top">
          <span className="mono muted" style={{ fontSize: 12 }}>{r.failed ? "signal lost" : d?.fragment ? `relay fragment ${d.fragment}` : d?.kind === "signal" ? "signal traced" : d?.kind === "hazard" ? "hazard" : "new discovery"} · {r.location}</span>
          <button className="btn sm" aria-label={sound ? "Mute sound" : "Turn sound on"} onClick={() => { setSoundOn(!sound); setSound(!sound); }}>{sound ? "♪ on" : "♪ off"}</button>
        </div>
        <div className="moment-art">{d ? <PlanetArt kind={d.art} id={d.artId} size={150} /> : <PlanetArt kind="signal" id={r.missionId} size={150} hidden />}</div>
        <h2 id="moment-title" className="moment-title">{r.title}</h2>
        <p className="lead moment-body">{r.body}</p>
        {r.decoded && <p className="gold mono moment-body" style={{ fontSize: 13 }}>{r.decoded}</p>}
        <div className="moment-actions">
          {r.pending ? (
            <>
              <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>What do you do with it?</p>
              <ChoiceButtons discoveryId={r.pending.discoveryId} kind={d?.kind ?? "planet"} reward={r.pending.reward} onDone={close} />
              <button className="btn sm" style={{ marginTop: 10 }} onClick={close}>Decide later</button>
            </>
          ) : (
            <>
              <RewardLine reward={r.reward} />
              <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={close}>{more > 0 ? `Next report (${more} more)` : "Continue"}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** A random event waiting for an answer. */
export function EventCard() {
  const g = useGame();
  const e = g.v.pendingEvent;
  if (!e) return null;
  const researching = !!g.activeQueue("research");
  return (
    <Panel title={<span className="gold">{e.title}</span>} meta={<>answer within <Countdown endsAt={e.expiresAt} now={g.now} /></>} className="span2 event-card">
      <p className="lead" style={{ margin: "0 0 12px" }}>{e.body}</p>
      <div className="choices two">
        {e.options.map((o, i) => {
          const needs = o.effects.some((x) => x.kind === "research") ? !researching : o.effects.some((x) => x.kind === "missions") ? g.missions.length === 0 : false;
          return (
            <button key={o.label} className="choice" disabled={(o.cost && !g.canAfford(o.cost)) || needs} onClick={() => g.run((s, t) => L.answerEvent(s, i, t))}>
              <b>{o.label}</b>
              <span className="muted">{o.help}</span>
              {o.cost && <CostLine cost={o.cost} have={g.stock} />}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>If you don&apos;t answer in time: {e.options[1].label.toLowerCase()}.</p>
    </Panel>
  );
}

/** The current chapter and its objectives. */
export function Objectives({ compact = false }: { compact?: boolean }) {
  const g = useGame();
  const c = g.v.chapter;
  if (!c) {
    return (
      <Panel title="Journey complete" meta={`${g.v.objectivesDone}/${g.v.objectivesTotal}`} className={compact ? "" : "span2"}>
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>The Relay has heard you. You can keep exploring: there may still be things you missed.</p>
        <button className="btn sm gold" onClick={() => g.setView("codex")}>Read your journey report</button>
      </Panel>
    );
  }
  const next = c.objectives.find((o) => !o.done);
  return (
    <Panel title={c.title} meta={`${c.objectives.filter((o) => o.done).length}/${c.objectives.length}`} className={compact ? "" : "span2"}>
      {!compact && <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{c.intro}</p>}
      <ul className="objectives">
        {c.objectives.map((o) => (
          <li key={o.id} className={o.done ? "done" : o === next ? "next" : ""}>
            <span className="tick" aria-hidden>{o.done ? "✓" : ""}</span>
            <span className="grow">
              {o.text}
              {o === next && <div className="muted" style={{ fontSize: 12 }}>{o.hint}</div>}
              {!o.done && Object.keys(o.reward).length > 0 && <div className="reward"><RewardLine reward={o.reward} /></div>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
