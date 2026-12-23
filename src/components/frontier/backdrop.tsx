"use client";

// Space behind the map (Plan 6, 6.1): nebulae, the glow of whoever holds a system, and fog over what you don't know.
// Painted once on a small canvas and scaled up, so it costs nothing while you play, also on an old phone.

import { memo, useEffect, useRef } from "react";
import { rand } from "@/game/rand";

export interface Glow { x: number; y: number; color: string; size: number }
export interface Clear { x: number; y: number; r: number; /** 1 is clear, less is haze */ full: number }

const SCALE = 5;
const smooth = (t: number) => t * t * (3 - 2 * t);
const step = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));
/** Soft noise from 0 to 1. */
function noise(x: number, y: number, seed: number) {
  let sum = 0, amp = 0.55;
  for (let o = 0; o < 4; o++) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi);
    const at = (i: number, j: number) => rand((xi + i) * 7349 + (yi + j) * 91283 + seed + o * 5077);
    const a = at(0, 0), b = at(1, 0), c = at(0, 1), d = at(1, 1);
    sum += amp * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
    amp *= 0.5; x *= 2.03; y *= 2.03;
  }
  return sum;
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function paint(c: HTMLCanvasElement, w: number, h: number, seed: number, glows: Glow[], clear: Clear[]) {
  const W = (c.width = Math.ceil(w / SCALE)), Hh = (c.height = Math.ceil(h / SCALE)), ctx = c.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(W, Hh), d = img.data, lit = glows.map((g) => ({ ...g, c: rgb(g.color) }));
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = i * SCALE, y = j * SCALE;
    const n1 = noise(x / 260, y / 200, seed), n2 = noise(x / 340 + 9, y / 260 + 4, seed + 77), n3 = noise(x / 120, y / 95, seed + 191);
    const violet = step(0.42, 0.85, n1), teal = step(0.5, 0.9, n2);
    let r = 7 + violet * 74 + teal * 6, g = 6 + violet * 32 + teal * 62, b = 22 + violet * 112 + teal * 78;
    for (const s of lit) {
      const q = ((x - s.x) ** 2 + (y - s.y) ** 2) / (s.size * s.size);
      if (q > 4) continue;
      const k = Math.exp(-q * 1.6) * (0.2 + 0.75 * n3);
      r += s.c[0] * k * 0.62; g += s.c[1] * k * 0.62; b += s.c[2] * k * 0.62;
    }
    let see = 0;
    for (const s of clear) see = Math.max(see, s.full * (1 - step(s.r * 0.72, s.r * 1.3, Math.hypot(x - s.x, y - s.y) + (n3 - 0.5) * s.r * 0.9)));
    // Fog has a body of its own: slow grey-blue banks, brighter at the edge where your light reaches it.
    const bank = 12 + 46 * step(0.3, 0.8, n3) * (0.45 + 0.9 * step(0.35, 0.75, n2)) + 26 * see * (1 - see) * 2;
    const k = (j * W + i) * 4;
    d[k] = r * see + bank * 0.72 * (1 - see); d[k + 1] = g * see + bank * 0.74 * (1 - see); d[k + 2] = b * see + bank * 1.2 * (1 - see); d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function stars(c: HTMLCanvasElement, w: number, h: number, seed: number, clear: Clear[]) {
  const dpr = Math.min(2, devicePixelRatio || 1), ctx = c.getContext("2d");
  c.width = w * dpr; c.height = h * dpr;
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const n = Math.round((w * h) / 2600);
  for (let i = 0; i < n; i++) {
    const x = rand(seed + i * 3) * w, y = rand(seed + i * 3 + 1) * h, big = rand(seed + i * 3 + 2);
    const see = clear.some((s) => Math.hypot(x - s.x, y - s.y) < s.r) ? 1 : 0.22;
    ctx.globalAlpha = (0.2 + big * 0.7) * see;
    ctx.fillStyle = i % 7 === 0 ? "#ffd9a8" : i % 5 === 0 ? "#b9d0ff" : "#fff";
    ctx.beginPath(); ctx.arc(x, y, 0.4 + big ** 5 * 1.7, 0, 7); ctx.fill();
  }
}

/** `look` says when it has to be painted again. */
export const Backdrop = memo(function Backdrop({ w, h, seed, glows, clear }: { w: number; h: number; seed: number; glows: Glow[]; clear: Clear[]; look: string }) {
  const sky = useRef<HTMLCanvasElement>(null), dots = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!w || !h) return;
    const s = seed % 100_000;
    if (sky.current) paint(sky.current, w, h, s, glows, clear);
    if (dots.current) stars(dots.current, w, h, s, clear);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return <><canvas ref={sky} className="map-sky" aria-hidden /><canvas ref={dots} className="map-sky" aria-hidden /></>;
}, (a, b) => a.look === b.look);
