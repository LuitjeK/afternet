"use client";

// What the sector does to you: an event that asks for a choice, the plan of the Remnant, and messages from
// the leaders (Plan 5, 1.2 to 1.5).

import { useEffect, useState } from "react";
import { nameOfSystem } from "@/game/frontier/colonies";
import * as F from "@/game/frontier/engine";
import { answerEvent, eventDef, eventOptions, optionBlocked } from "@/game/frontier/events";
import { LEADERS, type Message } from "@/game/frontier/leaders";
import { sightAt } from "@/game/frontier/fog";
import { FOILED_HEAT, PLAN_AFTER, PLAN_TITLE, planText, type Plan } from "@/game/frontier/plans";
import { planetAt } from "@/game/frontier/sector";
import { Countdown, Panel, Progress, when } from "../ui";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { planGeneral } from "@/game/frontier/generals";
import { GeneralLine } from "./command";
import { Face } from "./faces";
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

const KIND_COLOR: Record<Plan["kind"], string> = { retake: "#ff8e7a", strike: "#ffcb85", encircle: "#c9b8ff", push: "#ff9f5e", forge: "#ff6a52" };

/** Everything the Remnant is working on. You can't stop all of it. */
export function PlanCard() {
  const g = useFrontier();
  const s = g.save, w = s.world, b = w?.blockade, next = w?.front.next;
  const plans = [...(w?.plans ?? [])].sort((x, y) => x.until - y.until);
  if (!plans.length && !b) return null;
  const at = (c: string) => `${planetAt(s.seed, c)!.name} (${c})`;
  const hidden = plans.filter((p) => !p.known).length;
  return (
    <Panel title={<span className="race-h danger-text"><Emblem people="remnant" size={22} />{plans.length > 1 ? "They do more than you can stop" : "What the Remnant is doing"}</span>} className="span2">
      {plans.length > 1 && <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>Pick your fight. Win where they gather and that plan is off, with Heat −{FOILED_HEAT}.</p>}
      <div className="threats">
        {b && (
          <article style={{ ["--tone" as string]: "#c9b8ff" }}>
            <header><b>{nameOfSystem(s, b.system)} is cut off</b><Countdown endsAt={b.until} now={g.now} /></header>
            <p>Your colonies there send nothing home until they leave, or until you win at {at(b.staging)}.</p>
            <button className="btn sm" onClick={() => g.setTarget(b.staging)}>Attack the blockade</button>
          </article>
        )}
        {plans.map((p) => (
          <article key={p.id} style={{ ["--tone" as string]: KIND_COLOR[p.kind] }}>
            <header><b>{PLAN_TITLE[p.kind]}</b><Countdown endsAt={p.until} now={g.now} /></header>
            <Progress startedAt={p.since} endsAt={p.until} now={g.now} tone="gold" />
            <p>{planText(s, p)}.</p>
            <GeneralLine id={planGeneral(p.kind)} />
            <p className="muted">{PLAN_AFTER[p.kind]}</p>
            {p.known ? <button className="btn sm" onClick={() => g.setTarget(p.staging)}>They gather at {at(p.staging)}</button> : <span className="gold" style={{ fontSize: 12.5 }}>You don&apos;t know where they gather.</span>}
          </article>
        ))}
      </div>
      {hidden > 0 && <p className="muted" style={{ margin: "12px 0 0", fontSize: 13 }}>An activity scan of any Remnant planet shows where the next one gathers. A listening post close to them does it by itself.</p>}
      {next && <p style={{ margin: "12px 0 0", fontSize: 13 }}><span className="gold">The front: </span>{sightAt(s, next.coord) === "open" ? <button className="linkish" onClick={() => g.setTarget(next.coord)}>{next.dig ? `they dig in on ${at(next.coord)}` : `they settle ${at(next.coord)}`}</button> : "they settle a world in the fog"} in <Countdown endsAt={next.at} now={g.now} />.{!next.dig && " Claim it first, or be there with a fleet."}</p>}
    </Panel>
  );
}

function Letter({ m }: { m: Message }) {
  const g = useFrontier(), who = m.who ?? LEADERS[m.from];
  return (
    <div className="crt letter" style={{ ["--from" as string]: PEOPLE_COLOR[m.from] }}>
      <Face name={who.name} size={56} />
      <div className="grow">
        <div className="letter-h"><b>{who.name}</b><span className="crt-dim">{who.title}</span><span className="crt-dim when">{when(m.at, g.now)}</span></div>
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
