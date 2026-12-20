"use client";

// Prototype state. Mirrors the server's "settle on touch" model: amounts are stored with the
// timestamp they were valid at, and current values are derived from rates × elapsed time.
// In Phase 3 every mutation here becomes a server action; this file is then replaced.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BUILDINGS, TECHS, buildingCost, buildingSeconds, hourlyRates, storageCap, techCost, type BuildingId, type Cost, type Levels, type Stock } from "@/game/config";
import * as M from "@/game/mock";

export type View = "command" | "planet" | "research" | "galaxy" | "explore" | "comms" | "archive" | "profile" | "org" | "more";
export const VIEWS: View[] = ["command", "planet", "research", "galaxy", "explore", "comms", "archive", "profile", "org", "more"];

interface Timed { startedAt: number; endsAt: number }
interface BuildJob extends Timed { building: BuildingId; targetLevel: number }
interface ResearchJob extends Timed { tech: string; targetLevel: number }
export interface LiveMission extends M.Mission, Timed {}

const MIN = 60_000;

function settle(prev: S, now: number): S {
  let next = prev;
  if (prev.build && prev.build.endsAt <= now) {
    const stock = current(prev, prev.build.endsAt, hourlyRates(prev.levels));
    next = { ...next, stock, stockAt: prev.build.endsAt, levels: { ...prev.levels, [prev.build.building]: prev.build.targetLevel }, build: null };
  }
  if (prev.researchJob && prev.researchJob.endsAt <= now) {
    next = { ...next, research: { ...next.research, [prev.researchJob.tech]: prev.researchJob.targetLevel }, researchJob: null };
  }
  return next;
}

function initial(t0: number) {
  const timed = (endsInMin: number, totalMin: number): Timed => ({ startedAt: t0 - (totalMin - endsInMin) * MIN, endsAt: t0 + endsInMin * MIN });
  return {
    levels: { ...M.LEVELS } as Levels,
    stock: { ...M.STOCK },
    stockAt: t0,
    research: { ...M.RESEARCH } as Record<string, number>,
    build: { building: M.BUILD_QUEUE.building, targetLevel: M.BUILD_QUEUE.targetLevel, ...timed(M.BUILD_QUEUE.endsInMin, M.BUILD_QUEUE.totalMin) } as BuildJob | null,
    researchJob: { tech: M.RESEARCH_QUEUE.tech, targetLevel: M.RESEARCH_QUEUE.targetLevel, ...timed(M.RESEARCH_QUEUE.endsInMin, M.RESEARCH_QUEUE.totalMin) } as ResearchJob | null,
    missions: M.MISSIONS.map((m) => ({ ...m, ...timed(m.endsInMin, m.totalMin) })) as LiveMission[],
    messages: structuredClone(M.MESSAGES),
  };
}

type S = ReturnType<typeof initial>;

function useGameState() {
  const [s, setS] = useState<S>(() => initial(Date.now()));
  const [now, setNow] = useState(() => Date.now());
  // One clock for the whole client; completes finished jobs (the server's settle() does this for real).
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setS((prev) => settle(prev, t));
    }, 1000);
    return () => clearInterval(id);
  }, []);
  const [view, setViewState] = useState<View>("command");
  const [channel, setChannel] = useState("universe");
  const [focusSystem, setFocusSystem] = useState<string | null>(null);

  // Hash routing (#galaxy, #comms …) so views are linkable and the back button works.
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

  const rates = useMemo(() => hourlyRates(s.levels), [s.levels]);
  const cap = storageCap(s.levels.storage_depot);
  const stock = current(s, now, rates);

  const canAfford = (c: Cost) => (Object.keys(c) as Stock[]).every((k) => (stock[k] ?? 0) >= (c[k] ?? 0));
  const pay = (c: Cost) => {
    const after = { ...stock };
    for (const k of Object.keys(c) as Stock[]) after[k] -= c[k] ?? 0;
    return after;
  };

  const upgrade = (id: BuildingId) => {
    const def = BUILDINGS.find((b) => b.id === id)!;
    const target = s.levels[id] + 1;
    const cost = buildingCost(def, target);
    if (s.build || !canAfford(cost)) return;
    const secs = buildingSeconds(def, target);
    setS({ ...s, stock: pay(cost), stockAt: now, build: { building: id, targetLevel: target, startedAt: now, endsAt: now + secs * 1000 } });
  };

  const startResearch = (tech: string) => {
    const def = TECHS.find((t) => t.id === tech)!;
    const target = (s.research[tech] ?? 0) + 1;
    const cost = techCost(def, target);
    if (s.researchJob || !canAfford(cost) || target > def.max) return;
    setS({ ...s, stock: pay(cost), stockAt: now, researchJob: { tech, targetLevel: target, startedAt: now, endsAt: now + def.baseSeconds * 1000 * 1.8 ** (target - 1) } });
  };

  const launch = (m: Omit<M.Mission, "id" | "endsInMin">) => {
    setS({ ...s, missions: [...s.missions, { ...m, id: `m${now}`, endsInMin: m.totalMin, startedAt: now, endsAt: now + m.totalMin * MIN }] });
  };

  const send = (ch: string, text: string, card?: M.ChatLine["card"]) => {
    const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    setS({ ...s, messages: { ...s.messages, [ch]: [...(s.messages[ch] ?? []), { at, from: M.PLAYER.alias, text, card }] } });
  };

  const probesTotal = s.levels.probe_bay;
  const probesFree = Math.max(0, probesTotal - s.missions.filter((m) => m.endsAt > now).length);

  return { ...s, now, view, setView, channel, setChannel, focusSystem, setFocusSystem, rates, cap, stock, canAfford, upgrade, startResearch, launch, send, probesTotal, probesFree };
}

function current(s: Pick<S, "stock" | "stockAt" | "levels">, at: number, rates: ReturnType<typeof hourlyRates>) {
  const h = Math.max(0, at - s.stockAt) / 3_600_000;
  const cap = storageCap(s.levels.storage_depot);
  const grow = (k: Stock) => Math.min(Math.max(cap, s.stock[k]), s.stock[k] + rates[k] * h);
  return { metals: grow("metals"), minerals: grow("minerals"), data: grow("data") };
}

type Game = ReturnType<typeof useGameState>;
const Ctx = createContext<Game | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const game = useGameState();
  return <Ctx.Provider value={game}>{children}</Ctx.Provider>;
}

export function useGame() {
  const g = useContext(Ctx);
  if (!g) throw new Error("useGame outside GameProvider");
  return g;
}
