// The pictures on the old screens: small drawings in dots, one per kind of news and one for a scan. Pure: the same story always gives
// the same picture. A dot is 0 (off) to 3 (bright); the terminal decides which colour that is.

import type { StoryKind } from "@/game/frontier/news";
import { rand } from "@/game/rand";

export type Scene = StoryKind | "scan";
export const PIX_W = 150, PIX_H = 58;
/** Ordered dither: turns a shade of 0 to 1 into dots that are on or off. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SHIP = ["0001000", "0011110", "1111111", "0011110", "0001000"];
/** The Remnant flies something with teeth, so the two sides differ without colour. */
const FOE = ["1100011", "0111110", "0011100", "0111110", "1100011"];

export function drawStory(kind: Scene, seed: number): Uint8Array {
  const dots = new Uint8Array(PIX_W * PIX_H), r = (n: number) => rand(seed * 31 + n);
  const dot = (x: number, y: number, v: number) => { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < PIX_W && y < PIX_H) dots[y * PIX_W + x] = v; };
  const box = (x: number, y: number, w: number, h: number, v: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, v); };
  const shade = (x: number, y: number, light: number, v: number) => { x = Math.floor(x); y = Math.floor(y); dot(x, y, light * 16 > DITHER[(y & 3) * 4 + (x & 3)] + 0.5 ? v : 0); };
  const line = (x0: number, y0: number, x1: number, y1: number, v: number, dash = 0) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))); for (let i = 0; i <= n; i++) if (!dash || i % (dash * 2) < dash) dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, v); };
  const sprite = (rows: string[], x: number, y: number, flip = false) => rows.forEach((row, j) => [...row].forEach((c, i) => c === "1" && dot(x + (flip ? row.length - 1 - i : i), y + j, 3)));
  const ship = (x: number, y: number, flip = false) => sprite(SHIP, x, y, flip), foe = (x: number, y: number) => sprite(FOE, x, y);
  const planet = (cx: number, cy: number, size: number, ring = false) => {
    const wave = r(5) * 6, band = 0.3 + r(6) * 0.3;
    for (let j = -size; j <= size; j++) for (let i = -size; i <= size; i++) {
      const d = i * i + j * j;
      if (d > size * size) continue;
      const light = (-0.62 * i - 0.5 * j + 0.6 * Math.sqrt(size * size - d)) / size * (0.8 + 0.28 * Math.sin(j * band + wave + Math.sin(i * 0.16) * 1.6));
      shade(cx + i, cy + j, light, light > 0.72 ? 3 : 2);
    }
    if (ring) for (let a = 0; a < Math.PI * 2; a += 0.012) {
      const i = Math.cos(a) * size * 1.75, j = Math.sin(a) * size * 0.36;
      // The far side of the ring goes behind the planet.
      if (Math.sin(a) > 0 || Math.abs(i) > size) for (const k of [1, 1.1]) dot(cx + i * k, cy + j * k - i * 0.16, 1);
    }
  };
  const blast = (cx: number, cy: number, size: number) => { for (let a = 0; a < 6.28; a += 0.4) for (let d = 2; d < size; d += 2) dot(cx + Math.cos(a) * d, cy + Math.sin(a) * d, d < size / 2 ? 3 : 2); };
  const ground = (width = PIX_W, height = 5) => { for (let x = 0; x < width; x++) { const h = height + 2 * Math.sin(x * 0.11 + r(7) * 6) + 1.5 * Math.sin(x * 0.31); for (let j = 0; j < h; j++) shade(x, PIX_H - 1 - j, 0.55, 2); } };
  const flag = (x: number, foes: boolean) => { box(x, 30, 1, 25, 3); box(x + 1, 30, 15, 9, 3); if (foes) { for (let i = 0; i < 5; i++) { dot(x + 6 + i, 32 + i, 0); dot(x + 10 - i, 32 + i, 0); } } };
  const town = (x: number, broken = false) => [[0, 14, 9], [11, 24, 8], [21, 18, 11], [34, 9, 7]].forEach(([dx, h, w], n) => {
    const top = PIX_H - 7 - h;
    box(x + dx, top, w, h + 2, 3);
    for (let k = 3; k < h - 1; k += 4) box(x + dx + 2, top + k, 2, 2, 0);
    if (broken) for (let i = 0; i < w; i++) box(x + dx + i, top, 1, Math.floor(2 + r(20 + n * 12 + i) * h * 0.45), 0);
  });
  const smoke = (x: number, y: number, n: number) => { for (let k = 0; k < 90; k++) { const up = r(200 + n * 100 + k) * y; dot(x + (y - up) * 0.35 + (r(600 + n * 100 + k) - 0.5) * (2 + (y - up) * 0.3), up, 1); } };
  const wreck = (x: number, y: number) => { for (let i = 0; i < 92; i++) { if (i > 42 && i < 49) continue; const t = 9 + 4 * Math.sin(i * 0.2) - (i > 70 ? (i - 70) * 0.35 : 0); for (let j = -t; j < t; j++) shade(x + i, y + j + (i > 48 ? 4 : 0), 0.7 - j * 0.045, 2); } for (let i = 6; i < 84; i += 9) if (i < 38 || i > 50) box(x + i, y - 2 + (i > 48 ? 4 : 0), 3, 2, 3); };

  for (let i = 0; i < 70; i++) dot(r(30 + i) * PIX_W, r(130 + i) * PIX_H, i % 3 ? 1 : 3);
  const ringed = r(1) < 0.6;
  switch (kind) {
    case "claimed": case "settled": case "quarrel": {
      planet(102, 30, 21, ringed); ground(84); flag(26, kind === "settled");
      if (kind === "quarrel") flag(56, true); else if (kind === "claimed") ship(56, 13); else foe(56, 13);
      break;
    }
    case "won": case "caught": case "lost": case "foiled": {
      if (kind !== "caught") planet(kind === "lost" ? 142 : 8, 57, 25);
      [[38, 10], [29, 25], [41, 40]].forEach(([x, y]) => ship(x, y));
      [[102, 9], [112, 26], [103, 41]].forEach(([x, y]) => foe(x, y));
      line(49, 12, 98, 12, 2, 4); line(41, 28, 108, 29, 2, 4); line(53, 42, 99, 43, 2, 4);
      const [bx, by] = kind === "lost" ? [32, 27] : [115, 28];
      box(bx - 5, by - 4, 11, 9, 0); blast(bx, by, 12);
      if (kind !== "caught") blast(kind === "lost" ? 44 : 106, 43, 7);
      break;
    }
    case "raidHeld": {
      ground(); town(54);
      for (let a = Math.PI; a < Math.PI * 2; a += 0.01) dot(PIX_W / 2 + Math.cos(a) * 42, PIX_H - 8 + Math.sin(a) * 42, 3);
      foe(12, 8); foe(131, 10); foe(136, 28); blast(43, 20, 7);
      break;
    }
    case "raidHit": case "fell": {
      ground(); town(54, true); smoke(62, 36, 0); smoke(82, 32, 1);
      foe(18, 9); foe(33, 18); foe(124, 12);
      if (kind === "fell") flag(18, true);
      break;
    }
    case "find": wreck(20, 31); planet(141, 7, 17); ship(120, 40, true); break;
    case "neighbour": planet(30, 30, 23, ringed); foe(56, 10); foe(62, 44); [[90, 22], [106, 32], [122, 19], [133, 38]].forEach(([x, y]) => { ship(x, y); line(x - 9, y + 2, x - 3, y + 2, 1, 1); }); break;
    case "blockade": planet(75, 29, 17); for (let i = 0; i < 8; i++) foe(72 + Math.cos(i * 0.785 + 0.39) * 48, 26 + Math.sin(i * 0.785 + 0.39) * 23); break;
    case "forge": {
      ground(); box(46, 32, 52, 21, 2);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) box(46 + i * 13, 25 + j, Math.round(j * 1.9), 1, 2);
      [[102, 18], [112, 24]].forEach(([x, top], n) => { box(x, top, 6, 54 - top, 3); smoke(x + 2, top, n); });
      for (let i = 0; i < 5; i++) box(51 + i * 9, 40, 5, 5, 0);
      foe(20, 14); foe(32, 24);
      break;
    }
    case "scan": {
      planet(75, 29, 19, ringed);
      for (const [x, y, a, b] of [[44, 3, 1, 1], [106, 3, -1, 1], [44, 54, 1, -1], [106, 54, -1, -1]]) { line(x, y, x + a * 9, y, 3); line(x, y, x, y + b * 9, 3); }
      line(0, 29, 40, 29, 2, 2); line(110, 29, 149, 29, 2, 2);
      for (let x = 4; x < 146; x += 6) if (x < 38 || x > 110) line(x, 27, x, 31, 1);
      break;
    }
    case "quiet": planet(108, 27, 19, true); ground(); ship(34, 22); break;
  }
  return dots;
}
