"use client";

// A battle played back from its report, round by round (Plan 5, 6.4). Skippable, and it changes nothing.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Force } from "@/game/frontier/combat";
import { UNITS, type UnitId } from "@/game/frontier/config";
import type { Report } from "@/game/frontier/engine";
import { factionAt } from "@/game/frontier/factions";
import { rand } from "@/game/rand";
import { IconClose } from "../icons";
import { usePhone } from "../ui";
import { PEOPLE_COLOR, ShipShape, type People } from "./ships";
import { useFrontier } from "./state";

const FIRE_MS = 1300, FALL_MS = 1100;
const kinds = (f: Force) => (Object.keys(f) as UnitId[]).filter((k) => (f[k] ?? 0) > 0);
const minus = (f: Force, gone: Force): Force => Object.fromEntries(kinds(f).map((k) => [k, (f[k] ?? 0) - (gone[k] ?? 0)]));
export const canReplay = (r: Report) => !!r.sides && !!r.rounds?.length;

interface Placed { unit: UnitId; x: number; y: number; alive: boolean; dying: boolean }
/** Ships in columns, front line first. One drawn ship stands for `per` real ones. */
function lineUp(start: Force, before: Force, after: Force, per: number, w: number, h: number): Placed[] {
  const out: Placed[] = [];
  kinds(start).forEach((unit, col, all) => {
    const n = Math.ceil((start[unit] ?? 0) / per), was = Math.ceil((before[unit] ?? 0) / per), is = Math.ceil((after[unit] ?? 0) / per);
    const rows = Math.min(n, Math.floor((h - 60) / 26)), x0 = w * 0.36 - col * Math.min(46, (w * 0.32) / Math.max(1, all.length - 1 || 1));
    for (let i = 0; i < n; i++) out.push({ unit, x: x0 - Math.floor(i / rows) * 15, y: h / 2 + ((i % rows) - (rows - 1) / 2) * 26 + (Math.floor(i / rows) % 2) * 9, alive: i < is, dying: i >= is && i < was });
  });
  return out;
}

export function Replay({ report: r, onClose }: { report: Report; onClose: () => void }) {
  const g = useFrontier();
  const phone = usePhone();
  const rounds = r.rounds!, sides = r.sides!, last = rounds.length * 2 + 1;
  // Step 0 is the line-up, then every round has a volley and its losses, then the outcome.
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= last) return;
    const id = setTimeout(() => setStep(step + 1), step === 0 ? 900 : step % 2 ? FIRE_MS : FALL_MS);
    return () => clearTimeout(id);
  }, [step, last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const attacking = sides.you === "attacker";
  const lostIn = (i: number, me: boolean) => (me === attacking ? rounds[i].attackerLost : rounds[i].defenderLost);
  const forces = (me: boolean) => {
    const start = me === attacking ? sides.attacker : sides.defender;
    const done = Math.floor(step / 2);
    let before = start;
    for (let i = 0; i < Math.min(done, rounds.length) - (step % 2 ? 0 : 1); i++) before = minus(before, lostIn(i, me));
    const falling = step % 2 === 0 && done >= 1;
    return { start, before, after: falling ? minus(before, lostIn(done - 1, me)) : before };
  };
  const mine = forces(true), theirs = forces(false);
  const w = phone ? 380 : 720, h = phone ? 300 : 340;
  const per = Math.max(1, Math.ceil(Math.max(...[mine.start, theirs.start].flatMap((f) => kinds(f).map((k) => f[k] ?? 0))) / (phone ? 12 : 20)));
  const you = g.save.race, foe: People = (r.coord && factionAt(g.save, r.coord)) || "remnant";
  const left = lineUp(mine.start, mine.before, mine.after, per, w, h), right = lineUp(theirs.start, theirs.before, theirs.after, per, w, h).map((s) => ({ ...s, x: w - s.x }));
  const firing = step % 2 === 1 && step < last, round = Math.min(rounds.length, Math.ceil(step / 2)), over = step >= last;
  const shots = (from: Placed[], to: Placed[], color: string, seed: number) => {
    const guns = from.filter((s) => s.alive && UNITS[s.unit].attack > 0), targets = to.filter((s) => s.alive);
    if (!targets.length) return null;
    return guns.slice(0, 26).map((s, i) => { const t = targets[Math.floor(rand(seed + i * 7 + step) * targets.length)]; return <path key={i} d={`M${s.x} ${s.y}L${t.x} ${t.y}`} stroke={color} className="shot" style={{ animationDelay: `${(rand(seed + i) * 0.7).toFixed(2)}s` }} />; });
  };
  const draw = (list: Placed[], people: People, flip: boolean) => list.map((s, i) => (s.alive || s.dying) && (
    <g key={i} transform={`translate(${s.x.toFixed(0)} ${s.y.toFixed(0)})`}>
      <g className={s.dying ? "falls" : undefined}><g transform={flip ? "scale(-.85 .85)" : "scale(.85)"}><ShipShape unit={s.unit} people={people} /></g></g>
      {s.dying && <circle r="13" fill="#ffd98a" className="blast" />}
    </g>
  ));
  const count = (f: Force) => kinds(f).map((k) => `${f[k]} ${UNITS[k].name.toLowerCase()}${f[k] === 1 ? "" : "s"}`).join(", ") || "none left";
  return (
    <div className="over" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="panel replay" role="dialog" aria-modal aria-label={r.title}>
        <header className="sheet-h"><h2>{r.title}</h2><span className="mono muted">{over ? "outcome" : step === 0 ? "contact" : `round ${round} of ${rounds.length}`}</span><button className="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button></header>
        <svg viewBox={`0 0 ${w} ${h}`} aria-hidden>
          <defs>
            <radialGradient id="rp-a"><stop offset="0" stopColor={PEOPLE_COLOR[you]} stopOpacity=".5" /><stop offset="1" stopColor={PEOPLE_COLOR[you]} stopOpacity="0" /></radialGradient>
            <radialGradient id="rp-b"><stop offset="0" stopColor={PEOPLE_COLOR[foe]} stopOpacity=".5" /><stop offset="1" stopColor={PEOPLE_COLOR[foe]} stopOpacity="0" /></radialGradient>
          </defs>
          <rect width={w} height={h} fill="#0c0920" />
          <circle cx={w * 0.12} cy={h / 2} r={h * 0.85} fill="url(#rp-a)" /><circle cx={w * 0.88} cy={h / 2} r={h * 0.85} fill="url(#rp-b)" />
          {Array.from({ length: 70 }, (_, i) => <circle key={i} cx={(rand(i * 3 + 9) * w).toFixed(0)} cy={(rand(i * 3 + 10) * h).toFixed(0)} r={i % 3 ? 0.7 : 1.2} fill="#fff" opacity=".5" />)}
          {firing && <g key={step} strokeWidth="1.8" strokeLinecap="round">{shots(left, right, PEOPLE_COLOR[you], 11)}{shots(right, left, "#ffb08a", 97)}</g>}
          <g key={`f${step}`}>{draw(left, you, false)}{draw(right, foe, true)}</g>
          {over && <text x={w / 2} y="36" className="verdict" fill={r.won === false ? PEOPLE_COLOR.remnant : "#7fe8cf"}>{r.won === false ? "They held the field" : "You held the field"}</text>}
        </svg>
        <div className="replay-count"><span><b>You</b> {count(mine.after)}</span><span><b>Remnant</b> {count(theirs.after)}</span></div>
        {per > 1 && <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>One ship on screen stands for {per}.</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {over ? <button className="btn" onClick={() => setStep(0)}>Play again</button> : <button className="btn" onClick={() => setStep(last)}>Skip to the outcome</button>}
          <button className="btn primary" style={{ marginLeft: "auto" }} onClick={onClose}>Close</button>
        </div>
      </section>
    </div>
  );
}

/** Opens the replay, if this report has one. */
export function WatchButton({ report }: { report?: Report }) {
  const [open, setOpen] = useState(false);
  if (!report || !canReplay(report)) return null;
  return <>
    <button className="btn sm" style={{ justifySelf: "start", marginBottom: 8 }} onClick={() => setOpen(true)}>Watch the battle</button>
    {/* On the page itself: a panel would keep it inside its own box. */}
    {open && createPortal(<Replay report={report} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
