"use client";

// Who leads and how (Plan 6, 1.2, 3.4, 4.1 and 4.2): how you attack and the captain you send along, your captains,
// the generals on the other side, and what a fleet finds at a strange signal.

import { useState, type ReactNode } from "react";
import { MAX_CAPTAINS, TRAITS, TRAIT_IDS, captainBlocked, captainOf, leads, type Captain } from "@/game/frontier/captains";
import { activeColonies, nameOfSystem } from "@/game/frontier/colonies";
import { SHIP_IDS, type ShipId } from "@/game/frontier/config";
import * as F from "@/game/frontier/engine";
import { BASTION } from "@/game/frontier/finale";
import { FIND_TEXT, FIND_TITLE, HINT, answerFind, explore, exploreBlocked, findIn, findOptions, findUntil } from "@/game/frontier/finds";
import { lordForce, lordOn, lordTo, wants, whereabouts } from "@/game/frontier/lords";
import { GENERALS, GRUDGE, KNOWN_AT, MAX_GRUDGE, generalDef, generalState, knowsWeakness, type GeneralId } from "@/game/frontier/generals";
import type { Lead } from "@/game/frontier/raids";
import { coordOf, planetAt } from "@/game/frontier/sector";
import type { Forecast } from "@/game/frontier/forecast";
import { APPROACHES, FORMATIONS, RETREAT_AT, approachDef, type Formation } from "@/game/frontier/tactics";
import { Countdown, Panel, duration } from "../ui";
import { Face } from "./faces";
import { ForceLine, Price, ShipPicker } from "./parts";
import { PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

/** Twelve ships in three shapes: a wall, a swarm and an open ring. */
const SHAPES: Record<Formation, [number, number][]> = {
  wall: [4, 12, 20, 28, 36, 44].flatMap((y): [number, number][] => [[24, y], [34, y]]),
  swarm: [[12, 24], [18, 14], [20, 34], [26, 22], [28, 8], [30, 40], [34, 28], [36, 16], [42, 34], [44, 22], [40, 8], [24, 30]],
  open: Array.from({ length: 10 }, (_, i): [number, number] => [29 + 21 * Math.cos((i * Math.PI) / 5), 24 + 20 * Math.sin((i * Math.PI) / 5)]),
};
export function FormationArt({ kind }: { kind: Formation | null }) {
  return (
    <svg className="formation" viewBox="0 0 58 48" width="58" height="48" aria-hidden>
      {kind ? SHAPES[kind].map(([x, y], i) => <path key={i} d={`M${x + 4} ${y - 3}l-7 3l7 3z`} fill={PEOPLE_COLOR.remnant} />) : <text x="29" y="33" textAnchor="middle">?</text>}
    </svg>
  );
}

/** One line of the comparison: the same question for all three approaches. */
export interface CompareRow { label: string; cells: ReactNode[] }
const oddsTone = (x: number) => (x >= 0.8 ? "teal" : x >= 0.4 ? "gold" : "danger-text");
export const oddsCell = (x: number | undefined) => (x === undefined ? "?" : <b className={oddsTone(x)}>{Math.round(x * 100)}%</b>);
export const lossCell = (f: Forecast | null) => (!f ? "?" : f.loss[1] === 0 ? "none" : f.loss[0] === f.loss[1] ? f.loss[0] : `${f.loss[0]}–${f.loss[1]}`);

const stateOf = (c: Captain, now: number) => (c.held ? "held" : c.hurtUntil && c.hurtUntil > now ? "hurt" : undefined);

/** How to attack and who leads. The three approaches stand side by side with what each one gives and costs. `fight` is off when nobody will be there. */
export function LeadPicker({ value, onChange, formation, unknown, fight = true, where = "world", rows = [] }: { value: Lead; onChange: (v: Lead) => void; formation: Formation | null; /** how to find out how they stand */ unknown: string; fight?: boolean; where?: "world" | "raid" | "ring"; rows?: CompareRow[] }) {
  const g = useFrontier(), s = g.save, captains = s.captains ?? [], d = formation && FORMATIONS[formation], said = d && (where === "world" ? d : d[where]), picked = value.approach && approachDef(value.approach);
  return (
    <div className="lead">
      {fight && <>
        <div className="lead-h"><FormationArt kind={formation} />{d && said ? <span><b>They stand as {formation === "open" ? "an open ring" : `a ${formation}`}</b><span><b className="teal">+</b> {said.good}</span><span><b className="gold">−</b> {said.bad}</span></span> : <span><b>You don&apos;t know how they stand</b><span className="muted">{unknown} Until then this is an average.</span></span>}</div>
        <div className="compare" role="radiogroup" aria-label="How do you attack?" style={{ gridTemplateRows: `repeat(${rows.length + 1}, auto)` }}>
          <div className="compare-l" aria-hidden><span />{rows.map((r) => <span key={r.label}>{r.label}</span>)}</div>
          {APPROACHES.map((a, i) => (
            <button key={a.id} type="button" role="radio" aria-checked={value.approach === a.id} onClick={() => onChange({ ...value, approach: a.id })}>
              <b>{a.name}</b>{rows.map((r) => <span key={r.label}><span className="sr-only">{r.label}: </span>{r.cells[i]}</span>)}
            </button>
          ))}
        </div>
        <p className="muted compare-t">{picked ? picked.text : "Pick how you attack. Each way gives something and costs something."}</p>
        <label className="check burn"><input type="checkbox" checked={!!value.retreat} onChange={(e) => onChange({ ...value, retreat: e.target.checked || undefined })} /><span>Turn back at {Math.round(RETREAT_AT * 100)}% losses<span className="muted"> Saves ships when it goes badly, but sometimes gives up a fight you would have won.</span></span></label>
      </>}
      {captains.length > 0 && (
        <div className="crew-box"><b>Who leads</b><div className="crew-pick" role="group" aria-label="Captain">
          <button type="button" aria-pressed={!value.captain} onClick={() => onChange({ ...value, captain: undefined })}><span className="face nobody" aria-hidden>–</span><b>Nobody</b></button>
          {captains.map((c) => { const why = captainBlocked(s, c, g.now); return (
            <button key={c.id} type="button" aria-pressed={value.captain === c.id} disabled={!!why} title={c.traits.map((t) => `${TRAITS[t].name}. ${TRAITS[t].text}`).join(" ") || undefined} onClick={() => onChange({ ...value, captain: c.id })}>
              <Face name={c.name} size={56} state={stateOf(c, g.now)} /><b>{c.name.split(" ")[0]}</b>
              <span className="muted">{why ?? c.traits.map((t) => TRAITS[t].name.toLowerCase()).join(", ")}</span>
            </button>
          ); })}
        </div></div>
      )}
    </div>
  );
}

/** Who leads this fleet and how it attacks, in one line. */
export function LeadLine({ f }: { f: F.Fleet }) {
  const c = captainOf(useFrontier().save, f.captain), t = f.approach && approachDef(f.approach);
  if (!c && !t) return null;
  return <div className="muted lead-line">{c && <Face name={c.name} size={26} />}{c ? `Led by ${c.name}` : ""}{c && t ? ". " : ""}{t ? `${t.name}${f.retreat ? `, back at ${Math.round(RETREAT_AT * 100)}% losses` : ""}` : ""}</div>;
}

export function CaptainsPanel() {
  const g = useFrontier(), s = g.save, list = s.captains ?? [];
  if (!list.length) return null;
  return (
    <Panel title="Your captains" meta={`${list.length} of ${MAX_CAPTAINS}`} className="span2">
      <div className="captains">
        {list.map((c) => {
          const out = leads(s, c.id), hurt = c.hurtUntil && c.hurtUntil > g.now;
          return (
            <article key={c.id}>
              <div className="who"><Face name={c.name} size={104} state={stateOf(c, g.now)} /><div>
              <header><b>{c.name}</b>{c.held ? <span className="danger-text">captured</span> : hurt ? <span className="gold">wounded</span> : out ? <span className="blue-text">out</span> : <span className="teal">ready</span>}</header>
              <p className="muted">{c.past}</p>
              </div></div>
              {c.traits.map((t) => <p key={t}><b className="teal">{TRAITS[t].name}.</b> {TRAITS[t].text}</p>)}
              {(() => { const next = TRAIT_IDS.filter((t) => !c.traits.includes(t) && c.deeds[TRAITS[t].from]).map((t) => ({ t, n: c.deeds[TRAITS[t].from]! })).sort((a, b) => b.n / TRAITS[b.t].after - a.n / TRAITS[a.t].after)[0]; return next && c.traits.length < 3 ? <p className="muted">On the way to {TRAITS[next.t].name}: {next.n} of {TRAITS[next.t].after} {TRAITS[next.t].how}.</p> : !c.traits.length ? <p className="muted">Learns from what you let them do.</p> : null; })()}
              {hurt && !c.held && <p>Back in <Countdown endsAt={c.hurtUntil!} now={g.now} />.</p>}
              {c.held && <><p>Held on {planetAt(s.seed, c.held.coord)!.name}. Win there to free them, or wait <Countdown endsAt={c.held.until} now={g.now} />.</p><button className="btn sm" onClick={() => (c.held!.coord === BASTION ? g.setView("command") : g.setTarget(c.held!.coord))}>Show me</button></>}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

/** What they would go for if they came now. Change that, and they change their mind. */
function aim(s: F.FSave, id: GeneralId) {
  const w = wants(s, id, activeColonies(s));
  return w.coord ? `${planetAt(s.seed, w.coord)!.name}: ${w.why}.` : id === "thief" ? `${s.homeName}: ${w.why}.` : "Nothing of yours yet.";
}
/** On a planet: a general stands there, or will. */
export function LordHere({ coord }: { coord: string }) {
  const g = useFrontier(), s = g.save, on = lordOn(s, coord), to = lordTo(s, coord), id = on ?? to;
  if (!id) return null;
  const d = generalDef(id), l = s.world!.lords![id]!, n = lordForce(s, id, g.now);
  return (
    <div className="general-line lord"><Face name={d.name} size={48} /><p><b>{d.name} {on ? "is here" : "is on the way here"}.</b> {on ? <>About {n} extra drones, and they leave in <Countdown endsAt={l.leavesAt} now={g.now} />. Beat them here and nobody raids you in their name for 4 days. Or wait: part of the garrison leaves with them.</> : <>There in <Countdown endsAt={l.arrivesAt} now={g.now} />, with about {n} extra drones. Be earlier, or stay away.</>}</p></div>
  );
}

export function GeneralsPanel() {
  const g = useFrontier(), s = { ...g.save, stock: g.stock, levels: g.levels }, met = GENERALS.filter((x) => s.generals?.[x.id]);
  if (!met.length) return null;
  return (
    <Panel title="Their generals" meta={`${met.length} of ${GENERALS.length} met`} className="generals">
      <div className="captains">
        {met.map((d) => {
          const x = generalState(s, d.id), more = Math.min(MAX_GRUDGE, x.beaten) * GRUDGE;
          return (
            <article key={d.id}>
              <div className="who"><Face name={d.name} size={104} /><div><b>{d.name}</b><div className="gold" style={{ fontSize: 13 }}>{d.nick}</div><div className="muted" style={{ fontSize: 12 }}>You beat them {x.beaten}×, they beat you {x.won}×</div></div></div>
              <p>{d.style}</p>
              {s.world?.lords?.[d.id] && <p><b>Where.</b> {whereabouts(s, d.id).text}</p>}
              <p><b>After.</b> {aim(s, d.id)}</p>
              <p className="muted">{d.does}{more ? `, and ${Math.round(more * 100)}% stronger since you beat them` : ""}.</p>
              {x.insight >= KNOWN_AT ? <p><b className="teal">Weak spot.</b> {d.weak}</p> : <p className="gold">Weak spot unknown. {x.insight ? "One more encounter will show it," : "Two encounters will show it,"} or an activity scan of a world where they gather or left from.</p>}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}
/** Next to a raid or a plan: whose work it is. */
export function GeneralLine({ id }: { id?: GeneralId }) {
  const s = useFrontier().save;
  if (!id) return null;
  const d = generalDef(id);
  return <div className="general-line"><Face name={d.name} size={48} /><p><b>{d.name}, {d.nick}.</b> {knowsWeakness(s, id) ? <span className="teal">{d.weak}</span> : <span className="muted">{d.style}</span>}</p></div>;
}

/** Send a fleet to a strange signal. */
export function Explore({ system, onDone }: { system: number; onDone: () => void }) {
  const g = useFrontier(), s = { ...g.save, stock: g.stock, levels: g.levels };
  const [send, setSend] = useState<Record<ShipId, number>>(F.fleetSet({})), [lead, setLead] = useState<Lead>({});
  const why = exploreBlocked(s, system), coord = coordOf(system, 1), fuel = F.fleetFuel(s, coord, send), n = F.shipCount(send);
  return (
    <>
      <p style={{ margin: "0 0 10px", fontSize: 15 }}>{HINT[findIn(s.seed, system)]}</p>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 14px" }}>Nobody knows what it is until somebody goes there. It can be a gift or a trap, so send ships that can take a hit. A lander can come in handy.</p>
      {why ? <p className="gold" style={{ fontSize: 13 }}>{why}</p> : SHIP_IDS.every((k) => !s.ships[k]) ? <p className="muted" style={{ fontSize: 13 }}>No ships at home. Build some at the Shipyard.</p> : <>
        <ShipPicker value={send} onChange={setSend} max={s.ships} />
        <div style={{ marginTop: 12 }}><LeadPicker value={lead} onChange={setLead} formation={null} unknown="" fight={false} /></div>
        <div className="act-row"><span><Price cost={fuel} /> <span className="muted mono" style={{ fontSize: 12 }}>{duration(F.flightMinutes(s, coord, send, false, lead.captain) * 60_000)} each way</span></span>
          <button className="btn primary" disabled={!n || !g.canAfford(fuel)} onClick={() => { if (g.run((sv, t) => explore(sv, system, send, t, lead.captain), "Your fleet is going to take a look.")) onDone(); }}>Go and look</button></div>
      </>}
    </>
  );
}

/** What each find looks like from the bridge. */
function FindArt({ kind }: { kind: ReturnType<typeof findIn> }) {
  return (
    <svg className="find-art" viewBox="0 0 360 130" aria-hidden>
      <defs><linearGradient id="fa" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2b2152" /><stop offset="1" stopColor="#0c0920" /></linearGradient><radialGradient id="fg"><stop offset="0" stopColor="#ffdf9e" stopOpacity=".8" /><stop offset="1" stopColor="#ffdf9e" stopOpacity="0" /></radialGradient></defs>
      <rect width="360" height="130" rx="10" fill="url(#fa)" />
      {Array.from({ length: 46 }, (_, i) => <circle key={i} cx={(i * 83) % 360} cy={(i * 47) % 130} r={i % 4 ? 0.8 : 1.4} fill="#fff" opacity=".55" />)}
      {kind === "wreck" && <g transform="rotate(-9 180 65)"><path d="M58 74L88 48H232L246 60L238 66L252 76L240 88H96Z" fill="#3c3a5e" stroke="#8e8ab8" strokeWidth="1.5" /><path d="M262 58L292 50L318 68L286 84L258 80L268 70Z" fill="#34325a" stroke="#8e8ab8" strokeWidth="1.5" />{[104, 122, 140, 158, 176, 194, 212].map((x, i) => <rect key={x} x={x} y="60" width="9" height="6" fill={i === 4 ? "#ffd98a" : "#17152e"} className={i === 4 ? "twinkle" : undefined} />)}<path d="M112 88l10-14h40l8 14" fill="#17152e" /><circle cx="254" cy="44" r="2" fill="#8e8ab8" /><circle cx="250" cy="96" r="3" fill="#8e8ab8" /></g>}
      {kind === "ambush" && <><path d="M150 40l36-14 38 22 4 36-32 24-42-10-14-30z" fill="#38304f" stroke="#7d749f" strokeWidth="1.5" /><path d="M188 26V8M180 14h16" stroke="#ff8e7a" strokeWidth="2.5" /><circle cx="188" cy="8" r="4" fill="#ff8e7a" className="twinkle" />{[[70, 40], [96, 78], [58, 100], [270, 34], [296, 74], [262, 104]].map(([x, y], i) => <path key={i} d={`M${x} ${y - 7}l9 7-9 7-9-7z`} fill="#6d2430" stroke="#ff6a52" strokeWidth="1.5" />)}</>}
      {kind === "station" && <><circle cx="180" cy="66" r="70" fill="url(#fg)" opacity=".5" /><circle cx="180" cy="66" r="44" fill="none" stroke="#a9a4d4" strokeWidth="7" /><path d="M136 66H224M180 22V110" stroke="#a9a4d4" strokeWidth="4" /><circle cx="180" cy="66" r="13" fill="#ffd98a" className="twinkle" /><path d="M224 40l34-20M252 12a16 16 0 0 1 14 20" stroke="#a9a4d4" strokeWidth="3" fill="none" /></>}
      {kind === "people" && <><circle cx="180" cy="70" r="50" fill="#3a355c" /><path d="M156 32A50 50 0 0 0 146 106 60 60 0 0 1 156 32Z" fill="#544d80" /><circle cx="205" cy="54" r="9" fill="#2a2647" /><circle cx="170" cy="98" r="6" fill="#2a2647" />{[[176, 62], [184, 66], [190, 60], [181, 74], [194, 72], [172, 72], [188, 80], [199, 82]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.1" fill="#ffd98a" className={i % 3 ? undefined : "twinkle"} />)}<circle cx="185" cy="70" r="32" fill="url(#fg)" opacity=".6" /></>}
    </svg>
  );
}

export function FindCard({ f }: { f: F.Fleet }) {
  const g = useFrontier(), s = { ...g.save, stock: g.stock }, kind = findIn(s.seed, f.find!), options = findOptions(s, f, g.now);
  return (
    <Panel title={FIND_TITLE[kind]} meta={nameOfSystem(s, f.find!)} className="span2 event-card">
      <FindArt kind={kind} />
      <p style={{ margin: "12px 0", fontSize: 14 }}>{FIND_TEXT[kind]}</p>
      <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>Your fleet: <ForceLine force={f.ships} /></p>
      <div className="choices">
        {options.map((o, i) => (
          <button key={o.label} className="choice" disabled={!!o.why} onClick={() => g.run((sv, t) => answerFind(sv, f.id, i, t), "Decided. The log tells you what came of it.")}>
            <b>{o.label}</b><span className="muted">{o.text}</span>{o.why && <span className="gold" style={{ fontSize: 12 }}>{o.why}</span>}
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>Without an answer it becomes: {options.at(-1)!.label.toLowerCase()}, in <Countdown endsAt={findUntil(f)} now={g.now} />.</p>
    </Panel>
  );
}
