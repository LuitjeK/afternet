"use client";

// Linking devices on screen, and the hook that keeps them level (rules in src/game/sync.ts).

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { FSave } from "@/game/frontier/engine";
import { dayNumber } from "@/game/frontier/season";
import { exportCode, gameTime, type Clock, type FTransfer } from "@/game/storage";
import { loadLink, newCode, readCode, server, showCode, storeLink, syncOnce, type Link } from "@/game/sync";
import { Panel, duration } from "../ui";
import { useFrontier } from "./state";

export type SyncStatus = "off" | "busy" | "level" | "offline" | "newer";
const EVERY_MS = 30_000, AFTER_ACTION_MS = 2_500;

export function useDeviceSync(save: RefObject<FSave>, clock: RefObject<Clock>, take: (g: FTransfer) => void) {
  const [link, setLink] = useState<Link | null>(loadLink);
  const [status, setStatus] = useState<SyncStatus>(link ? "busy" : "off");
  const [conflict, setConflict] = useState<{ rev: number; game: FTransfer } | null>(null);
  const ref = useRef(link), busy = useRef(false), actions = useRef(0), held = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const keep = useCallback((l: Link | null) => { ref.current = l; storeLink(l); setLink(l); }, []);
  // What we send carries your visit, so the other device can tell you what happened since.
  const body = useCallback(() => {
    const t = gameTime(clock.current), s = save.current;
    return exportCode({ ...s, lastVisit: t, visit: { at: t, stock: s.stock } }, t);
  }, [clock, save]);

  const sync = useCallback(async (known?: number) => {
    const l = ref.current;
    if (!l || busy.current || (held.current && known === undefined)) return;
    busy.current = true;
    const before = actions.current;
    try {
      const o = await syncOnce(server, l, body, known);
      if (ref.current?.code !== l.code) return;
      const acted = actions.current !== before;
      if (o.kind === "newer") { setStatus("newer"); return; }
      // What is there has ended, so this season goes on top of it.
      if (o.kind === "old") { const r = await server.push(l.code, o.rev, await body()); if (r.ok) { keep({ code: l.code, rev: r.rev, dirty: actions.current !== before }); setStatus("level"); } return; }
      if (o.kind === "conflict" || (o.kind === "take" && acted)) { held.current = true; setConflict({ rev: o.rev, game: o.game }); }
      else {
        if (o.kind === "take") take(o.game);
        keep({ code: l.code, rev: o.rev, dirty: o.kind === "sent" ? acted : o.kind === "take" ? false : ref.current!.dirty });
      }
      setStatus("level");
    } catch { setStatus("offline"); } finally { busy.current = false; }
  }, [body, keep, take]);

  /** Call after everything the player does. */
  const acted = useCallback(() => {
    if (!ref.current) return;
    actions.current++;
    if (!ref.current.dirty) keep({ ...ref.current, dirty: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void sync(), AFTER_ACTION_MS);
  }, [keep, sync]);

  useEffect(() => {
    const first = setTimeout(() => void sync(), 0);
    const id = setInterval(() => { if (document.visibilityState === "visible") void sync(); }, EVERY_MS);
    const seen = () => {
      const l = ref.current;
      if (document.visibilityState === "visible") return void sync();
      // Leaving: send what is new, and also when test speed took this game ahead of the other device.
      if (l && !held.current && (l.dirty || clock.current.speed !== 1)) void body().then((b) => server.push(l.code, l.rev, b, true)).then((r) => { if (r.ok && ref.current?.code === l.code) keep({ ...ref.current, rev: r.rev, dirty: false }); }).catch(() => {});
    };
    document.addEventListener("visibilitychange", seen);
    return () => { clearTimeout(first); clearInterval(id); clearTimeout(timer.current); document.removeEventListener("visibilitychange", seen); };
  }, [sync, body, clock, keep]);

  const start = useCallback(() => { keep({ code: newCode(), rev: 0, dirty: true }); setStatus("busy"); void sync(); }, [keep, sync]);
  const stop = useCallback(() => { keep(null); held.current = false; setConflict(null); setStatus("off"); }, [keep]);
  /** Settle a conflict: keep this device's game, or take the other one. */
  const settle = useCallback((mine: boolean) => {
    if (!conflict || !ref.current) return;
    held.current = false;
    setConflict(null);
    if (mine) { keep({ ...ref.current, rev: conflict.rev, dirty: true }); void sync(); }
    else { take(conflict.game); keep({ ...ref.current, rev: conflict.rev, dirty: false }); }
  }, [conflict, keep, sync, take]);
  return { link, status, conflict, start, stop, settle, acted, join: useCallback((l: Link) => { keep(l); held.current = false; setConflict(null); setStatus("level"); }, [keep]) };
}

/** Fetch the game behind a code. Returns a sentence when that fails. */
async function fetchGame(input: string): Promise<{ link: Link; game: FTransfer } | string> {
  const code = readCode(input);
  if (!code) return "A link code has 16 letters and digits.";
  try {
    // Never sends anything: a wrong code must not start a new game on the server.
    const there = await server.pull(code, 0);
    if (!there?.body) return "No game found behind this code. Check it on the other device.";
    const o = await syncOnce({ ...server, pull: async () => there }, { code, rev: 0, dirty: false }, async () => "");
    if (o.kind === "old") return "That season was from an earlier version and has ended. Start a new one here, and link your other device to it.";
    return o.kind === "take" ? { link: { code, rev: o.rev, dirty: false }, game: o.game } : "That game was saved by a newer version. Reload this page first.";
  } catch { return "Can't reach the server now. Try again in a moment."; }
}

export function JoinForm({ onJoin, note }: { onJoin: (l: Link, g: FTransfer) => void; note?: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await fetchGame(text); setBusy(false); if (typeof r === "string") setError(r); else onJoin(r.link, r.game); }}>
      <div className="join">
        <input className="field mono" aria-label="Link code" placeholder="XXXX-XXXX-XXXX-XXXX" value={text} maxLength={24} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setError(""); }} />
        <button className="btn" disabled={busy || !text.trim()}>{busy ? "Looking…" : "Link"}</button>
      </div>
      {error ? <p className="err" role="alert" style={{ margin: "8px 0 0" }}>{error}</p> : note && <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>{note}</p>}
    </form>
  );
}

const STATUS: Record<SyncStatus, string> = { off: "", busy: "Linking…", level: "Up to date.", offline: "The server can't be reached. You can keep playing here; it catches up by itself.", newer: "The other device runs a newer version. Reload this page." };

export function SyncPanel() {
  const g = useFrontier(), y = g.sync;
  const [sure, setSure] = useState(false);
  if (!y.link) return (
    <Panel title="Same game on every device" className="span2">
      <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>Link your phone and computer once, and you always continue the same season. The game itself keeps working without a connection.</p>
      <button className="btn primary" onClick={y.start}>Get a link code</button>
      <h3 className="sub-h">Already have a code?</h3>
      <JoinForm note="The game behind the code replaces the one on this device." onJoin={(l, t) => { y.join(l); g.replaceSave(t); g.setToast({ text: "Linked. This is the same season now.", tone: "ok" }); }} />
    </Panel>
  );
  return (
    <Panel title="Same game on every device" meta={<span className={y.status === "level" ? "teal" : y.status === "busy" ? "" : "gold"}>{y.status === "level" ? "linked" : y.status}</span>} className="span2">
      <p style={{ fontSize: 13, margin: "0 0 8px" }}>Type this code on your other device: on the start screen, or here in Profile.</p>
      <div className="link-code mono">{showCode(y.link.code)}</div>
      <p className={y.status === "level" ? "muted" : "gold"} style={{ fontSize: 12, margin: "8px 0 10px" }}>{STATUS[y.status]} Keep the code to yourself: whoever has it can play your season.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(showCode(y.link!.code)); g.setToast({ text: "Link code copied.", tone: "ok" }); } catch { g.setToast({ text: "Couldn't copy. Select the code instead.", tone: "error" }); } }}>Copy code</button>
        {!sure ? <button className="btn sm" onClick={() => setSure(true)}>Unlink this device</button> : <><button className="btn sm gold" onClick={() => { y.stop(); setSure(false); }}>Yes, unlink</button><button className="btn sm" onClick={() => setSure(false)}>Stay linked</button></>}
      </div>
    </Panel>
  );
}

/** Both devices did something the other didn't know about. */
export function SyncConflict() {
  const g = useFrontier(), c = g.sync.conflict;
  if (!c) return null;
  const line = (s: FSave, now: number) => `day ${dayNumber(s, now)} · ${Object.keys(s.colonies).length} colonies · ${s.objectivesDone.length} objectives`;
  return (
    <div className="over"><section className="panel event-card" role="alertdialog" aria-label="Which game continues?">
      <div className="panel-h"><h2 className="gold">Both devices went their own way</h2></div>
      <p style={{ margin: "0 0 12px", fontSize: 14 }}>You did something here and on your other device while they couldn&apos;t reach each other. Which season continues? The other one is dropped.</p>
      <div className="offer-grid two">
        <button className="role-opt" onClick={() => g.sync.settle(true)}><b>This device</b><span className="muted">{line(g.save, g.now)}</span></button>
        <button className="role-opt" onClick={() => g.sync.settle(false)}><b>The other device</b><span className="muted">{line(c.game.save, c.game.gameNow)} · last played {duration(Math.max(0, c.game.gameNow - c.game.save.lastVisit))} ago</span></button>
      </div>
    </section></div>
  );
}
