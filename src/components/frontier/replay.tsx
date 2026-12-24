"use client";

// The battle film (Plan 6, 6.3): whole fleets above the planet itself, the unexpected, and the moment that decided it. Everything
// comes from the report (game/frontier/film.ts), every frame follows from the clock, and it changes nothing.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { total, type Force } from "@/game/frontier/combat";
import { UNITS, type UnitId } from "@/game/frontier/config";
import type { Report } from "@/game/frontier/engine";
import { factionAt } from "@/game/frontier/factions";
import { beats, filmLength, gunFor, lastWord, momentAt, radio, scenes, turnText, turningPoint, without } from "@/game/frontier/film";
import { generalDef } from "@/game/frontier/generals";
import { terrainOf, type Terrain } from "@/game/frontier/kinds";
import { planetAt } from "@/game/frontier/sector";
import { rand } from "@/game/rand";
import { lookFor } from "../art";
import { IconClose } from "../icons";
import { usePhone } from "../ui";
import { Face } from "./faces";
import { LessonPicker } from "./lesson";
import { PEOPLE_COLOR, ShipShape, peopleName, type People } from "./ships";
import { useFrontier } from "./state";

const kinds = (f: Force) => (Object.keys(f) as UnitId[]).filter((k) => (f[k] ?? 0) > 0);
export const canReplay = (r: Report) => !!r.sides && !!r.rounds?.length;

interface Ship { unit: UnitId; x: number; y: number; dies: number; phase: number; /** 1 is close, smaller is further away */ depth: number }
interface Shot { from: Ship; to: Ship; at: number; mine: boolean; kill: boolean }
interface Film { left: Ship[]; right: Ship[]; shots: Shot[]; per: number; size: number; turnAt: number; from: number; to: number }
const FLY_S = 0.42, MOST = 130;
/** The planet fills the bottom of the picture. How high its ground stands at x. */
const ground = (x: number, w: number, h: number) => { const r = w * 1.05, cx = w * 0.53; return h * 0.7 + r - Math.sqrt(Math.max(0, r * r - (x - cx) ** 2)); };
const between = (r: Report) => r.cast?.where === "meet" || (!r.cast && !r.coord);

/** Lines the fleets up and decides who falls when, and to whose shot. */
function direct(r: Report, w: number, h: number, phone: boolean): Film {
  const list = beats(r), plan = scenes(r), turn = turningPoint(r), first = list[0], most = Math.max(total(first.mine), total(first.theirs)), per = Math.max(1, Math.ceil(most / (phone ? 70 : MOST)));
  const drawn = most / per, size = (drawn <= 8 ? 2 : drawn <= 18 ? 1.6 : drawn <= 40 ? 1.15 : drawn <= 75 ? 0.85 : 0.64) * (phone ? 0.72 : 1), seed = Math.round(r.at / 1000) % 100_000;
  const turnAt = plan[turn + 1].from + (plan[turn + 1].to - plan[turn + 1].from) * 0.62, space = between(r), mineHigh = r.sides!.you === "attacker";
  const line = (start: Force, losses: Force[], flip: boolean): Ship[] => {
    const out: Ship[] = [], flying = kinds(start).filter((k) => k !== "turret").reduce((a, k) => a + Math.ceil(start[k]! / per), 0), guns = Math.ceil((start.turret ?? 0) / per);
    // Who attacks a planet comes from above, who lives there rises from it.
    const high = space || flip !== mineHigh, tall = space ? h * 0.62 : h * 0.4, mid = space ? h * 0.46 : high ? h * 0.24 : h * 0.44;
    const rows = Math.max(1, Math.min(Math.floor(tall / (23 * size)), Math.ceil(Math.sqrt(flying * 1.7)))), deep = Math.ceil(flying / rows), gap = Math.min(50 * size, (w * 0.34) / Math.max(1, deep - 1));
    const ring = high && !space && !flip && r.cast?.approach === "siege";
    let i = 0, g = 0;
    for (const unit of kinds(start)) {
      let left = start[unit]!, alive = Math.ceil(left / per);
      const mine: Ship[] = Array.from({ length: alive }, () => {
        if (unit === "turret") {
          const n = g++, q = (n + 0.5) / guns, x0 = space ? w * 0.36 : flip ? w * (0.5 + q * 0.44) : w * (0.06 + q * 0.42);
          return { unit, x: x0, y: ground(x0, w, h) + 2 + (n % 3) * 7 * size, dies: Infinity, phase: 0, depth: 1 };
        }
        const n = i++;
        if (ring) { const q = (n + 0.5) / flying, lane = n % 3; return { unit, x: w * (0.05 + q * 0.9), y: ground(w * (0.05 + q * 0.9), w, h) - h * (0.36 + lane * 0.09) + rand(seed + n * 7) * 8, dies: Infinity, phase: rand(seed + n * 11) * 6.28, depth: 1 - lane * 0.12 }; }
        const col = Math.floor(n / rows), inCol = Math.min(rows, flying - col * rows), row = (n % rows) - (inCol - 1) / 2, depth = 0.72 + rand(seed + n * 13) * 0.4;
        const x = w * 0.4 - col * gap - Math.abs(row) * 8 * size + (rand(seed + n * 5) - 0.5) * 14 * size, y = mid + row * Math.min(27 * size, tall / rows) + (col % 2) * 9 * size + (rand(seed + n * 7) - 0.5) * 9;
        return { unit, x: flip ? w - x : x, y: y + (space || !high ? 0 : -(w * 0.4 - x) * 0.16), dies: Infinity, phase: rand(seed + n * 11) * 6.28, depth };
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
    // Precision doesn't waste a shot.
    const often = mine && r.cast?.approach === "precision" ? 0.35 : 1;
    for (const s of plan) if (s.kind === "round") {
      const n = Math.min(110, Math.max(34, guns.length * 4)) * often;
      for (let i = 0; i < n; i++) {
        const at = s.from + (s.to - s.from) * rand(seed + i * 19 + s.round * 101 + (mine ? 7 : 8)), up = guns.filter((g) => g.dies > at + FLY_S), goal = to.filter((t) => t.dies > at + FLY_S);
        if (up.length && goal.length) shots.push({ from: up[Math.floor(rand(seed + i * 23 + s.round) * up.length)], to: goal[Math.floor(rand(seed + i * 31 + s.round) * goal.length)], at, mine, kill: false });
      }
    }
  };
  fire(left, right, true); fire(right, left, false);
  return { left, right, shots, per, size, turnAt, from: plan[1].from, to: plan.at(-1)!.from };
}

const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
type Brush = CanvasRenderingContext2D;
const puff = (c: Brush, x: number, y: number, q: number, color: string, a: number) => { if (q <= 0 || a <= 0) return; const z = c.createRadialGradient(x, y, 0, x, y, q); z.addColorStop(0, color); z.addColorStop(1, "transparent"); c.globalAlpha = Math.min(1, a); c.fillStyle = z; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); c.globalAlpha = 1; };

/** What never moves: the sky, and the planet below with what its kind looks like. */
function backdrop(b: Brush, w: number, h: number, you: string, foe: string, sky: [string, string] | null, terrain: Terrain | null) {
  b.fillStyle = "#07061a"; b.fillRect(0, 0, w, h);
  puff(b, w * 0.08, h * 0.3, h * 0.95, you, 0.26); puff(b, w * 0.94, h * 0.25, h * 0.95, foe, 0.28); puff(b, w * 0.5, h * 0.1, h * 0.7, "#5b3fd0", 0.22);
  for (let i = 0; i < 220; i++) { b.globalAlpha = 0.2 + rand(i * 3) * 0.65; b.fillStyle = "#fff"; b.beginPath(); b.arc(rand(i * 3 + 9) * w, rand(i * 3 + 10) * h, i % 11 ? 0.6 : 1.3, 0, 7); b.fill(); }
  b.globalAlpha = 1;
  if (!sky) return;
  const r = w * 1.05, cx = w * 0.53, cy = h * 0.7 + r, air = b.createRadialGradient(cx, cy, r - 4, cx, cy, r + h * 0.16);
  air.addColorStop(0, sky[0]); air.addColorStop(0.3, `${sky[0]}55`); air.addColorStop(1, "transparent");
  b.globalAlpha = 0.75; b.fillStyle = air; b.fillRect(0, 0, w, h); b.globalAlpha = 1;
  b.save(); b.beginPath(); b.arc(cx, cy, r, 0, 7); b.clip();
  const land = b.createLinearGradient(0, h * 0.68, 0, h); land.addColorStop(0, sky[0]); land.addColorStop(0.16, sky[1]); land.addColorStop(1, "#08060f");
  b.fillStyle = land; b.fillRect(0, 0, w, h);
  // Hills and craters, smaller towards the horizon.
  for (let i = 0; i < 90; i++) { const x = rand(i * 7 + 1) * w, d = rand(i * 7 + 2) ** 1.4, y = ground(x, w, h) + 5 + d * h * 0.32; b.globalAlpha = 0.1 + rand(i * 7 + 3) * 0.22; b.fillStyle = i % 4 ? "#000" : sky[0]; b.beginPath(); b.ellipse(x, y, 14 + d * 70, 2 + d * 11, 0, 0, 7); b.fill(); }
  b.globalAlpha = 1;
  if (terrain === "magma" || terrain === "deep") {
    b.globalCompositeOperation = "lighter";
    for (let i = 0; i < 22; i++) for (const [q, a] of [[5, 0.12], [2, 0.35], [0.8, 0.8]]) {
      let x = rand(i * 11 + 4) * w; const d = rand(i * 11 + 5); let y = ground(x, w, h) + 8 + d * h * 0.28;
      b.lineWidth = q * (0.5 + d); b.globalAlpha = a; b.strokeStyle = terrain === "magma" ? "#ff7a2c" : "#bfeaff"; b.beginPath(); b.moveTo(x, y);
      for (let n = 0; n < 7; n++) { x += 9 + rand(i * 31 + n) * 17; y += (rand(i * 37 + n) - 0.45) * 10 * (0.3 + d); b.lineTo(x, y); }
      b.stroke();
    }
    b.globalCompositeOperation = "source-over"; b.globalAlpha = 1;
  }
  b.restore();
}

/** The unexpected, where the ground does it. `q` runs from 0 to 1. */
function upheaval(c: Brush, look: Terrain, x: number, y: number, q: number, h: number, seed: number) {
  const up = ease(q * 2.2), out = q > 0.6 ? (1 - q) / 0.4 : 1;
  if (look === "static") {
    c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      if (Math.sin(q * 60 + i * 2.1) < 0.1) continue;
      let px = x + (rand(seed + i) - 0.5) * h * 0.7, py = 0; const pts: [number, number][] = [[px, py]];
      while (py < y) { py += h * 0.07; px += (rand(seed + i * 17 + py + Math.floor(q * 14)) - 0.5) * h * 0.1; pts.push([px, py]); }
      for (const [lw, a] of [[9, 0.14], [3.5, 0.4], [1.2, 1]]) { c.lineWidth = lw; c.globalAlpha = a * out; c.strokeStyle = "#cfe6ff"; c.beginPath(); pts.forEach(([a_, b_], n) => (n ? c.lineTo(a_, b_) : c.moveTo(a_, b_))); c.stroke(); }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    return;
  }
  const [hot, warm, smoke] = { magma: ["#ffe3a0", "#ff6d2a", "#24120f"], loose: ["#ffe6b8", "#c98a4a", "#8a6238"], bunker: ["#ffd9a0", "#a08470", "#3b332f"], deep: ["#ffffff", "#a8e2ff", "#7fa8c8"] }[look as Exclude<Terrain, "static">];
  for (let i = 0; i < 26; i++) { const far = rand(seed + i * 3) * h * 0.5 * up; puff(c, x + (rand(seed + i * 5) - 0.4) * h * 0.42 * up + far * 0.25, y - far - h * 0.06, (0.05 + rand(seed + i * 7) * 0.09) * h * (0.6 + q), smoke, 0.5 * out); }
  c.globalCompositeOperation = "lighter";
  puff(c, x, y, h * 0.3 * up, warm, 0.8 * out);
  for (let i = 0; i < 46; i++) { const life = (rand(seed + i * 11) + q * 2.4) % 1, far = life * h * 0.42 * up, s = (rand(seed + i * 13) - 0.5) * (0.5 + life * 1.3); puff(c, x + s * far * 1.2, y - far + life * life * h * 0.12, h * (0.012 + rand(seed + i * 17) * 0.03), life < 0.35 ? hot : warm, (1 - life) * out); }
  c.globalCompositeOperation = "source-over";
}

export function Replay({ report: r, onClose }: { report: Report; onClose: () => void }) {
  const g = useFrontier(), phone = usePhone(), w = phone ? 390 : 860, h = phone ? 440 : 484, long = filmLength(r);
  const you = g.save.race, foe: People = (r.coord && factionAt(g.save, r.coord)) || "remnant", won = r.won !== false;
  const film = useMemo(() => direct(r, w, h, phone), [r, w, h, phone]), plan = useMemo(() => scenes(r), [r]), list = useMemo(() => beats(r), [r]), said = useMemo(() => radio(r), [r]), oddAt = useMemo(() => momentAt(r), [r]);
  const still = g.calm || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const canvas = useRef<HTMLCanvasElement>(null), art = useRef<HTMLDivElement>(null), clock = useRef(still ? long : 0);
  const [t, setT] = useState(still ? long : 0), [playing, setPlaying] = useState(!still);
  const units = [...new Set([...kinds(list[0].mine).map((u) => `${u}:${you}`), ...kinds(list[0].theirs).map((u) => `${u}:${foe}`)])].join();
  // A raid on your base happens above your base.
  const world = between(r) ? null : lookFor(r.coord ? planetAt(g.save.seed, r.coord)?.kind ?? "rocky" : "rocky"), sky = world?.light, dark = world?.dark, terrain = r.coord && !between(r) ? terrainOf(g.save, r.coord) : null;

  useEffect(() => {
    const el = canvas.current!, dpr = Math.min(2, devicePixelRatio || 1), c = el.getContext("2d")!;
    el.width = w * dpr; el.height = h * dpr;
    // Every ship as a picture, once.
    const pics = new Map<string, HTMLCanvasElement>();
    art.current!.querySelectorAll("svg").forEach((x) => { const i = new Image(); i.onload = () => { const p = document.createElement("canvas"); p.width = 264; p.height = 163; p.getContext("2d")!.drawImage(i, 0, 0, 264, 163); pics.set(x.dataset.key!, p); paint(clock.current); }; i.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(x))}`; });
    const back = document.createElement("canvas");
    back.width = el.width; back.height = el.height;
    const b = back.getContext("2d")!;
    b.scale(dpr, dpr);
    backdrop(b, w, h, PEOPLE_COLOR[you], PEOPLE_COLOR[foe], sky && dark ? [sky, dark] : null, terrain);

    const { left, right, shots, size, turnAt, from, to: endAt } = film, space = !sky, mineHigh = r.sides!.you === "attacker", way = mineHigh ? r.cast?.approach : r.cast?.general === "thief" ? "precision" : "storm", seed = Math.round(r.at / 1000) % 9999;
    const where = (s: Ship, mine: boolean, at: number): [number, number, number] => {
      if (s.unit === "turret") return [s.x, s.y, 0];
      const dir = mine ? 1 : -1, high = !space && mine === mineHigh, arrive = 1 - ease(at / 2.7), run = Math.min(1, Math.max(0, (at - from) / (endAt - from)));
      let x = s.x - arrive * w * 0.6 * dir, y = s.y - (high ? arrive * h * 0.35 : space ? 0 : -arrive * h * 0.3), tilt = high ? 0.28 : 0;
      if (way === "storm" && high) {
        // Down in one long dive, and a pass over the guns.
        const dive = Math.sin(Math.min(1, run * 1.15) * Math.PI * 0.62);
        x += dive * w * 0.19 * dir; y += dive * h * 0.2; tilt = 0.52 - run * 0.5;
      } else if (way === "siege" && high) { x += Math.sin(at * 0.35 + s.phase * 0.2) * w * 0.02; tilt = 0.5 * (s.x < w * 0.5 ? 1 : 1.6); }
      else { x += run * w * (space ? 0.05 : 0.03) * dir; y += high ? run * h * 0.03 : 0; }
      const on = ease((at - endAt) / 2.6), wins = mine === won;
      x += on * (wins ? w * 0.09 : -w * 0.34) * dir; y += on * (wins ? 0 : high ? -h * 0.3 : h * 0.06);
      // Nobody flies into the ground.
      const floor = space ? h : ground(x, w, h) - 16 * size;
      return [x + Math.sin(at * 1.3 + s.phase) * 2.6, Math.min(floor, y + Math.cos(at * 1.7 + s.phase) * 2.6), tilt];
    };
    function paint(at: number) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const near = at - turnAt, odd = oddAt === null ? -1 : (at - oddAt) / 3.2, shake = near > 0 && near < 0.7 ? (0.7 - near) * 9 : odd > 0 && odd < 0.2 ? (0.2 - odd) * 22 : 0;
      c.fillStyle = "#07061a"; c.fillRect(0, 0, w, h);
      // The camera leans in slowly, and a little more at the turn.
      const zoom = 1.015 + 0.035 * ease((at - from) / (endAt - from)) + (near > 0 && near < 1.4 ? 0.02 * Math.sin((near / 1.4) * Math.PI) : 0);
      c.translate(w / 2, h * 0.55); c.scale(zoom, zoom); c.translate(-w / 2 + Math.sin(at * 61) * shake, -h * 0.55 + Math.cos(at * 53) * shake);
      c.drawImage(back, 0, 0, w, h);
      const helps = r.moment?.good, oddX = helps ? w * 0.74 : w * 0.3;
      if (odd > 0 && odd < 1 && r.moment!.look !== "order" && !space) upheaval(c, r.moment!.look, oddX, ground(oddX, w, h) + 6, odd, h, seed);
      // Wakes first, ships on top, the furthest ones at the back.
      const flying = [true, false].flatMap((mine) => (mine ? left : right).filter((s) => at <= s.dies).map((s) => ({ s, mine, p: where(s, mine, at) }))).sort((p, q) => p.s.depth - q.s.depth);
      c.globalCompositeOperation = "lighter";
      for (const { s, mine, p: [x, y, tilt] } of flying) {
        if (s.unit === "turret") continue;
        const k = size * s.depth, long_ = (34 + 26 * (1 - ease(at / 2.7)) * 3) * k, dir = mine ? 1 : -1;
        c.save(); c.translate(x, y); c.scale(dir, 1); c.rotate(tilt);
        const z = c.createLinearGradient(-long_ - 14 * k, 0, -10 * k, 0); z.addColorStop(0, "transparent"); z.addColorStop(1, mine ? "#8fd0ff" : "#ff8a5a");
        c.globalAlpha = 0.5 + 0.12 * Math.sin(at * 23 + s.phase); c.fillStyle = z; c.beginPath(); c.moveTo(-long_ - 14 * k, 0); c.lineTo(-11 * k, -2.6 * k); c.lineTo(-11 * k, 2.6 * k); c.fill(); c.restore();
      }
      c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
      for (const { s, mine, p: [x, y, tilt] } of flying) {
        const pic = pics.get(`${s.unit}:${mine ? you : foe}`), k = size * s.depth * (UNITS[s.unit].hull > 20 ? 1.15 : 1);
        if (!pic) continue;
        c.save(); c.translate(x, y); c.scale(mine ? 1 : -1, 1); c.rotate(tilt);
        // Whoever lost and still flies fades out at the end.
        c.globalAlpha = at > endAt && mine !== won ? Math.max(0.15, 1 - (at - endAt) / 2.4) : 1;
        c.drawImage(pic, -22 * k, -13.6 * k, 44 * k, 27.2 * k);
        c.restore();
      }
      c.lineCap = "round";
      c.globalCompositeOperation = "lighter";
      for (const s of shots) {
        const q = (at - s.at) / FLY_S, big = s.from.unit === "turret", aimed = s.mine && way === "precision" && s.kill;
        if (aimed && q > -1.6 && q < 1) {
          // One target at a time: the sight closes on it.
          const [x, y] = where(s.to, false, at), z = 1 - Math.max(0, -q) / 1.6, k = (30 - 17 * z) * size;
          c.globalAlpha = 0.85 * z; c.strokeStyle = "#ffe9a8"; c.lineWidth = 1.3;
          for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785 + (1 - z) * 1.2; c.beginPath(); c.arc(x, y, k, a - 0.32, a + 0.32); c.stroke(); }
        }
        if (q < 0 || q > 1.7) continue;
        const [x0, y0] = where(s.from, s.mine, s.at), [x1, y1] = where(s.to, !s.mine, s.at + FLY_S), color = s.mine ? "#a5dcff" : "#ff8258", heavy = big || (s.kill && size > 0.8);
        if (q <= 1) {
          // Heavy guns draw one line, the rest fire bolts. A siege throws shells in an arc.
          const arc = s.mine && way === "siege" && s.to.unit === "turret" ? h * 0.1 : 0, a = heavy && !arc ? 0 : Math.max(0, q - 0.16), end = heavy && !arc ? Math.min(1, q * 3) : q, at_ = (z: number): [number, number] => [x0 + (x1 - x0) * z, y0 + (y1 - y0) * z - Math.sin(z * Math.PI) * arc], fade = heavy && !arc ? 1 - Math.max(0, q - 0.45) / 0.55 : 1, m = Math.min(1.4, size);
          for (const [lw, al] of [[heavy ? 8 : 5, 0.16], [heavy ? 3.4 : 2.4, 0.45], [1.1, 1]]) { c.globalAlpha = al * fade; c.lineWidth = lw * m; c.strokeStyle = lw < 1.5 ? "#fff" : color; c.beginPath(); c.moveTo(...at_(a)); c.lineTo(...at_(end)); c.stroke(); }
          if (q < 0.25) puff(c, x0, y0, 9 * m, color, 0.8 - q * 3);
        } else if (!s.kill) {
          // It holds: the shield lights up where it was hit.
          const z = (q - 1) / 0.7, turnTo = Math.atan2(y0 - y1, x0 - x1);
          c.globalAlpha = 1 - z; c.strokeStyle = s.mine ? "#ffb59f" : "#a9e6ff"; c.lineWidth = 1.6;
          c.beginPath(); c.arc(x1, y1, (13 + z * 5) * size, turnTo - 0.8, turnTo + 0.8); c.stroke();
          if (s.to.unit === "turret") puff(c, x1, y1, 12 * size * (1 - z), "#ffb35c", 0.7);
        }
      }
      for (const mine of [true, false]) for (const s of mine ? left : right) {
        const age = at - s.dies;
        if (age < 0 || age > 2.2) continue;
        const [x, y] = where(s, mine, s.dies), z = age / 2.2, big = 27 * size * s.depth * (s.unit === "turret" ? 1.35 : 1), id = Math.round(s.y * 3 + s.x);
        c.globalCompositeOperation = "source-over";
        for (let i = 0; i < 4; i++) puff(c, x + (rand(id + i) - 0.5) * big, y - z * big * 1.2 + (rand(id + i * 3) - 0.5) * big * 0.7, big * (0.5 + z), "#1d1216", 0.55 * (1 - z));
        c.globalCompositeOperation = "lighter";
        if (age < 0.6) { puff(c, x, y, big * (0.6 + age * 2.2), "#ffd08a", 1 - age / 0.6); puff(c, x, y, big * (0.35 + age), "#ffffff", 1 - age / 0.45); }
        if (age < 0.8) { c.globalAlpha = (0.8 - age) * 0.7; c.strokeStyle = "#ffcf90"; c.lineWidth = 1.5; c.beginPath(); c.ellipse(x, y, big * age * 3, big * age * 1.5, 0, 0, 7); c.stroke(); }
        c.globalAlpha = 1 - z; c.strokeStyle = "#ffb35c"; c.lineWidth = 1.5 * Math.min(1.3, size);
        for (let i = 0; i < 8; i++) { const a = s.phase + i * 0.8, far = big * (0.4 + rand(i * 7 + id) * 1.7) * ease(z * 1.6), px = x + Math.cos(a) * far, py = y + Math.sin(a) * far * 0.8 + z * z * big * 0.9; c.beginPath(); c.moveTo(px, py); c.lineTo(px - Math.cos(a) * 5 * (1 - z), py - Math.sin(a) * 5 * (1 - z)); c.stroke(); }
      }
      // An order nobody expected: a ring of light around the side that profits.
      if (odd > 0 && odd < 1 && (space || r.moment!.look === "order")) {
        const x = helps ? w * 0.3 : w * 0.72, y = h * 0.36;
        for (let i = 0; i < 3; i++) { const z = (odd * 1.8 + i * 0.33) % 1; c.globalAlpha = (1 - z) * (1 - odd); c.strokeStyle = helps ? "#a5f0dc" : "#ff9a7c"; c.lineWidth = 2.4; c.beginPath(); c.ellipse(x, y, z * w * 0.3, z * h * 0.3, 0, 0, 7); c.stroke(); }
      }
      c.globalCompositeOperation = "source-over";
      if (near > 0 && near < 0.45) { c.globalAlpha = (0.45 - near) * 0.7; c.fillStyle = won ? "#fff3d6" : "#ff6a52"; c.fillRect(-20, -20, w + 40, h + 40); }
      c.globalAlpha = 1;
    }
    let id = 0, was = performance.now(), told = -1;
    const tick = (now: number) => {
      clock.current = Math.min(long, clock.current + Math.min(0.25, (now - was) / 1000));
      was = now;
      paint(clock.current);
      // The page around the picture needs no more than a few updates a second.
      if (Math.floor(clock.current * 5) !== told) { told = Math.floor(clock.current * 5); setT(clock.current); }
      if (clock.current < long) id = requestAnimationFrame(tick); else { setT(long); setPlaying(false); }
    };
    if (playing) id = requestAnimationFrame(tick); else paint(clock.current);
    const seek = () => paint(clock.current);
    el.addEventListener("seek", seek);
    return () => { cancelAnimationFrame(id); el.removeEventListener("seek", seek); };
  }, [playing, film, plan, w, h, you, foe, won, sky, dark, terrain, units, r, oddAt, long]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  const go = (x: number) => { clock.current = x; setT(x); canvas.current?.dispatchEvent(new Event("seek")); };
  const scene = plan.findLast((x) => t >= x.from) ?? plan[0], over = scene.kind === "end", odd = oddAt !== null && t >= oddAt && t < oddAt + 2.6, turned = !odd && t >= film.turnAt && t < film.turnAt + 3.2;
  const line = said.find((x) => t >= x.from && t < x.to), speaker = !line ? null : line.who === "captain" ? r.cast?.captain : generalDef(r.cast!.general!).name;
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
          {odd && !over && <div className={`film-turn odd ${r.moment!.good ? "" : "bad"}`} role="status"><b>{r.moment!.good ? "A stroke of luck" : "Bad luck"}</b><span>{r.moment!.text}</span></div>}
          {line && <div className={`film-say ${line.who}`}>{speaker && <Face name={speaker} size={phone ? 40 : 54} />}<span><b>{speaker ?? "Your fleet"}</b>{line.text}</span></div>}
          {turned && !over && <div className={`film-turn ${won ? "" : "bad"}`} role="status"><b>The turning point</b><span>{turnText(r)}</span></div>}
          {over && <div className={`film-end ${won ? "" : "bad"}`}>{won ? "You held the field" : "They held the field"}</div>}
        </div>
        <div ref={art} hidden>{units.split(",").map((k) => { const [u, p] = k.split(":") as [UnitId, People]; return <svg key={k} data-key={k} xmlns="http://www.w3.org/2000/svg" width="264" height="163" viewBox="-22 -13.6 44 27.2"><ShipShape unit={u} people={p} /></svg>; })}</div>
        <input className="film-bar" type="range" min="0" max={long} step="0.1" value={t} aria-label="Place in the battle" onChange={(e) => { setPlaying(false); go(Number(e.target.value)); }} />
        <div className="replay-count"><span><b>You</b> {count(now.mine)}</span><span><b>{peopleName(foe)}</b> {count(now.theirs)}</span></div>
        {film.per > 1 && <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>One ship on screen stands for {film.per}.</p>}
        {over && <LessonPicker report={r} />}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {over && !playing ? <button className="btn" onClick={() => { go(0); setPlaying(true); }}>{still ? "Play the battle" : "Play again"}</button> : <><button className="btn" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button><button className="btn" onClick={() => { setPlaying(false); go(long); }}>Skip to the outcome</button></>}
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
