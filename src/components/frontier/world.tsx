"use client";

// What the sector does to you: an event that asks for a choice, the plan of the Remnant, and messages from
// the leaders (Plan 5, 1.2 to 1.5).

import { useEffect, useState } from "react";
import { nameOfSystem } from "@/game/frontier/colonies";
import * as F from "@/game/frontier/engine";
import { answerEvent, eventDef, eventOptions, optionBlocked } from "@/game/frontier/events";
import { LEADERS, type Message } from "@/game/frontier/leaders";
import { planText } from "@/game/frontier/plans";
import { planetAt } from "@/game/frontier/sector";
import { Countdown, Panel, Progress, when } from "../ui";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { Price } from "./parts";
import { useFrontier } from "./state";

export function EventCard() {
  const g = useFrontier();
  const e = g.save.world?.event;
  if (!e) return null;
  const s = { ...g.save, stock: g.stock }, def = eventDef(e.key), options = eventOptions(s, e);
  return (
    <Panel title={<span className="race-h">{e.pair?.map((id) => <Emblem key={id} people={id} size={22} />)}{def.title}</span>} meta={<Countdown endsAt={e.until} now={g.now} />} className="span2 event-card">
      <p style={{ margin: "0 0 12px", fontSize: 14 }}>{def.text(s, e)}</p>
      <div className="choices two">
        {options.map((o, i) => {
          const why = optionBlocked(s, o);
          return (
            <button key={o.label} className="choice" disabled={!!why} onClick={() => g.run((sv, t) => answerEvent(sv, i, t), "Decided. The log tells you what came of it.")}>
              <b>{o.label}</b>
              <span className="muted">{o.text}</span>
              {o.cost && <Price cost={o.cost} />}
              {why && <span className="gold" style={{ fontSize: 12 }}>{why}</span>}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Without an answer it becomes: {options.at(-1)!.label.toLowerCase()}.</p>
    </Panel>
  );
}

/** What the Remnant is working on, as far as you know. */
export function PlanCard() {
  const g = useFrontier();
  const s = g.save, p = s.world?.plan, b = s.world?.blockade;
  if (!p && !b) return null;
  const at = (c: string) => `${planetAt(s.seed, c)!.name} (${c})`;
  const head = (title: string) => <span className="race-h danger-text"><Emblem people="remnant" size={22} />{title}</span>;
  return <>
    {b && (
      <Panel title={head(`${nameOfSystem(s, b.system)} is cut off`)} meta={<Countdown endsAt={b.until} now={g.now} />} className="span2">
        <p style={{ margin: "0 0 10px", fontSize: 14 }}>Remnant ships block the lanes. Your colonies there send nothing home until they leave, or until you win at {at(b.staging)}.</p>
        <button className="btn" onClick={() => g.setTarget(b.staging)}>Look at {planetAt(s.seed, b.staging)!.name}</button>
      </Panel>
    )}
    {p && (
      <Panel title={head("The Remnant has a plan")} meta={<Countdown endsAt={p.until} now={g.now} />} className="span2">
        <Progress startedAt={p.since} endsAt={p.until} now={g.now} tone="gold" />
        {p.known ? <>
          <p style={{ margin: "12px 0 4px", fontSize: 14 }}>{planText(s, p)}.</p>
          <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>They gather at {at(p.staging)}, where the garrison is stronger for now. Win a landing there before the time is up and the plan is off{p.kind === "strike" ? ", and the faction will remember it" : ""}.</p>
          <button className="btn" onClick={() => g.setTarget(p.staging)}>Look at {planetAt(s.seed, p.staging)!.name}</button>
        </> : <>
          <p style={{ margin: "12px 0 4px", fontSize: 14 }}>They are gathering ships somewhere. You don&apos;t know where, or what for.</p>
          <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>An activity scan of any Remnant planet shows it. So does intel from the Drift, or a listening post close to them.</p>
          <button className="btn" onClick={() => g.setView("sector")}>Pick a planet to scan</button>
        </>}
      </Panel>
    )}
  </>;
}

function Letter({ m }: { m: Message }) {
  const g = useFrontier(), who = LEADERS[m.from];
  return (
    <div className="letter" style={{ ["--from" as string]: PEOPLE_COLOR[m.from] }}>
      <Emblem people={m.from} size={28} />
      <div className="grow">
        <div className="letter-h"><b>{who.name}</b><span className="muted">{who.title}</span><span className="muted mono">{when(m.at, g.now)}</span></div>
        <p>{m.text}</p>
      </div>
    </div>
  );
}

/** On Command: the newest message you haven't read. */
export function NewMessage() {
  const g = useFrontier();
  const w = g.save.world;
  if (!w?.unread || !w.messages[0]) return null;
  return (
    <Panel className="span2" title="A message for you" meta={w.unread > 1 ? `${w.unread} new` : undefined}>
      <Letter m={w.messages[0]} />
      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => (w.unread > 1 ? g.setView("factions") : g.run((s) => F.readMessages(s)))}>{w.unread > 1 ? "Read them all" : "Put it away"}</button>
    </Panel>
  );
}

/** Every message, on the Factions screen. */
export function Messages() {
  const g = useFrontier();
  const [all, setAll] = useState(false);
  const w = g.save.world, unread = !!w?.unread;
  useEffect(() => { if (unread) g.run((s) => F.readMessages(s)); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!w?.messages.length) return null;
  return (
    <Panel title="Messages" meta={`${w.messages.length}`} className="letters">
      {w.messages.slice(0, all ? undefined : 3).map((m) => <Letter key={`${m.at}${m.from}${m.text.length}`} m={m} />)}
      {w.messages.length > 3 && <button className="linkish muted" onClick={() => setAll(!all)}>{all ? "Show the newest" : `Show all ${w.messages.length}`}</button>}
    </Panel>
  );
}
