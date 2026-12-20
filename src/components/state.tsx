"use client";

// Client game state. The server sends a Snapshot; between server round-trips the client
// predicts production and timers with the same pure functions the server uses (src/game/economy).
// The client never decides anything: every change goes through a server action.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hourlyRates, storageCap } from "@/game/config";
import { settle, type Job } from "@/game/economy";
import type { Snapshot } from "@/game/snapshot";
import * as A from "@/server/game/actions";
import { supabaseBrowser } from "@/lib/supabase/client";

export type View = "command" | "planet" | "research" | "galaxy" | "explore" | "comms" | "archive" | "profile" | "org" | "more";
export const VIEWS: View[] = ["command", "planet", "research", "galaxy", "explore", "comms", "archive", "profile", "org", "more"];

type Result = A.Result;

function useGameState(initial: Snapshot) {
  const [snap, setSnap] = useState(initial);
  const [skew] = useState(() => initial.serverNow - Date.now());
  const [now, setNow] = useState(() => Date.now() + skew);
  const [view, setViewState] = useState<View>("command");
  const [channel, setChannelState] = useState(initial.channels[0]?.id ?? "");
  const [focusSystem, setFocusSystem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "error" | "ok" } | null>(null);
  const [online, setOnline] = useState<string[]>([]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(id);
  }, [skew]);

  // Hash routing (#galaxy, #comms …): linkable views, working back button.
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

  const apply = useCallback((r: Result, okText?: string) => {
    if (r.snapshot) setSnap(r.snapshot);
    if (!r.ok) setToast({ text: r.error, tone: "error" });
    else if (okText) setToast({ text: okText, tone: "ok" });
    return r.ok;
  }, []);

  const run = useCallback(async (fn: () => Promise<Result>, okText?: string) => {
    setPending(true);
    try {
      return apply(await fn(), okText);
    } catch {
      setToast({ text: "Connection lost. Try again.", tone: "error" });
      return false;
    } finally {
      setPending(false);
    }
  }, [apply]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  // Refresh from the server when something we know about finishes, and every minute for the rest of the universe.
  const nextDue = useMemo(() => {
    const times = [...snap.queues.map((q) => q.finishesAt), ...snap.missions.map((m) => m.arrivesAt)];
    return times.length ? Math.min(...times) : Infinity;
  }, [snap]);
  const refreshing = useRef(false);
  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try { apply(await A.refresh()); } catch { /* offline: try again later */ } finally { refreshing.current = false; }
  }, [apply]);
  useEffect(() => {
    if (now >= nextDue + 1000) {
      const id = setTimeout(refresh, 0);
      return () => clearTimeout(id);
    }
  }, [now, nextDue, refresh]);
  useEffect(() => {
    const id = setInterval(refresh, 60_000);
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onFocus); };
  }, [refresh]);

  // Realtime: new chat messages and archive entries; presence for "who's online".
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb.channel("afternet-live", { config: { presence: { key: snap.me.alias } } })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload: { new: unknown }) => {
        const m = payload.new as { id: number; channel_id: string; author_alias: string | null; body: string; card: { title: string; location: string } | null; created_at: string };
        setSnap((s) => {
          const list = s.messages[m.channel_id];
          if (!list || list.some((x) => x.id === m.id)) return s;
          const line = { id: m.id, at: Date.parse(m.created_at), from: m.author_alias ?? undefined, text: m.body, card: m.card ?? undefined };
          return {
            ...s,
            messages: { ...s.messages, [m.channel_id]: [...list, line] },
            channels: s.channels.map((c) => (c.id === m.channel_id && m.author_alias !== s.me.alias ? { ...c, unread: c.unread + 1 } : c)),
          };
        });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "archive" }, (payload: { new: unknown }) => {
        const a = payload.new as { id: number; kind: string; text: string; at: string };
        setSnap((s) => (s.archive.some((x) => x.id === a.id) ? s : { ...s, archive: [{ id: a.id, kind: a.kind, text: a.text, at: Date.parse(a.at) }, ...s.archive].slice(0, 60) }));
      })
      .on("presence", { event: "sync" }, () => setOnline(Object.keys(ch.presenceState())))
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") ch.track({ at: Date.now() });
      });
    return () => { sb.removeChannel(ch); };
  }, [snap.me.alias]);

  const setChannel = useCallback((id: string) => {
    setChannelState(id);
    setSnap((s) => ({ ...s, channels: s.channels.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) }));
    A.markRead(id).catch(() => {});
  }, []);

  // Predicted live state (identical maths to the server).
  const jobs: Job[] = snap.queues.map((q) => ({ id: q.id, kind: q.kind, target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt }));
  const live = settle({ stock: snap.stock, at: snap.stockAt, levels: snap.levels, tech: snap.tech }, jobs, Math.max(now, snap.stockAt)).state;
  const rates = hourlyRates(live.levels, live.tech);
  const cap = storageCap(live.levels.storage_depot ?? 0);
  const canAfford = (c: Partial<Record<"metals" | "minerals" | "data", number>>) =>
    (Object.keys(c) as ("metals" | "minerals" | "data")[]).every((k) => live.stock[k] >= (c[k] ?? 0));

  const activeQueue = (kind: "building" | "research" | "probe") => snap.queues.find((q) => q.kind === kind && q.finishesAt > now) ?? null;
  const missions = snap.missions.filter((m) => m.arrivesAt > now - 2000);
  const probesDocked = snap.probes.filter((p) => p.status === "docked").length;

  return {
    snap, now, view, setView, channel, setChannel, focusSystem, setFocusSystem, pending, toast, setToast, online,
    stock: live.stock, levels: live.levels, tech: live.tech, rates, cap, canAfford, activeQueue, missions, probesDocked,
    run, refresh,
    actions: A,
  };
}

type Game = ReturnType<typeof useGameState>;
const Ctx = createContext<Game | null>(null);

export function GameProvider({ initial, children }: { initial: Snapshot; children: ReactNode }) {
  const game = useGameState(initial);
  return <Ctx.Provider value={game}>{children}</Ctx.Provider>;
}

export function useGame() {
  const g = useContext(Ctx);
  if (!g) throw new Error("useGame outside GameProvider");
  return g;
}
