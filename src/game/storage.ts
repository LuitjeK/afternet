// Browser persistence and the game clock. The clock can run faster than real time (speed control);
// time that passes while the page is closed always counts at 1×.

import { F_SAVE_VERSION, isFSave, type FSave } from "./frontier/engine";
import type { Honour } from "./frontier/finale";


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

// Save codes: "AFN2:" + base64url(gzip(JSON {save, gameNow})).
// gameNow travels with the save, so a game played at 10× or 60× doesn't freeze on the new device.

const toB64url = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64 = (b64: string) => {
  const std = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function exportCode(save: FSave, gameNow: number): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ save, gameNow }));
  if (typeof CompressionStream === "undefined") return `AFN2R:${toB64url(json)}`;
  return `AFN2:${toB64url(await pipe(json, new CompressionStream("gzip")))}`;
}

/** Accepts a code with any surrounding text, spaces or line breaks (as pasted from notes, mail, chat). */
/**
 * Find the code in pasted text. A hand-pasted code on iOS can come with line breaks,
 * zero-width or non-breaking spaces, or "smart" dashes, so after the AFN prefix we
 * drop everything outside the code alphabet. Damage is still caught by gzip's checksum.
 */
export function cleanCode(input: string): [string, string, string] | null {
  const norm = input.normalize("NFKC").replace(/\u2014/g, "--").replace(/[\u2010-\u2013\u2212]/g, "-");
  const at = norm.search(/AFN(1|2R|2):/i);
  if (at < 0) return null;
  const head = norm.slice(at).match(/^AFN(1|2R|2):/i)!;
  const body = norm.slice(at + head[0].length).replace(/[^A-Za-z0-9+/_=-]/g, "");
  return body ? [head[0], head[1].toUpperCase(), body] : null;
}

/** A short explanation for a code that didn't load, so a bad paste can be told apart from a cut-off one. */
export function badCodeMessage(input: string) {
  const m = cleanCode(input);
  if (!m) return "No save code found. It should start with AFN2: — copy it again from Profile on the other device.";
  return `That save code is damaged or incomplete (${m[2].length} characters came through). It can also be from an earlier version, whose season has ended. Copy it again with the Copy save code button and try Paste from clipboard.`;
}

/** The JSON inside a save code, or null. */
async function decodeCode(input: string): Promise<unknown> {
  const m = cleanCode(input);
  if (!m) return null;
  try {
    const bytes = fromB64(m[2]);
    let text: string;
    if (m[1] === "2") text = new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")));
    else text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text);
    return m[1] === "1" ? { save: parsed, gameNow: parsed?.stockAt } : parsed;
  } catch {
    return null;
  }
}

const FKEY = "afternet.frontier.v1";
const FCLOCK = "afternet.frontier.clock.v1";

export interface FTransfer { save: FSave; gameNow: number }

function loadClock(key: string, real: number): Clock {
  const stored = read<Clock & { lastReal?: number }>(key);
  if (!stored) return { realAnchor: real, gameAnchor: real, speed: 1 };
  const lastReal = stored.lastReal ?? real;
  return { realAnchor: real, gameAnchor: gameTime(stored, lastReal) + Math.max(0, real - lastReal), speed: stored.speed };
}

export interface Ended { alias: string; home: string; n: number; honours: Honour[] }
/** `ended` is set when this browser holds a run from an earlier version: its names and its hall of honour are still of use. */
export function loadFrontier(real = Date.now()): { save: FSave | null; clock: Clock; ended?: Ended } {
  const save: unknown = read(FKEY), clock = loadClock(FCLOCK, real);
  if (isFSave(save)) return { save, clock };
  const old = save as { alias?: string; homeName?: string; season?: { n: number }; honours?: Honour[] } | null;
  return { save: null, clock, ended: old?.alias ? { alias: old.alias, home: old.homeName ?? "", n: old.season?.n ?? 1, honours: old.honours ?? [] } : undefined };
}
export function persistFrontier(save: FSave, clock: Clock, real = Date.now()) {
  write(FCLOCK, { ...clock, lastReal: real });
  return write(FKEY, save);
}
export async function importFrontierCode(input: string): Promise<FTransfer | null> {
  const p = (await decodeCode(input)) as { save?: unknown; gameNow?: unknown } | null;
  return p && isFSave(p.save) ? { save: p.save, gameNow: Number(p.gameNow) || p.save.stockAt } : null;
}
/** A game from before the last change that ended every season. It can't be played any more. */
export async function isOldGame(input: string): Promise<boolean> {
  const p = (await decodeCode(input)) as { save?: { version?: number } } | null;
  return typeof p?.save?.version === "number" && p.save.version < F_SAVE_VERSION;
}
/** A clock that continues from the imported game's time (never earlier than anything in the save). */
export function fclockFor(t: FTransfer, real = Date.now()): Clock {
  return { realAnchor: real, gameAnchor: Math.max(real, t.gameNow, t.save.stockAt), speed: 1 };
}

/** Read the clipboard on a tap (iOS shows a "Paste" bubble). Returns "" if not allowed. */
export async function readClipboard() {
  try { return (await navigator.clipboard.readText()) ?? ""; } catch { return ""; }
}

/** First Contact, the game before Frontier, is gone (Kevin, 2026-12-22). Clear what it left in this browser. */
export function forgetFirstContact() {
  try { for (const k of ["afternet.save.v1", "afternet.clock.v1", "afternet.mode.v1"]) localStorage.removeItem(k); } catch { /* ignore */ }
}
