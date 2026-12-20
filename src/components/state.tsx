"use client";

// Client game state for the singleplayer version. The save lives in the browser; every change
// goes through the pure engine in src/game/local.ts, then is written to localStorage.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hourlyRates, probeSlots, storageCap, type Stock } from "@/game/config";
import { settle, type Job } from "@/game/economy";
import * as L from "@/game/local";
import { clockFor, gameTime, persist, setSpeed as clockSpeed, type Clock, type Transfer } from "@/game/storage";

export type View = "command" | "planet" | "research" | "galaxy" | "explore" | "codex" | "archive" | "profile" | "more";
export const VIEWS: View[] = ["command", "planet", "research", "galaxy", "explore", "codex", "archive", "profile", "more"];

function useGameState(initialSave: L.Save, initialClock: Clock) {
  const [save, setSave] = useState(initialSave);
  const [clock, setClock] = useState(initialClock);
  const [now, setNow] = useState(() => gameTime(initialClock));
  const [view, setViewState] = useState<View>("command");
  const [focusSystem, setFocusSystem] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "error" | "ok" } | null>(null);
  const saveRef = useRef(save);
  const clockRef = useRef(clock);
  useEffect(() => { saveRef.current = save; clockRef.current = clock; }, [save, clock]);

  // Persist on every change, and remember when we were last here.
  useEffect(() => {
    if (!persist(save, clock)) queueMicrotask(() => setToast({ text: "This browser won't let the game save. Copy your save code in Profile.", tone: "error" }));
  }, [save, clock]);
  useEffect(() => {
    const leave = () => persist({ ...saveRef.current, lastVisit: gameTime(clockRef.current) }, clockRef.current);
    const hidden = () => document.visibilityState === "hidden" && leave();
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => { removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", hidden); };
  }, []);

  // One clock. When something is due, advance the save.
  useEffect(() => {
    const id = setInterval(() => {
      const t = gameTime(clockRef.current);
      setNow(t);
      if (t >= L.nextEventAt(saveRef.current)) setSave((s) => L.advance(s, t));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Hash routing (#galaxy …): linkable views, working back button.
  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1) as View;
      setViewState(VIEWS.includes(h) ? h : "command");
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const setView = useCallback((v: View) => {
    if (location.hash !== `#${v}`) location.hash = v;
    setViewState(v);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Run a player action through the engine. Returns true on success. */
  const run = useCallback((fn: (s: L.Save, now: number) => L.Save, okText?: string) => {
    const t = gameTime(clockRef.current);
    try {
      const next = fn(saveRef.current, t);
      saveRef.current = next;
      setSave(next);
      setNow(t);
      if (okText) setToast({ text: okText, tone: "ok" });
      return true;
    } catch (e) {
      setToast({ text: e instanceof L.GameError ? e.message : "Something went wrong. Nothing was spent.", tone: "error" });
      if (!(e instanceof L.GameError)) console.error(e);
      return false;
    }
  }, []);

  const setSpeed = useCallback((speed: number) => {
    const t = Date.now();
    const s = L.advance(saveRef.current, gameTime(clockRef.current, t));
    setSave(s);
    setClock((c) => clockSpeed(c, speed, t));
  }, []);

  const replaceSave = useCallback((t: Transfer) => {
    const c = clockFor(t);
    clockRef.current = c;
    setClock(c);
    const next = L.advance(t.save, gameTime(c));
    saveRef.current = next;
    setSave(next);
  }, []);

  const v = useMemo(() => L.view(save, now), [save, now]);

  // Live values between engine steps (same maths as the engine).
  const jobs: Job[] = save.queues.map((q) => ({ id: q.id, kind: q.kind, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const live = settle({ stock: save.stock, at: save.stockAt, levels: save.levels, tech: save.tech }, jobs, Math.max(now, save.stockAt)).state;
  const rates = hourlyRates(live.levels, live.tech);
  const cap = storageCap(live.levels.storage_depot ?? 0);
  const canAfford = (c: Partial<Record<Stock, number>>) => (Object.keys(c) as Stock[]).every((k) => live.stock[k] >= (c[k] ?? 0));
  const activeQueue = (kind: L.QueueItem["kind"]) => save.queues.find((q) => q.kind === kind && q.finishesAt > now) ?? null;
  const probesDocked = v.probes.filter((p) => p.status === "docked").length;
  const slots = probeSlots(live.levels, live.tech);

  return {
    save, v, now, view, setView, focusSystem, setFocusSystem, toast, setToast,
    stock: live.stock, levels: live.levels, tech: live.tech, rates, cap, canAfford, activeQueue, missions: v.missions, probesDocked,
    slots, run, speed: clock.speed, setSpeed, replaceSave,
  };
}

type Game = ReturnType<typeof useGameState>;
const Ctx = createContext<Game | null>(null);

export function GameProvider({ save, clock, children }: { save: L.Save; clock: Clock; children: ReactNode }) {
  const game = useGameState(save, clock);
  return <Ctx.Provider value={game}>{children}</Ctx.Provider>;
}

export function useGame() {
  const g = useContext(Ctx);
  if (!g) throw new Error("useGame outside GameProvider");
  return g;
}
