// Browser persistence and the game clock. The clock can run faster than real time (speed control);
// time that passes while the page is closed always counts at 1×.

import { isSave, type Save } from "./local";

const KEY = "afternet.save.v1";
const CLOCK = "afternet.clock.v1";

export interface Clock { realAnchor: number; gameAnchor: number; speed: number }

export const gameTime = (c: Clock, real = Date.now()) => c.gameAnchor + (real - c.realAnchor) * c.speed;

export function setSpeed(c: Clock, speed: number, real = Date.now()): Clock {
  return { realAnchor: real, gameAnchor: gameTime(c, real), speed };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadAll(real = Date.now()): { save: Save | null; clock: Clock } {
  const save = read<Save>(KEY);
  const stored = read<Clock & { lastReal?: number }>(CLOCK);
  let clock: Clock = { realAnchor: real, gameAnchor: real, speed: 1 };
  if (stored) {
    // Replay the time the page was closed at 1×, then continue at the chosen speed.
    const lastReal = stored.lastReal ?? real;
    const lastGame = gameTime(stored, lastReal);
    clock = { realAnchor: real, gameAnchor: lastGame + Math.max(0, real - lastReal), speed: stored.speed };
  }
  return { save: isSave(save) ? save : null, clock };
}

export function persist(save: Save, clock: Clock, real = Date.now()) {
  write(CLOCK, { ...clock, lastReal: real });
  return write(KEY, save);
}

export function wipe() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(CLOCK); } catch { /* ignore */ }
}

export function exportCode(save: Save) {
  const json = JSON.stringify(save);
  return `AFN1:${btoa(unescape(encodeURIComponent(json)))}`;
}

export function importCode(code: string): Save | null {
  try {
    const body = code.trim().replace(/^AFN1:/, "");
    const parsed = JSON.parse(decodeURIComponent(escape(atob(body))));
    return isSave(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
