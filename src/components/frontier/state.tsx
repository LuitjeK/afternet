"use client";

// Client state of the running game. The save lives in the browser,
// every change goes through the pure engine (src/game/frontier/engine.ts), then is written to localStorage.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { hourlyRates, storageCap, type Cost, type Stock } from "@/game/config";
import { settle, type Amounts, type Job } from "@/game/economy";
import * as F from "@/game/frontier/engine";
import { economyExtra } from "@/game/frontier/colonies";
import type { Need } from "@/game/frontier/needs";
import { useDeviceSync } from "./sync";
import { fclockFor, gameTime, persistFrontier, setSpeed as clockSpeed, type Clock, type FTransfer } from "@/game/storage";

export type FView = "command" | "base" | "realm" | "projects" | "factions" | "research" | "sector" | "fleet" | "reports" | "profile";
export const FVIEWS: FView[] = ["command", "base", "realm", "projects", "factions", "research", "sector", "fleet", "reports", "profile"];

/** Long enough away (game time) to deserve a report on return. */
const AWAY_MS = 30 * 60_000;
export interface Brief { at: number; until: number; stock: Amounts; now: Amounts }
function briefingFor(s: F.FSave, visit: F.FSave["visit"], now: number): Brief | null {
  return visit && now - visit.at > AWAY_MS ? { at: visit.at, until: now, stock: visit.stock, now: s.stock } : null;
}

function useFrontierState(initialSave: F.FSave, initialClock: Clock) {
  const [save, setSave] = useState(initialSave);
  const [clock, setClock] = useState(initialClock);
  const [now, setNow] = useState(() => gameTime(initialClock));
  const [view, setViewState] = useState<FView>("sector");
  const [target, setTarget] = useState<string | null>(null);
  /** The system picked on the map. Kept here, so the mission can point at one from any screen. */
  const [system, setSystem] = useState<number | null>(null);
  /** The requirement you tapped, so the screen it leads to can point at it. Gone as soon as you go elsewhere. */
  const [seek, setSeek] = useState<Need | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "error" | "ok" } | null>(null);
  const [briefing, setBriefing] = useState(() => briefingFor(initialSave, initialSave.visit, gameTime(initialClock)));
  const [calm, setCalmState] = useState(() => { try { return localStorage.getItem("afternet.calm") === "1"; } catch { return false; } });
  const setCalm = useCallback((on: boolean) => { setCalmState(on); try { localStorage.setItem("afternet.calm", on ? "1" : "0"); } catch { /* only a preference */ } }, []);
  const saveRef = useRef(save);
  const clockRef = useRef(clock);
  useEffect(() => { saveRef.current = save; clockRef.current = clock; }, [save, clock]);

  useEffect(() => {
    if (!persistFrontier(save, clock)) queueMicrotask(() => setToast({ text: "This browser won't let the game save. Copy your save code in Profile.", tone: "error" }));
  }, [save, clock]);
  useEffect(() => {
    let left: F.FSave["visit"] = null;
    const leave = () => {
      const t = gameTime(clockRef.current);
      left = { at: t, stock: F.advance(saveRef.current, t).stock };
      persistFrontier({ ...saveRef.current, lastVisit: t, visit: left }, clockRef.current);
    };
    // A phone often keeps the page in memory, so coming back doesn't always reload it.
    const hidden = () => {
      if (document.visibilityState === "hidden") return leave();
      const t = gameTime(clockRef.current);
      const s = F.advance(saveRef.current, t);
      saveRef.current = s;
      setSave(s);
      setNow(t);
      const b = briefingFor(s, left, t);
      if (b) setBriefing(b);
    };
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => { removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", hidden); };
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const t = gameTime(clockRef.current);
      setNow(t);
      if (t >= F.nextEventAt(saveRef.current)) setSave((s) => F.advance(s, t));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1) as FView;
      setViewState(FVIEWS.includes(h) ? h : "sector");
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const setView = useCallback((v: FView) => {
    if (location.hash !== `#${v}`) location.hash = v;
    setViewState(v);
    setTarget(null);
    setSystem(null);
    setSeek(null);
    window.scrollTo({ top: 0 });
  }, []);
  /** To the place where you can get what something needs. */
  const goGet = useCallback((n: Need) => {
    if ("never" in n) return;
    setView("area" in n ? "research" : "base");
    setSeek({ ...n });
  }, [setView]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const replaceSave = useCallback((t: FTransfer) => {
    const c = fclockFor(t);
    clockRef.current = c;
    setClock(c);
    const next = F.advance(t.save, gameTime(c));
    saveRef.current = next;
    setSave(next);
    setNow(gameTime(c));
    const b = briefingFor(next, t.save.visit, gameTime(c));
    if (b) setBriefing(b);
  }, []);

  const sync = useDeviceSync(saveRef, clockRef, replaceSave);
  const { acted } = sync;

  const run = useCallback((fn: (s: F.FSave, now: number) => F.FSave, okText?: string) => {
    const t = gameTime(clockRef.current);
    try {
      // Advance once more, so what you did is heard right away.
      const next = F.advance(fn(saveRef.current, t), t);
      saveRef.current = next;
      setSave(next);
      setNow(t);
      acted();
      if (okText) setToast({ text: okText, tone: "ok" });
      return true;
    } catch (e) {
      setToast({ text: e instanceof F.GameError ? e.message : "Something went wrong. Nothing was spent.", tone: "error" });
      if (!(e instanceof F.GameError)) console.error(e);
      return false;
    }
  }, [acted]);

  const setSpeed = useCallback((speed: number) => {
    const t = Date.now();
    setSave(F.advance(saveRef.current, gameTime(clockRef.current, t)));
    setClock((c) => clockSpeed(c, speed, t));
  }, []);

  // Live values between engine steps.
  const jobs: Job[] = save.queues.filter((q) => q.kind === "building").map((q) => ({ id: q.id, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const extra = economyExtra(save);
  const live = settle({ stock: save.stock, at: save.stockAt, levels: save.levels as never }, jobs, Math.max(now, save.stockAt), extra).state;
  const levels = live.levels as unknown as Record<string, number>;
  const home = hourlyRates(live.levels);
  const total = (k: Stock) => Math.round(home[k] * extra.mult[k] + extra.flat[k]);
  const rates = { metals: total("metals"), minerals: total("minerals"), data: total("data"), energy: home.energy };
  const cap = storageCap(levels.storage_depot ?? 0) * extra.cap;
  const canAfford = (c: Cost) => (Object.keys(c) as Stock[]).every((k) => live.stock[k] >= (c[k] ?? 0));
  const queue = (kind: F.FQueue["kind"]) => save.queues.filter((q) => q.kind === kind && q.finishesAt > now);

  return { save, now, view, setView, target, setTarget, system, setSystem, seek, goGet, toast, setToast, stock: live.stock, levels, rates, cap, canAfford, queue, briefing, setBriefing, run, speed: clock.speed, setSpeed, replaceSave, sync, calm, setCalm };
}

type Frontier = ReturnType<typeof useFrontierState>;
const Ctx = createContext<Frontier | null>(null);

export function FrontierProvider({ save, clock, children }: { save: F.FSave; clock: Clock; children: ReactNode }) {
  const f = useFrontierState(save, clock);
  return <Ctx.Provider value={f}>{children}</Ctx.Provider>;
}

export function useFrontier() {
  const f = useContext(Ctx);
  if (!f) throw new Error("useFrontier outside FrontierProvider");
  return f;
}
