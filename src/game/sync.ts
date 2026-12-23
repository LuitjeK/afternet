// The same game on every device (Plan 5). Each device keeps playing on its own save; a linked game also has
// a copy on a small server table that only opens with the secret link code. Rules:
// - a device that did nothing new takes over what the other one did;
// - a device with something new sends it, but only on top of the version it knew;
// - if both did something new, you choose. Without a connection the game simply goes on.

import { importFrontierCode, isOldGame, type FTransfer } from "./storage";

const URL = "https://ydomqhzjrmgsgyxjltdu.supabase.co/rest/v1/rpc/";
/** Public by design: it only opens the three functions in supabase/migrations, which all ask for the link code. */
const KEY = "sb_publishable_LZkl1AhXvdclBEO_Qn-J0g_gddocOHX";
const LINK_KEY = "afternet.link.v1";

export interface Link { code: string; /** the version on the server this device knows */ rev: number; /** something happened here since */ dirty: boolean }

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 16 characters, 80 random bits: too many to guess, few enough to type once. */
export function newCode() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => ALPHABET[b % 32]).join("");
}
export const showCode = (code: string) => code.match(/.{4}/g)!.join("-");
/** Accepts small letters, spaces, dashes and the usual mix-ups. */
export function readCode(input: string): string | null {
  const c = input.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "");
  return c.length === 16 && [...c].every((x) => ALPHABET.includes(x)) ? c : null;
}

export function loadLink(): Link | null {
  try { const l = JSON.parse(localStorage.getItem(LINK_KEY) ?? "null") as Link | null; return l && readCode(l.code) ? l : null; } catch { return null; }
}
export function storeLink(l: Link | null) {
  try { if (l) localStorage.setItem(LINK_KEY, JSON.stringify(l)); else localStorage.removeItem(LINK_KEY); } catch { /* the game still works on this device */ }
}

export interface Api {
  pull(code: string, known: number): Promise<{ rev: number; body: string | null; /** seconds since it was sent */ age: number } | null>;
  push(code: string, base: number, body: string, leaving?: boolean): Promise<{ ok: boolean; rev: number }>;
}
async function rpc<T>(fn: string, args: object, keepalive = false): Promise<T> {
  const r = await fetch(URL + fn, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(args), keepalive, signal: keepalive ? undefined : AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`sync ${r.status}`);
  return (await r.json()) as T;
}
const secret = (code: string) => `AFTERNET-${code}`;
export const server: Api = {
  pull: (code, known) => rpc("save_pull", { link: secret(code), known }),
  push: (code, base, body, leaving) => rpc("save_push", { link: secret(code), base, body }, leaving),
};

export type Outcome =
  | { kind: "same" | "sent"; rev: number }
  | { kind: "take"; rev: number; game: FTransfer }
  | { kind: "conflict"; rev: number; game: FTransfer }
  /** Written by a newer version of the game: reload first. */
  | { kind: "newer" }
  /** A season from an earlier version, which has ended: yours may replace it. */
  | { kind: "old"; rev: number };

/** Compare with the server once. `body` is only called when there is something to send. Throws without a connection. */
export async function syncOnce(api: Api, link: Link, body: () => Promise<string>, known = link.rev): Promise<Outcome> {
  const there = await api.pull(link.code, known);
  if (there && there.rev !== known && there.body) {
    const game = await importFrontierCode(there.body);
    if (!game) return (await isOldGame(there.body)) ? { kind: "old", rev: there.rev } : { kind: "newer" };
    // Time went on at 1× since it was sent.
    game.gameNow += there.age * 1000;
    return { kind: link.dirty ? "conflict" : "take", rev: there.rev, game };
  }
  if (there && !link.dirty) return { kind: "same", rev: there.rev };
  const sent = await api.push(link.code, there ? there.rev : 0, await body());
  // Someone was faster: look again next time.
  return sent.ok ? { kind: "sent", rev: sent.rev } : { kind: "same", rev: known };
}
