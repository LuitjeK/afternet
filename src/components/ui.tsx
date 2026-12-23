"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { Cost, Stock } from "@/game/config";
import { IconChevron } from "./icons";

const PHONE = "(max-width: 899px)";
const SIDE = "(min-width: 1240px)";
const watch = (query: string) => (cb: () => void) => {
  const m = matchMedia(query);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const onPhoneChange = watch(PHONE), onSideChange = watch(SIDE);
/** The phone layout: one column, tab bar at the bottom, panels that fold. Same width as in globals.css. */
export const usePhone = () => useSyncExternalStore(onPhoneChange, () => matchMedia(PHONE).matches, () => false);
/** Room for the fixed column on the right (side.tsx). Same width as in globals.css. */
export const useSide = () => useSyncExternalStore(onSideChange, () => matchMedia(SIDE).matches, () => false);

/** 1,240 · 12.4k · 104k · 1.24m: short enough for the phone's top bar. */
export function short(n: number) {
  const v = Math.floor(n);
  if (v < 10_000) return v.toLocaleString("en-US");
  if (v < 100_000) return `${(Math.floor(v / 100) / 10).toFixed(1)}k`;
  if (v < 1_000_000) return `${Math.floor(v / 1000)}k`;
  return `${(Math.floor(v / 10_000) / 100).toFixed(2)}m`;
}

/** A number on a badge. */
export const badgeCount = (n: number) => (n > 99 ? "99+" : n);

export const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");

export function duration(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

export function Countdown({ endsAt, now }: { endsAt: number; now: number }) {
  return <span className="mono" style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{endsAt <= now ? "complete" : duration(endsAt - now)}</span>;
}

/** How far along something is, 0 to 1. */
export const doneShare = (startedAt: number, endsAt: number, now: number) => Math.min(1, Math.max(0, (now - startedAt) / (endsAt - startedAt)));

export function Progress({ startedAt, endsAt, now, tone }: { startedAt: number; endsAt: number; now: number; tone?: "gold" | "blue" }) {
  return <div className={`bar ${tone ?? ""}`}><i style={{ width: `${doneShare(startedAt, endsAt, now) * 100}%` }} /></div>;
}

/**
 * Panels in columns that each fill up on their own, so a long one leaves no hole beside it. The number says in which column
 * a panel stands: 0 is the wide one. On a phone they simply follow each other, in the order given.
 */
export function Columns({ items }: { items: ([number, ReactNode] | false | null | undefined)[] }) {
  const phone = usePhone(), list = items.filter((x) => !!x);
  if (phone) return <div className="grid g3">{list.map(([, x]) => x)}</div>;
  return <div className="cols">{[0, 1, 2].map((c) => <div key={c} className="col">{list.filter(([at]) => at === c).map(([, x]) => x)}</div>)}</div>;
}

interface PanelProps { title?: ReactNode; meta?: ReactNode; children: ReactNode; className?: string }

/**
 * A panel. With `fold` it can be closed on a phone, and remembers that under this key. `open` is how it
 * starts there; `brief` is what a closed panel still shows. On a desktop it is always open.
 */
export function Panel({ fold, open, brief, ...p }: PanelProps & { fold?: string; open?: boolean; brief?: ReactNode }) {
  const phone = usePhone();
  if (fold && phone) return <FoldPanel key={fold} fold={fold} open={open} brief={brief} {...p} />;
  return (
    <section className={`panel ${p.className ?? ""}`}>
      {(p.title || p.meta) && (
        <div className="panel-h">
          <h2>{p.title}</h2>
          {p.meta && <span className="mono">{p.meta}</span>}
        </div>
      )}
      {p.children}
    </section>
  );
}

const foldKey = (id: string) => `afternet.fold.${id}`;
function FoldPanel({ fold, open: start = false, brief, title, meta, children, className = "" }: PanelProps & { fold: string; open?: boolean; brief?: ReactNode }) {
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(foldKey(fold)); return v === null ? start : v === "1"; } catch { return start; } });
  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(foldKey(fold), open ? "0" : "1"); } catch { /* only a preference */ }
  };
  return (
    <section className={`panel folds ${open ? "" : "shut"} ${className}`}>
      <h2 className="fold-h"><button type="button" aria-expanded={open} onClick={toggle}><span className="grow">{title}</span>{meta && <span className="mono">{meta}</span>}<IconChevron /></button></h2>
      {open ? children : brief}
    </section>
  );
}

export function PageHead({ path, title, sub, children }: { path: string; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <div className="path">afternet://<b>{path}</b></div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </header>
  );
}

const LABEL: Record<Stock, string> = { metals: "Met", minerals: "Min", data: "Data" };

export function CostLine({ cost, have }: { cost: Cost; have: Record<Stock, number> }) {
  return (
    <span className="mono" style={{ fontSize: 12, display: "inline-flex", flexWrap: "wrap", gap: "2px 10px" }}>
      {(Object.keys(cost) as Stock[]).filter((k) => (cost[k] ?? 0) > 0).map((k) => (
        <span key={k} style={{ color: have[k] >= (cost[k] ?? 0) ? "var(--muted)" : "var(--danger)" }}>
          {fmt(cost[k] ?? 0)} {LABEL[k]}
        </span>
      ))}
    </span>
  );
}

export function when(ms: number, now: number) {
  const d = new Date(ms);
  const today = new Date(now);
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return hm;
  const y = new Date(now - 86_400_000);
  if (d.toDateString() === y.toDateString()) return `Yesterday ${hm}`;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${hm}`;
}

export function RewardLine({ reward }: { reward: Partial<Record<Stock, number>> }) {
  const parts = (Object.keys(reward) as Stock[]).filter((k) => (reward[k] ?? 0) > 0).map((k) => `+${fmt(reward[k] ?? 0)} ${k[0].toUpperCase()}${k.slice(1)}`);
  return <span className="mono teal" style={{ fontSize: 12 }}>{parts.join(" · ") || "no resources"}</span>;
}

export const ago = (ms: number) => (ms < 60_000 ? "just now" : `${duration(ms)} ago`);
export const range = ([lo, hi]: [number, number]) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
