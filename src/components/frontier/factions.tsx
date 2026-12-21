"use client";

// The three factions: who they are, what they think of you, and what you can do together (Plan 4, 3.1).

import { useState } from "react";
import type { Stock } from "@/game/config";
import * as F from "@/game/frontier/engine";
import * as D from "@/game/frontier/diplomacy";
import { nameOfSystem } from "@/game/frontier/colonies";
import { FACTIONS, FRIENDLY, giftCost, isCold, isFriendly, type FactionDef } from "@/game/frontier/factions";
import { planetAt } from "@/game/frontier/sector";
import { CostLine, PageHead, Panel, fmt, when } from "../ui";
import { useFrontier } from "./state";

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
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><CostLine cost={cost} have={g.stock} />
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
        <label>Planet<select className="field" value={target} onChange={(e) => setCoord(e.target.value)}>{open.map((p) => <option key={p.coord} value={p.coord}>{p.coord} {p.name}</option>)}</select></label>
        <button className="btn" disabled={!!blocked || !target || !g.canAfford(cost)} onClick={() => { if (target && g.run((s, t) => D.buyIntel(s, target, t), "The Drift told you what they saw.")) { g.setTarget(target); g.setView("sector"); } }}>{cost.data ? `Ask for ${cost.data} Data` : "Ask, free"}</button>
      </div>
    </>
  );
}

function FactionCard({ f }: { f: FactionDef }) {
  const g = useFrontier();
  const s = g.save, w = s.factions!, me = w.of[f.id];
  const cost = giftCost(s, f.id), waiting = g.now < me.giftAt, full = me.trust >= D.GIFT_CAP, blocked = D.dealBlocked(s, f.id, g.now);
  const mood = isFriendly(s, f.id) ? "friendly" : isCold(s, f.id) ? "cold" : "neutral";
  return (
    <Panel title={f.name} meta={<span className={mood === "friendly" ? "teal" : mood === "cold" ? "danger-text" : ""}>{mood} · {Math.round(me.trust)}</span>}>
      <p style={{ margin: "0 0 10px", fontSize: 13 }}>{f.who}</p>
      <Trust value={me.trust} />
      <dl className="kv" style={{ margin: "12px 0" }}>
        <dt>Goal</dt><dd className="say">{f.goal}</dd>
        <dt>{f.id === "drift" ? "Camp" : "Planets"}</dt><dd>{f.id === "drift" ? `${nameOfSystem(s, w.camp)} (7:${w.camp})` : me.planets.map((c) => planetAt(s.seed, c)?.name).join(", ")}</dd>
        <dt>Likes</dt><dd className="say">{f.likes}</dd>
        <dt>Dislikes</dt><dd className="say">{f.dislikes}</dd>
        <dt>As a friend</dt><dd className="say teal">{f.friendly}</dd>
      </dl>
      <div className="deal">
        {f.id === "combine" ? <Market /> : f.id === "clans" ? <Warband /> : <Intel />}
        {blocked && <p className="gold" style={{ fontSize: 12, margin: "6px 0 0" }}>{blocked}</p>}
      </div>
      <div className="deal" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <CostLine cost={cost} have={g.stock} />
        <button className="btn sm" style={{ marginLeft: "auto" }} disabled={waiting || full || !g.canAfford(cost)} onClick={() => g.run((sv, t) => D.giveGift(sv, f.id, t), `They will remember it. Trust +${D.GIFT_TRUST}.`)}>{full ? "Only deeds count now" : waiting ? `Next gift ${when(me.giftAt, g.now)}` : `Send a gift (+${D.GIFT_TRUST})`}</button>
      </div>
    </Panel>
  );
}

export function FactionsScreen() {
  const g = useFrontier();
  const s = g.save;
  const news = s.log.filter((l) => l.kind === "faction").slice(0, 6);
  return (
    <>
      <PageHead path="factions" title="Factions" sub="Three peoples live between you and the Remnant. They have their own plans, and they remember what you do." />
      {!s.factions ? <Panel title="Silence"><p className="muted" style={{ margin: 0, fontSize: 13 }}>Nobody answers yet. Win a landing or claim a planet, and they will notice you.</p></Panel> : <>
        <div className="grid g3">{FACTIONS.map((f) => <FactionCard key={f.id} f={f} />)}</div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <Panel title="What friends are for"><p className="muted" style={{ margin: 0, fontSize: 13 }}>From {FRIENDLY} trust a faction is friendly. Your supply lines may run through the systems where they live, and their planets count when you complete a system. In the system where the Drift camps your scans go unnoticed, unless they are cold to you. A gift to one cools the other two by {D.GIFT_JEALOUSY}, and gifts stop working at {D.GIFT_CAP}: beyond that they look at what you do.</p></Panel>
          <Panel title="Heard in the sector">
            {news.length === 0 && <div className="empty">Quiet so far.</div>}
            <div className="rows">{news.map((l) => <div key={l.id} className="row" style={{ fontSize: 13 }}><span className="grow">{l.text}</span><span className="muted mono" style={{ fontSize: 11 }}>{when(l.at, g.now)}</span></div>)}</div>
          </Panel>
        </div>
      </>}
    </>
  );
}
