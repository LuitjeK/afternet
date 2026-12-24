"use client";

// Research: studies, the choice of three, and who holds which breakthrough (Plan 4, 2.1 and 2.3).

import { useState } from "react";
import type { Stock } from "@/game/config";
import * as F from "@/game/frontier/engine";
import { AREAS, BREAKTHROUGHS, MAX_BREAKTHROUGHS, breakDef, mine, remnantTakes, studySeconds, type BreakId } from "@/game/frontier/breakthroughs";
import { holdsArea, missing, studyNeeds } from "@/game/frontier/needs";
import { offerSize } from "@/game/frontier/races";
import { spec } from "@/game/frontier/specs";
import { Countdown, PageHead, Panel, Progress, duration, fmt } from "../ui";
import { Needs, useLive } from "./needs";
import { Price } from "./parts";
import { useFrontier } from "./state";

/** When a "Needs a breakthrough in …" label brought you here: what that is, and how to get one. */
function SeekNote() {
  const g = useFrontier(), { seek, save: s } = g;
  if (g.view !== "research" || !seek || !("area" in seek) || holdsArea(s, seek.area)) return null;
  const { offer, study } = s.lab, area = <b className="gold">{AREAS[seek.area]}</b>;
  return (
    <p className="seek-note">You need a breakthrough in {area}. {
      offer?.some((id) => breakDef(id).area === seek.area) ? "There is one here: choose it and you have what you need."
        : offer ? `None of these is in ${AREAS[seek.area]}. Choose one anyway: areas you miss come first in the next study.`
          : study ? "Wait for this study, then choose one from that area if it is there. If not, the area comes first in the next study."
            : "Start a study, then choose one from that area if it is there. If not, the area comes first in the next study."
    }</p>
  );
}

/** The choice itself: what you gain, and what the Remnant walks away with. */
export function OfferCard() {
  const g = useFrontier();
  const [pick, setPick] = useState<BreakId | null>(null);
  const offer = g.save.lab.offer;
  if (!offer) return null;
  const safe = spec(g.save, "black_lab") && g.save.lab.mine.length % 2 === 1;
  const wanted = safe || offer.length === 2 ? null : offer[0];
  const shown = [...offer].sort((a, b) => BREAKTHROUGHS.findIndex((x) => x.id === a) - BREAKTHROUGHS.findIndex((x) => x.id === b));
  const chosen = pick && offer.includes(pick) ? pick : null;
  return (
    <Panel title={<span className="teal">Choose a breakthrough</span>} meta={`${g.save.lab.mine.length + 1} of ${MAX_BREAKTHROUGHS}`} className="span2 event-card">
      <SeekNote />
      <p style={{ margin: "0 0 12px", fontSize: 13 }}>{safe ? "You keep one. Your Black Lab lets nothing out this time." : offer.length === 2 ? "You keep one. The Remnant takes the other." : "You keep one. The Remnant takes the one it wants most of what you leave. The last one may come back later."}</p>
      <div className="offer-grid" role="radiogroup" aria-label="Breakthrough">
        {shown.map((id) => {
          const b = breakDef(id);
          const theirs = !safe && chosen && remnantTakes(offer, chosen) === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={chosen === id} className={`role-opt ${chosen === id ? "on" : ""} ${theirs ? "taken" : ""}`} onClick={() => setPick(id)}>
              <span className="offer-h"><span className="muted">{AREAS[b.area]}</span>{id === wanted && <span className="chip gold">They want this most</span>}</span>
              <b>{b.name}</b>
              <span><span className="teal">You: </span>{b.mine}</span>
              <span><span className="danger-text">Remnant: </span><span className="muted">{b.theirs}</span></span>
            </button>
          );
        })}
      </div>
      <p style={{ fontSize: 13, margin: "12px 0", minHeight: "1.4em" }}>
        {chosen ? <>You get <b>{breakDef(chosen).name}</b>. {safe ? "The Remnant gets nothing." : <>The Remnant takes <b className="danger-text">{breakDef(remnantTakes(offer, chosen)).name}</b>.</>}</> : <span className="muted">Tap one to see what the Remnant would take.</span>}
      </p>
      <button className="btn primary" style={{ width: "100%" }} disabled={!chosen} onClick={() => { if (chosen && g.run((s, t) => F.chooseBreakthrough(s, chosen, t), `${breakDef(chosen).name} is yours.`)) setPick(null); }}>{chosen ? `Choose ${breakDef(chosen).name}` : "Pick one"}</button>
    </Panel>
  );
}

function StudyPanel() {
  const g = useFrontier();
  const { study, offer, mine: got } = g.save.lab;
  const live = useLive();
  const n = got.length;
  if (offer) return null;
  if (n >= MAX_BREAKTHROUGHS) return <Panel title="The lab" className="span2"><p className="muted" style={{ margin: 0, fontSize: 13 }}>All {MAX_BREAKTHROUGHS} breakthroughs are made. What you chose is who you are now.</p></Panel>;
  const { cost, seconds } = F.nextStudy(live), needs = studyNeeds(n), blocked = !!missing(live, needs);
  const ahead = F.foresight(live), skip = F.skipCost(live);
  return (
    <Panel title={study ? `Study ${n + 1} is running` : `Study ${n + 1}`} meta={`${n}/${MAX_BREAKTHROUGHS} breakthroughs`} className="span2">
      <SeekNote />
      <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>A breakthrough is an advantage you keep all season, and some upgrades need one from a certain area. A study brings {offerSize(live) === 2 ? "two" : "three"} breakthroughs within reach. You choose one, and the choice waits for you. You make {MAX_BREAKTHROUGHS} in a season, out of {BREAKTHROUGHS.length}.</p>
      {study ? <>
        <div className="queue-line"><span className="teal">Studying</span><Countdown endsAt={study.finishesAt} now={g.now} /></div>
        <Progress startedAt={study.startedAt} endsAt={study.finishesAt} now={g.now} tone="blue" />
      </> : (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Price cost={cost} />
          <span className="muted mono" style={{ fontSize: 12 }}>{duration(seconds * 1000)}</span>
          <button className="btn primary" style={{ marginLeft: "auto" }} disabled={blocked || !g.canAfford(cost)} onClick={() => g.run((s, t) => F.startStudy(s, t), "Study started.")}>Start study</button>
          <Needs needs={needs} />
        </div>
      )}
      {ahead && (
        <div className="deal">
          <p style={{ margin: "0 0 6px", fontSize: 13 }}><span className="teal">You already hear it coming:</span></p>
          <div className="rows">{ahead.map((id) => <div key={id} className="row" style={{ fontSize: 13, padding: "7px 0" }}><span className="grow"><b style={{ fontWeight: 600 }}>{breakDef(id).name}</b> <span className="muted">{AREAS[breakDef(id).area]} · {breakDef(id).mine}</span></span></div>)}</div>
          {!study && <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}><Price cost={skip} /><button className="btn sm" style={{ marginLeft: "auto" }} disabled={!g.canAfford(skip)} onClick={() => g.run((s, t) => F.lookFurther(s, t), "You listen for something else.")}>Look for others</button></div>}
        </div>
      )}
    </Panel>
  );
}

function Held({ title, ids, side, empty }: { title: string; ids: BreakId[]; side: "mine" | "theirs"; empty: string }) {
  return (
    <Panel title={<span className={side === "mine" ? "teal" : "danger-text"}>{title}</span>} meta={String(ids.length)}>
      {ids.length === 0 && <div className="empty">{empty}</div>}
      <div className="rows">{ids.map((id) => <div key={id} className="row" style={{ fontSize: 13 }}><span className="grow"><b style={{ fontWeight: 600 }}>{breakDef(id).name}</b><div className="muted">{breakDef(id)[side]}</div></span></div>)}</div>
    </Panel>
  );
}

export function ResearchScreen() {
  const g = useFrontier();
  const s = g.save;
  return (
    <>
      <PageHead path="research" title="Research" sub="Your Research Lab opens the later studies. Breakthroughs decide what you can do, and what your enemy can." />
      <div className="grid g2">
        <OfferCard />
        <StudyPanel />
        <Held title="Your breakthroughs" ids={s.lab.mine} side="mine" empty={`None yet. Your first study takes ${duration(studySeconds(0) * 1000)}.`} />
        <Held title="In Remnant hands" ids={s.lab.theirs} side="theirs" empty="Nothing yet. They take one every time you choose." />
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>Every breakthrough also brings raids half an hour closer: they now take {F.raidEtaHours(s)} h, never less than {spec(s, "open_institute") ? 6 : 8} h.</p>
    </>
  );
}

const STOCKS: Stock[] = ["metals", "minerals", "data"];
const label = (k: Stock) => `${k[0].toUpperCase()}${k.slice(1)}`;

/** Matter Exchange, on the Base screen once you hold that breakthrough. */
export function ExchangePanel() {
  const g = useFrontier();
  const [from, setFrom] = useState<Stock>("metals");
  const [to, setTo] = useState<Stock>("data");
  const [amount, setAmount] = useState(300);
  if (!mine(g.save, "matter_exchange")) return null;
  const get = Math.floor((amount || 0) / F.EXCHANGE_RATE);
  const give = get * F.EXCHANGE_RATE;
  return (
    <Panel title="Matter Exchange" meta="3 for 1" className="build-queue">
      <div className="exchange">
        <label>Give<input className="field mono" type="number" inputMode="numeric" min={3} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value))))} /></label>
        <label>of<select className="field" value={from} onChange={(e) => setFrom(e.target.value as Stock)}>{STOCKS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></label>
        <label>for<select className="field" value={to} onChange={(e) => setTo(e.target.value as Stock)}>{STOCKS.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select></label>
        <button className="btn primary" disabled={from === to || get < 1 || g.stock[from] < give} onClick={() => g.run((s, t) => F.exchange(s, from, to, amount, t), `${fmt(get)} ${label(to)} added.`)}>Swap for {fmt(get)}</button>
      </div>
    </Panel>
  );
}
