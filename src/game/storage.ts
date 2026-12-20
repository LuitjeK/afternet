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

// Save codes: "AFN2:" + base64url(gzip(JSON {save, gameNow})).
// gameNow travels with the save, so a game played at 10× or 60× doesn't freeze on the new device.

export interface Transfer { save: Save; gameNow: number }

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

export async function exportCode(save: Save, gameNow: number): Promise<string> {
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
  return `That save code is damaged or incomplete (${m[2].length} characters came through). Copy it again with the Copy save code button and try Paste from clipboard.`;
}

export async function importCode(input: string): Promise<Transfer | null> {
  const m = cleanCode(input);
  if (!m) return null;
  try {
    const bytes = fromB64(m[2]);
    let text: string;
    if (m[1] === "2") text = new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip")));
    else text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text);
    if (m[1] === "1") return isSave(parsed) ? { save: parsed, gameNow: parsed.stockAt } : null;
    return isSave(parsed?.save) ? { save: parsed.save, gameNow: Number(parsed.gameNow) || parsed.save.stockAt } : null;
  } catch {
    return null;
  }
}

/** A clock that continues from the imported game's time (never earlier than anything in the save). */
export function clockFor(t: Transfer, real = Date.now()): Clock {
  return { realAnchor: real, gameAnchor: Math.max(real, t.gameNow, t.save.stockAt), speed: 1 };
}

/** Read the clipboard on a tap (iOS shows a "Paste" bubble). Returns "" if not allowed. */
export async function readClipboard() {
  try { return (await navigator.clipboard.readText()) ?? ""; } catch { return ""; }
}
