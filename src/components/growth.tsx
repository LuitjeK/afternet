"use client";

// Growth chart (A4): production per hour over the days you played, from the save's history.

import { useGame } from "./state";
import { fmt } from "./ui";

const SERIES = [
  { k: "metals", label: "Metals", color: "#b9c3cf" },
  { k: "minerals", label: "Minerals", color: "#7796c8" },
  { k: "data", label: "Data", color: "#d6a75c" },
] as const;

export function GrowthChart({ height = 150 }: { height?: number }) {
  const g = useGame();
  const start = g.save.createdAt;
  const pts = [...g.v.history, { at: g.now, metals: g.rates.metals, minerals: g.rates.minerals, data: g.rates.data }];
  if (pts.length < 2) return <div className="empty">Your growth will show here once you build.</div>;
  const W = 320, H = height, P = { l: 34, r: 8, t: 10, b: 20 };
  const t0 = start, t1 = Math.max(g.now, t0 + 3_600_000);
  const max = Math.max(10, ...pts.flatMap((p) => [p.metals, p.minerals, p.data]));
  const x = (t: number) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v: number) => H - P.b - (v / max) * (H - P.t - P.b);
  // Step lines: a rate holds until the next change.
  const path = (k: "metals" | "minerals" | "data") => pts.map((p, i) => `${i ? `H${x(p.at).toFixed(1)}V` : `M${x(p.at).toFixed(1)} `}${y(p[k]).toFixed(1)}`).join(" ");
  const days = (t1 - t0) / 86_400_000;
  const first = pts[0], last = pts[pts.length - 1];
  return (
    <figure className="growth" style={{ margin: 0 }}>
      <figcaption className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
        Production per hour. Metals went from {fmt(first.metals)} to <b className="teal">{fmt(last.metals)}</b>, Data from {fmt(first.data)} to <b className="gold">{fmt(last.data)}</b>.
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Production per hour over time">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="#ffffff12" />
            <text x={P.l - 4} y={y(max * f) + 3} textAnchor="end" className="axis">{fmt(max * f)}</text>
          </g>
        ))}
        {SERIES.map((s) => <path key={s.k} d={path(s.k)} fill="none" stroke={s.color} strokeWidth="2" />)}
        <text x={P.l} y={H - 4} className="axis">day 1</text>
        <text x={W - P.r} y={H - 4} textAnchor="end" className="axis">day {Math.max(1, Math.ceil(days))}</text>
      </svg>
      <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
        {SERIES.map((s) => <span key={s.k}><span className="dot" style={{ color: s.color }} /> {s.label}</span>)}
      </div>
    </figure>
  );
}
