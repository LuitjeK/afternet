"use client";

import type { ReactNode } from "react";
import type { Cost, Stock } from "@/game/config";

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

export function Progress({ startedAt, endsAt, now, tone }: { startedAt: number; endsAt: number; now: number; tone?: "gold" | "blue" }) {
  const pct = Math.min(100, Math.max(0, ((now - startedAt) / (endsAt - startedAt)) * 100));
  return <div className={`bar ${tone ?? ""}`}><i style={{ width: `${pct}%` }} /></div>;
}

export function Panel({ title, meta, children, className = "" }: { title?: ReactNode; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      {(title || meta) && (
        <div className="panel-h">
          <h2>{title}</h2>
          {meta && <span className="mono">{meta}</span>}
        </div>
      )}
      {children}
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

export function PlanetGlyph({ size = 120, hue = "teal" }: { size?: number; hue?: "teal" | "gold" | "blue" }) {
  const c = { teal: ["#55c7b0", "#1b4a44"], gold: ["#d6a75c", "#4a3820"], blue: ["#7796c8", "#23324a"] }[hue];
  const id = `pg-${hue}-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={c[0]} stopOpacity=".9" />
          <stop offset=".55" stopColor={c[1]} />
          <stop offset="1" stopColor="#05080c" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="38" fill={`url(#${id})`} />
      <path d="M26 52c10 4 26 3 40-2s24-4 30 0" stroke="#ffffff22" fill="none" />
      <path d="M24 66c14 3 30 2 46-3s22-3 27 1" stroke="#ffffff14" fill="none" />
      <ellipse cx="60" cy="62" rx="56" ry="11" fill="none" stroke={c[0]} strokeOpacity=".35" transform="rotate(-14 60 62)" />
    </svg>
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

export function name(id: string) {
  return id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
