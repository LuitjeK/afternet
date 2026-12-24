"use client";

// The three factions: who they are, what they think of you, and what you can do together (Plan 4, 3.1).

import { useState } from "react";
import type { Stock } from "@/game/config";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { nameOfSystem } from "@/game/frontier/colonies";
import { ALLY_AT, ALLY_HELP, ALLY_LEAVES, FACTIONS, FRIENDLY, factionDef, giftCost, isAlly, isBetrayed, isCold, isFriendly, type FactionDef, type FactionId } from "@/game/frontier/factions";
import { sightAt } from "@/game/frontier/fog";
import { planetAt } from "@/game/frontier/sector";
import { BROKEN_TRUST, askText, keptTrust } from "@/game/frontier/promises";
import { Countdown, PageHead, Panel, RewardLine, fmt, when } from "../ui";
import { Emblem } from "./ships";
import { Price } from "./parts";
import { GeneralsPanel } from "./command";
import { Newspaper } from "./paper";
import { useFrontier } from "./state";
import { Messages } from "./world";
import { RivalsPanel } from "./rivals";
import { OpenChannel } from "./channel";
import { lifeOf, moodOfPeople, needText } from "@/game/frontier/neighbours";

const label = (k: Stock) => `${k[0].toUpperCase()}${k.slice(1)}`;
const STOCKS: Stock[] = ["metals", "minerals", "data"];

function Trust({ value }: { value: number }) {
  const n = Math.round(value);
  return (
    <div className="trust" role="meter" aria-label="Trust" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={n}>
      <i className={n >= FRIENDLY ? "good" : n < 0 ? "bad" : ""} style={{ left: `${50 + Math.min(0, n) / 2}%`, width: `${Math.abs(n) / 2}%` }} />
      <b style={{ left: `${50 + FRIENDLY / 2}%` }} title="Friendly from here" />
    </div>
  );
}

/** The same market on the Base screen, so you know it exists before you met them. */
export function TradePost() {
  const g = useFrontier();
  const blocked = g.save.factions && D.dealBlocked(g.save, "combine", g.now);
  return (
    <Panel title="Trade post" meta="Tessari Combine" className="build-queue">
      {g.save.factions ? <Market /> : <p className="muted" style={{ margin: 0, fontSize: 13 }}>Traders come once you matter. Claim a planet or win a landing, and the Tessari Combine swaps what you have too much of for what you need.</p>}
      {blocked && <p className="gold" style={{ fontSize: 12, margin: "8px 0 0" }}>{blocked}</p>}
    </Panel>
  );
}

function Market() {
  const g = useFrontier();
  const [from, setFrom] = useState<Stock>("metals");
  const [to, setTo] = useState<Stock>("minerals");
  const [amount, setAmount] = useState(1000);
  const rate = D.marketRate(g.save), blocked = D.dealBlocked(g.save, "combine", g.now);
  const get = Math.floor(Math.min(amount || 0, D.MARKET_MAX) / rate);
  return (
    <>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>Market: {rate} for 1, up to {fmt(D.MARKET_MAX)} at a time, every {D.MARKET_EVERY_H} h.</p>
      <div className="exchange">
        <label>Give<input className="field mono" type="number" inputMode="numeric" min={rate} max={D.MARKET_MAX} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Math.min(D.MARKET_MAX, Math.floor(Number(e.target.value)))))} /></label>
        <label>of<select className="field" value={from} onChange={(e) => setFrom(e.target.value as Stock)}>{STOCKS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></label>
        <label>for<select className="field" value={to} onChange={(e) => setTo(e.target.value as Stock)}>{STOCKS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></label>
        <button className="btn" disabled={!!blocked || from === to || get < 1 || g.stock[from] < get * rate} onClick={() => g.run((s, t) => D.market(s, from, to, amount, t), `${fmt(get)} ${label(to)} added.`)}>Trade for {fmt(get)}</button>
      </div>
    </>
  );
}

function Warband() {
  const g = useFrontier();
  const cost = D.warbandCost(g.save), blocked = D.dealBlocked(g.save, "clans", g.now);
  return (
    <>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>Warband: {D.WARBAND.escort} escorts and {D.WARBAND.striker} strikers, ready at once. Every {D.WARBAND_EVERY_H} h.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><Price cost={cost} />
        <button className="btn" style={{ marginLeft: "auto" }} disabled={!!blocked || !g.canAfford(cost)} onClick={() => g.run((s, t) => D.hireWarband(s, t), "The warband has joined your fleet.")}>Hire them</button></div>
    </>
  );
}

function Intel() {
  const g = useFrontier();
  const open = F.planets(g.save).filter((p) => p.system > 1 && !p.colony && !p.faction);
  const [coord, setCoord] = useState(open[0]?.coord ?? "");
  const cost = D.intelCost(g.save), blocked = D.dealBlocked(g.save, "drift", g.now);
  const target = open.some((p) => p.coord === coord) ? coord : open[0]?.coord;
  return (
    <>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>Intel: loot, defences and alert of one planet, at once and unnoticed. Every {D.INTEL_EVERY_H} h.</p>
      <div className="exchange">
        <label>Planet<select className="field" value={target} onChange={(e) => setCoord(e.target.value)}>{open.map((p) => <option key={p.coord} value={p.coord}>{p.coord} {sightAt(g.save, p.coord) === "open" ? p.name : "unknown world"}</option>)}</select></label>
        <button className="btn" disabled={!!blocked || !target || !g.canAfford(cost)} onClick={() => { if (target && g.run((s, t) => D.buyIntel(s, target, t), "The Drift told you what they saw.")) g.setTarget(target); }}>{cost.data ? `Ask for ${cost.data} Data` : "Ask, free"}</button>
      </div>
    </>
  );
}

/** What a faction asks, or what you promised it. */
export function AskBox({ id, named }: { id: FactionId; named?: boolean }) {
  const g = useFrontier();
  const s = g.save, a = s.factions?.asks[id];
  if (!a) return null;
  const handOver = a.kind === "ships" || a.kind === "goods";
  const short = a.kind === "ships" ? s.ships[a.ship] < a.n : a.kind === "goods" ? g.stock[a.stock] < a.n : false;
  return (
    <div className="ask">
      <div className="queue-line"><span className={a.due ? "gold" : "muted"}>{named ? `${factionDef(id).name} · ` : ""}{a.due ? "You promised" : "They ask"}</span><Countdown endsAt={a.due ?? a.until} now={g.now} /></div>
      <p style={{ margin: "4px 0 8px", fontSize: 14 }}>{askText(s, a)}.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
        <span className="teal">+{keptTrust(s, id)} trust</span><RewardLine reward={a.reward} />
        <span style={{ marginLeft: "auto" }}>
          {!a.due ? <button className="btn sm" onClick={() => g.run((sv, t) => D.promise(sv, id, t), `You gave your word. You have ${a.hours} h.`)}>Promise, {a.hours} h</button>
            : handOver ? <button className="btn sm primary" disabled={short} onClick={() => g.run((sv, t) => D.deliver(sv, id, t), "Promise kept.")}>{short ? "Not enough yet" : "Deliver"}</button>
            : "coord" in a && <button className="btn sm" onClick={() => g.setTarget(a.coord)}>Show planet</button>}
        </span>
      </div>
    </div>
  );
}

/** On Command: everything factions ask and everything you promised. */
export function Promises() {
  const s = useFrontier().save;
  const open = FACTIONS.filter((f) => s.factions?.asks[f.id]);
  if (!open.length) return null;
  return <Panel title="Promises"><div className="asks">{open.map((f) => <AskBox key={f.id} id={f.id} named />)}</div></Panel>;
}

function Alliance({ f }: { f: FactionDef }) {
  const g = useFrontier();
  const [sure, setSure] = useState(false);
  const w = g.save.factions!, trust = w.of[f.id].trust, mine = isAlly(g.save, f.id);
  if (isBetrayed(g.save, f.id)) return null;
  if (mine) {
    return (
      <div className="deal">
        <p className={trust < ALLY_LEAVES + 10 ? "gold" : "muted"} style={{ fontSize: 13, margin: "0 0 8px" }}>Your ally since {when(w.ally!.since, g.now)}. They leave if trust drops below {ALLY_LEAVES}.</p>
        {!sure ? <button className="btn sm" onClick={() => setSure(true)}>Break the alliance</button> : <>
          <p className="danger-text" style={{ fontSize: 13, margin: "0 0 8px" }}>They will never trust you again in this run, and the others lose {D.BREAK_CHILL} trust in you.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn sm" onClick={() => setSure(false)}>Stay allies</button>
            <button className="btn sm danger" onClick={() => { g.run((s, t) => D.breakAlliance(s, t), "The alliance is over."); setSure(false); }}>Break it for good</button>
          </div></>}
      </div>
    );
  }
  if (w.ally) return null;
  return (
    <div className="deal" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span className="muted" style={{ fontSize: 13, flex: "1 1 130px" }}>{trust < ALLY_AT ? `Alliance from ${ALLY_AT} trust.` : `The others lose ${D.ALLY_CHILL} trust.`}</span>
      <button className="btn sm primary" disabled={trust < ALLY_AT} onClick={() => g.run((s, t) => D.sealAlliance(s, f.id, t), `You and ${F.theName(f.id)} stand together now.`)}>Seal an alliance</button>
    </div>
  );
}

function FactionCard({ f }: { f: FactionDef }) {
  const g = useFrontier();
  const s = g.save, w = s.factions!, me = w.of[f.id];
  const cost = giftCost(s, f.id), waiting = g.now < me.giftAt, full = me.trust >= D.GIFT_CAP, blocked = D.dealBlocked(s, f.id, g.now);
  const doing = moodOfPeople(s, f.id), strength = Math.round(lifeOf(s, f.id).strength);
  const mood = isBetrayed(s, f.id) ? "betrayed" : isAlly(s, f.id) ? "ally" : isFriendly(s, f.id) ? "friendly" : isCold(s, f.id) ? "cold" : "neutral";
  return (
    <Panel title={<span className="race-h"><Emblem people={f.id} size={22} />{f.name}</span>} meta={<span className={mood === "friendly" || mood === "ally" ? "teal" : mood === "cold" || mood === "betrayed" ? "danger-text" : ""}>{mood} · {Math.round(me.trust)}</span>}
      fold={`faction.${f.id}`} brief={<><Trust value={me.trust} /><AskBox id={f.id} /></>}>
      <p style={{ margin: "0 0 10px", fontSize: 13 }}>{f.who}</p>
      <Trust value={me.trust} />
      <dl className="kv" style={{ margin: "12px 0" }}>
        <dt>Mood</dt><dd className={doing === "at war" || doing === "exhausted" ? "danger-text" : ""}>{doing}</dd>
        <dt>Strength</dt><dd>{strength} of 100</dd>
        <dt>Needs</dt><dd className="say">{needText(s, f.id)}</dd>
        <dt>Goal</dt><dd className="say">{f.goal}</dd>
        <dt>{f.id === "drift" ? "Camp" : "Planets"}</dt><dd>{f.id === "drift" ? `${nameOfSystem(s, w.camp)} (7:${w.camp})` : me.planets.map((c) => planetAt(s.seed, c)?.name).join(", ")}</dd>
        <dt>Likes</dt><dd className="say">{f.likes}</dd>
        <dt>Dislikes</dt><dd className="say">{f.dislikes}</dd>
        {(me.kept || me.broken) ? <><dt>Your word</dt><dd className="say">{me.kept ?? 0} kept, <span className={me.broken ? "danger-text" : ""}>{me.broken ?? 0} broken</span></dd></> : null}
        <dt>As a friend</dt><dd className="say teal">{f.friendly}</dd>
        <dt>As your ally</dt><dd className="say teal">{f.ally}</dd>
      </dl>
      <AskBox id={f.id} />
      <div className="deal">
        {f.id === "combine" ? <Market /> : f.id === "clans" ? <Warband /> : <Intel />}
        {blocked && <p className="gold" style={{ fontSize: 12, margin: "6px 0 0" }}>{blocked}</p>}
      </div>
      <div className="deal" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Price cost={cost} />
        <button className="btn sm" style={{ marginLeft: "auto" }} disabled={waiting || full || isBetrayed(s, f.id) || !g.canAfford(cost)} onClick={() => g.run((sv, t) => D.giveGift(sv, f.id, t), `They will remember it. Trust +${D.giftTrust(s, f.id)}.`)}>{full ? "Only deeds count now" : waiting ? `Next gift ${when(me.giftAt, g.now)}` : `Send a gift (+${D.giftTrust(s, f.id)})`}</button>
      </div>
      <Alliance f={f} />
    </Panel>
  );
}

export function FactionsScreen() {
  const g = useFrontier();
  const s = g.save;
  const news = s.log.filter((l) => l.kind === "faction").slice(0, 6);
  return (
    <>
      <PageHead path="factions" title="Factions" sub="Peoples, rivals and enemies. They have their own plans, and they remember what you do." />
      <Newspaper />
      <OpenChannel />
      <Messages />
      <RivalsPanel />
      <GeneralsPanel />
      {!s.factions ? <Panel title="Silence"><p className="muted" style={{ margin: 0, fontSize: 13 }}>Nobody answers yet. Win a landing or claim a planet, and they will notice you.</p></Panel> : <>
        {s.factions.ally && <p className="teal" style={{ margin: "0 0 14px" }}>Your ally: {factionDef(s.factions.ally.id).name}.</p>}
        <div className="grid g3">{FACTIONS.map((f) => <FactionCard key={f.id} f={f} />)}</div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <Panel fold="help.friends" title="What friends are for"><p className="muted" style={{ margin: 0, fontSize: 13 }}>From {FRIENDLY} trust a faction is friendly. Your supply lines may run through the systems where they live, and their planets count when you complete a system. They also fly along on an attack: choose that when you launch a fleet. When a raid comes they may fly out for you without being asked, and send a convoy when you lose a colony. Afterwards they ask something back. A people at war, or below 30 strength, helps nobody. In the system where the Drift camps your scans go unnoticed, unless they are cold to you. A gift to one cools the other two by {D.GIFT_JEALOUSY}, and gifts stop working at {D.GIFT_CAP}: beyond that they look at what you do.</p></Panel>
          <Panel fold="help.ally" title="One alliance"><p className="muted" style={{ margin: 0, fontSize: 13 }}>You can have one ally. They destroy part of every raid on its way to you (Korr Clans {ALLY_HELP.clans * 100}%, the others {ALLY_HELP.combine * 100}%) and share a scan every 12 h. The other two trust you less, and your gifts to them count half. Breaking an alliance is final.</p></Panel>
          <Panel fold="help.promises" title="Promises"><p className="muted" style={{ margin: 0, fontSize: 13 }}>Factions ask for help now and then. Saying nothing is fine. Once you promise, the deadline counts: a broken promise costs {BROKEN_TRUST} trust, a little with the others too, and every later promise to that faction is worth less.</p></Panel>
          <Panel title="Heard in the sector">
            {news.length === 0 && <div className="empty">Quiet so far.</div>}
            <div className="rows">{news.map((l) => <div key={l.id} className="row" style={{ fontSize: 13 }}><span className="grow">{l.text}</span><span className="muted mono" style={{ fontSize: 11 }}>{when(l.at, g.now)}</span></div>)}</div>
          </Panel>
        </div>
      </>}
    </>
  );
}
