"use client";

// The battle film (Plan 6, 6.3): twenty seconds with whole fleets, impacts, and the moment that decided it. Everything
// comes from the report (game/frontier/film.ts), every frame follows from the clock, and it changes nothing.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { total, type Force } from "@/game/frontier/combat";
import { UNITS, type UnitId } from "@/game/frontier/config";
import type { Report } from "@/game/frontier/engine";
import { factionAt } from "@/game/frontier/factions";
import { FILM_S, beats, gunFor, lastWord, scenes, turnText, turningPoint, without } from "@/game/frontier/film";
import { planetAt } from "@/game/frontier/sector";
import { rand } from "@/game/rand";
import { lookFor } from "../art";
import { IconClose } from "../icons";
import { usePhone } from "../ui";
import { PEOPLE_COLOR, ShipShape, peopleName, type People } from "./ships";
import { useFrontier } from "./state";

const kinds = (f: Force) => (Object.keys(f) as UnitId[]).filter((k) => (f[k] ?? 0) > 0);
export const canReplay = (r: Report) => !!r.sides && !!r.rounds?.length;

interface Ship { unit: UnitId; x: number; y: number; dies: number; phase: number }
interface Shot { from: Ship; to: Ship; at: number; mine: boolean; kill: boolean }
interface Film { left: Ship[]; right: Ship[]; shots: Shot[]; per: number; size: number; turnAt: number }
const FLY_S = 0.42, MOST = 130;

/** Lines the fleets up and decides who falls when, and to whose shot. */
function direct(r: Report, w: number, h: number, phone: boolean): Film {
  const list = beats(r), plan = scenes(r), turn = turningPoint(r), first = list[0], most = Math.max(total(first.mine), total(first.theirs)), per = Math.max(1, Math.ceil(most / (phone ? 70 : MOST)));
  const drawn = most / per, size = (drawn <= 8 ? 2.1 : drawn <= 18 ? 1.6 : drawn <= 40 ? 1.15 : drawn <= 75 ? 0.85 : 0.64) * (phone ? 0.78 : 1), seed = Math.round(r.at / 1000) % 100_000;
  const turnAt = plan[turn + 1].from + (plan[turn + 1].to - plan[turn + 1].from) * 0.62;
  const line = (start: Force, losses: Force[], flip: boolean): Ship[] => {
    const out: Ship[] = [], count = kinds(start).reduce((a, k) => a + Math.ceil(start[k]! / per), 0), rows = Math.max(1, Math.min(Math.floor((h - 60) / (30 * size)), Math.ceil(Math.sqrt(count * 2.4)))), deep = Math.ceil(count / rows);
    const gap = Math.min(46 * size, (w * 0.36) / Math.max(1, deep - 1 || 1));
    let i = 0;
    for (const unit of kinds(start)) {
      let left = start[unit]!, alive = Math.ceil(left / per);
      const mine: Ship[] = Array.from({ length: alive }, () => {
        const col = Math.floor(i / rows), inCol = Math.min(rows, count - col * rows), row = (i % rows) - (inCol - 1) / 2, n = i++;
        const x = w * 0.39 - col * gap - Math.abs(row) * 7 * size + rand(seed + n * 5) * 5, y = h / 2 + row * 30 * size + (col % 2) * 9 * size + (rand(seed + n * 7) - 0.5) * 6;
        return { unit, x: flip ? w - x : x, y, dies: Infinity, phase: rand(seed + n * 11) * 6.28 };
      });
      losses.forEach((l, round) => {
        left -= l[unit] ?? 0;
        const now = Math.ceil(left / per), s = plan[round + 1], len = s.to - s.from;
        while (alive > now) {
          const q = rand(seed + round * 71 + alive * 13 + (flip ? 5 : 0)), living = mine.filter((m) => m.dies === Infinity), pick = living[Math.floor(rand(seed + alive * 29 + round) * living.length)];
          // In the round that decided it, most of them go down together.
          pick.dies = round === turn && q > 0.35 ? turnAt + (q - 0.35) * 0.9 : s.from + len * (0.18 + 0.72 * q);
          alive--;
        }
      });
      out.push(...mine);
    }
    return out;
  };
  const left = line(first.mine, list.map((b) => b.myLoss), false), right = line(first.theirs, list.map((b) => b.theirLoss), true);
  for (const s of plan) if (s.kind === "round") lastWord(left, right, s.from, s.to, s.round === turn ? turnAt : undefined);
  const shots: Shot[] = [];
  const fire = (from: Ship[], to: Ship[], mine: boolean) => {
    const guns = from.filter((s) => UNITS[s.unit].attack > 0);
    if (!guns.length) return;
    to.forEach((t, i) => {
      if (t.dies === Infinity) return;
      const g = gunFor(from, t.dies, FLY_S, rand(seed + i * 37 + (mine ? 1 : 2)));
      if (g) shots.push({ from: g, to: t, at: t.dies - FLY_S, mine, kill: true });
    });
    for (const s of plan) if (s.kind === "round") {
      const n = Math.min(110, Math.max(34, guns.length * 4));
      for (let i = 0; i < n; i++) {
        const at = s.from + (s.to - s.from) * rand(seed + i * 19 + s.round * 101 + (mine ? 7 : 8)), up = guns.filter((g) => g.dies > at + FLY_S), goal = to.filter((t) => t.dies > at + FLY_S);
        if (up.length && goal.length) shots.push({ from: up[Math.floor(rand(seed + i * 23 + s.round) * up.length)], to: goal[Math.floor(rand(seed + i * 31 + s.round) * goal.length)], at, mine, kill: false });
      }
    }
  };
  fire(left, right, true); fire(right, left, false);
  return { left, right, shots, per, size, turnAt };
}

const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

export function Replay({ report: r, onClose }: { report: Report; onClose: () => void }) {
  const g = useFrontier(), phone = usePhone(), w = phone ? 390 : 860, h = phone ? 400 : 440;
  const you = g.save.race, foe: People = (r.coord && factionAt(g.save, r.coord)) || "remnant", won = r.won !== false;
  const film = useMemo(() => direct(r, w, h, phone), [r, w, h, phone]), plan = useMemo(() => scenes(r), [r]), list = useMemo(() => beats(r), [r]);
  const still = g.calm || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const canvas = useRef<HTMLCanvasElement>(null), art = useRef<HTMLDivElement>(null), clock = useRef(still ? FILM_S : 0);
  const [t, setT] = useState(still ? FILM_S : 0), [playing, setPlaying] = useState(!still);
  const units = [...new Set([...kinds(list[0].mine).map((u) => `${u}:${you}`), ...kinds(list[0].theirs).map((u) => `${u}:${foe}`)])].join();
  const planet = r.coord ? lookFor(planetAt(g.save.seed, r.coord)?.kind ?? "rocky") : null, sky = planet?.light, ground = planet?.dark;

  useEffect(() => {
    const el = canvas.current!, dpr = Math.min(2, devicePixelRatio || 1), c = el.getContext("2d")!;
    el.width = w * dpr; el.height = h * dpr;
    // Every ship as a picture, once.
    const pics = new Map<string, HTMLCanvasElement>();
    art.current!.querySelectorAll("svg").forEach((x) => { const i = new Image(); i.onload = () => { const p = document.createElement("canvas"); p.width = 264; p.height = 163; p.getContext("2d")!.drawImage(i, 0, 0, 264, 163); pics.set(x.dataset.key!, p); paint(clock.current); }; i.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(x))}`; });
    // What never moves, once.
    const back = document.createElement("canvas");
    back.width = el.width; back.height = el.height;
    const b = back.getContext("2d")!;
    b.scale(dpr, dpr);
    b.fillStyle = "#07061a"; b.fillRect(0, 0, w, h);
    const glow = (x: number, y: number, q: number, color: string, a: number) => { const z = b.createRadialGradient(x, y, 0, x, y, q); z.addColorStop(0, color); z.addColorStop(1, "transparent"); b.globalAlpha = a; b.fillStyle = z; b.fillRect(0, 0, w, h); b.globalAlpha = 1; };
    glow(w * 0.05, h * 0.55, h, PEOPLE_COLOR[you], 0.28); glow(w * 0.95, h * 0.4, h, PEOPLE_COLOR[foe], 0.32); glow(w * 0.5, h, h * 0.8, "#5b3fd0", 0.25);
    for (let i = 0; i < 160; i++) { b.globalAlpha = 0.25 + rand(i * 3) * 0.6; b.fillStyle = "#fff"; b.beginPath(); b.arc(rand(i * 3 + 9) * w, rand(i * 3 + 10) * h, i % 9 ? 0.7 : 1.4, 0, 7); b.fill(); }
    b.globalAlpha = 1;
    if (sky && ground) { const z = b.createRadialGradient(w * 0.9, h * 0.82, 10, w * 0.98, h * 1.12, h * 0.6); z.addColorStop(0, sky); z.addColorStop(1, ground); b.globalAlpha = 0.55; b.fillStyle = z; b.beginPath(); b.arc(w * 0.98, h * 1.12, h * 0.52, 0, 7); b.fill(); b.globalAlpha = 1; }

    const { left, right, shots, size, turnAt } = film, endAt = plan.at(-1)!.from;
    const where = (s: Ship, mine: boolean, at: number): [number, number] => {
      const dir = mine ? 1 : -1, come = (1 - ease(at / 2.6)) * w * 0.55 * -dir, on = ease((at - endAt) / 2.6) * (mine === won ? w * 0.1 * dir : -w * 0.3 * dir);
      return [s.x + come + (s.unit === "turret" && !mine ? 0 : on) + Math.sin(at * 1.3 + s.phase) * 2.4, s.y + Math.cos(at * 1.7 + s.phase) * 2.4];
    };
    function paint(at: number) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.drawImage(back, 0, 0, w, h);
      const near = at - turnAt, shake = near > 0 && near < 0.7 ? (0.7 - near) * 9 : 0;
      c.translate(Math.sin(at * 61) * shake, Math.cos(at * 53) * shake);
      for (const mine of [true, false]) for (const s of mine ? left : right) {
        if (at > s.dies) continue;
        const [x, y] = where(s, mine, at), pic = pics.get(`${s.unit}:${mine ? you : foe}`), k = size * (UNITS[s.unit].hull > 20 ? 1.15 : 1);
        if (!pic) continue;
        c.save();
        c.translate(x, y);
        if (!mine) c.scale(-1, 1);
        // Whoever lost and still flies fades out at the end.
        c.globalAlpha = at > endAt && mine !== won ? Math.max(0.15, 1 - (at - endAt) / 2.4) : 1;
        c.drawImage(pic, -22 * k, -13.6 * k, 44 * k, 27.2 * k);
        c.restore();
      }
      c.lineCap = "round";
      c.globalCompositeOperation = "lighter";
      for (const s of shots) {
        const q = (at - s.at) / FLY_S;
        if (q < 0 || q > 1.7) continue;
        const [x0, y0] = where(s.from, s.mine, s.at), [x1, y1] = where(s.to, !s.mine, s.at + FLY_S), color = s.mine ? "#ffe2a0" : "#ff8a66";
        if (q <= 1) {
          const a = Math.max(0, q - 0.16);
          c.strokeStyle = color; c.lineWidth = (s.kill ? 7 : 5) * Math.min(1.3, size); c.globalAlpha = 0.28;
          c.beginPath(); c.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a); c.lineTo(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); c.stroke();
          c.lineWidth = s.kill ? 2.8 : 1.8; c.globalAlpha = 1;
          c.beginPath(); c.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a); c.lineTo(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); c.stroke();
        } else if (!s.kill) {
          // It holds: a spark on the hull.
          const z = (q - 1) / 0.7;
          c.globalAlpha = 1 - z; c.strokeStyle = s.mine ? "#ffb59f" : "#a9e6ff"; c.lineWidth = 1.4;
          c.beginPath(); c.arc(x1, y1, 5 + z * 11 * size, 0, 7); c.stroke();
        }
      }
      for (const mine of [true, false]) for (const s of mine ? left : right) {
        const age = at - s.dies;
        if (age < 0 || age > 1.5) continue;
        const [x, y] = where(s, mine, s.dies), z = age / 1.5, big = 24 * size;
        if (age < 0.5) { const f = c.createRadialGradient(x, y, 0, x, y, big * (0.4 + age * 2)); f.addColorStop(0, "#fff"); f.addColorStop(0.35, "#ffd98a"); f.addColorStop(1, "transparent"); c.globalAlpha = 1 - age * 2; c.fillStyle = f; c.beginPath(); c.arc(x, y, big * (0.4 + age * 2), 0, 7); c.fill(); }
        c.globalAlpha = 1 - z; c.fillStyle = "#ffb35c";
        for (let i = 0; i < 7; i++) { const turnBy = s.phase + i * 0.9, far = big * (0.3 + rand(i * 7 + s.y) * 1.5) * ease(z * 1.4); c.fillRect(x + Math.cos(turnBy) * far, y + Math.sin(turnBy) * far, 2.4 * size, 2.4 * size); }
      }
      c.globalCompositeOperation = "source-over";
      if (near > 0 && near < 0.45) { c.globalAlpha = (0.45 - near) * 0.7; c.fillStyle = won ? "#fff3d6" : "#ff6a52"; c.fillRect(-20, -20, w + 40, h + 40); }
      c.globalAlpha = 1;
    }
    let id = 0, was = performance.now(), told = -1;
    const tick = (now: number) => {
      clock.current = Math.min(FILM_S, clock.current + Math.min(0.25, (now - was) / 1000));
      was = now;
      paint(clock.current);
      // The page around the picture needs no more than a few updates a second.
      if (Math.floor(clock.current * 5) !== told) { told = Math.floor(clock.current * 5); setT(clock.current); }
      if (clock.current < FILM_S) id = requestAnimationFrame(tick); else { setT(FILM_S); setPlaying(false); }
    };
    if (playing) id = requestAnimationFrame(tick); else paint(clock.current);
    const seek = () => paint(clock.current);
    el.addEventListener("seek", seek);
    return () => { cancelAnimationFrame(id); el.removeEventListener("seek", seek); };
  }, [playing, film, plan, w, h, you, foe, won, sky, ground, units]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const go = (x: number) => { clock.current = x; setT(x); canvas.current?.dispatchEvent(new Event("seek")); };
  const scene = plan.findLast((x) => t >= x.from) ?? plan[0], over = scene.kind === "end", turned = t >= film.turnAt && t < film.turnAt + 3.2;
  const beat = list[Math.max(0, Math.min(list.length - 1, scene.round))], done = over || (scene.kind === "round" && t > scene.from + (scene.to - scene.from) * 0.85);
  // Ship for ship what you see; when one stands for more, the count goes by round.
  const flying = (ships: Ship[]): Force => ships.reduce<Force>((f, s) => (s.dies > t ? { ...f, [s.unit]: (f[s.unit] ?? 0) + 1 } : f), {});
  const now = film.per === 1 ? { mine: flying(film.left), theirs: flying(film.right) } : { mine: done ? without(beat.mine, beat.myLoss) : beat.mine, theirs: done ? without(beat.theirs, beat.theirLoss) : beat.theirs };
  const count = (f: Force) => kinds(f).map((k) => `${f[k]} ${UNITS[k].name.toLowerCase()}${f[k] === 1 ? "" : "s"}`).join(", ") || "none left";
  return (
    <div className="over" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="panel replay" role="dialog" aria-modal aria-label={r.title}>
        <header className="sheet-h"><h2>{r.title}</h2><span className="mono muted">{over ? "outcome" : scene.kind === "approach" ? "contact" : `round ${scene.round + 1} of ${list.length}`}</span><button className="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button></header>
        <div className="film">
          <canvas ref={canvas} style={{ aspectRatio: `${w} / ${h}` }} aria-hidden />
          {turned && !over && <div className={`film-turn ${won ? "" : "bad"}`} role="status"><b>The turning point</b><span>{turnText(r)}</span></div>}
          {over && <div className={`film-end ${won ? "" : "bad"}`}>{won ? "You held the field" : "They held the field"}</div>}
        </div>
        <div ref={art} hidden>{units.split(",").map((k) => { const [u, p] = k.split(":") as [UnitId, People]; return <svg key={k} data-key={k} xmlns="http://www.w3.org/2000/svg" width="264" height="163" viewBox="-22 -13.6 44 27.2"><ShipShape unit={u} people={p} /></svg>; })}</div>
        <input className="film-bar" type="range" min="0" max={FILM_S} step="0.1" value={t} aria-label="Place in the battle" onChange={(e) => { setPlaying(false); go(Number(e.target.value)); }} />
        <div className="replay-count"><span><b>You</b> {count(now.mine)}</span><span><b>{peopleName(foe)}</b> {count(now.theirs)}</span></div>
        {film.per > 1 && <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>One ship on screen stands for {film.per}.</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {over && !playing ? <button className="btn" onClick={() => { go(0); setPlaying(true); }}>{still ? "Play the battle" : "Play again"}</button> : <><button className="btn" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button><button className="btn" onClick={() => { setPlaying(false); go(FILM_S); }}>Skip to the outcome</button></>}
          <button className="btn primary" style={{ marginLeft: "auto" }} onClick={onClose}>Close</button>
        </div>
      </section>
    </div>
  );
}

/** Opens the film, if this report has one. */
export function WatchButton({ report }: { report?: Report }) {
  const [open, setOpen] = useState(false);
  if (!report || !canReplay(report)) return null;
  return <>
    <button className="btn sm" style={{ justifySelf: "start", marginBottom: 8 }} onClick={() => setOpen(true)}>Watch the battle</button>
    {/* On the page itself: a panel would keep it inside its own box. */}
    {open && createPortal(<Replay report={report} onClose={() => setOpen(false)} />, document.body)}
  </>;
}
