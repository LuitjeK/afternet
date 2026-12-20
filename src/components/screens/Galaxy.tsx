"use client";

import { useRef, useState, type PointerEvent } from "react";
import { useGame } from "../state";
import { HOME_SYSTEM, LANES, PLANETS, SIGNALS, SYSTEMS, type StarSystem } from "@/game/mock";
import { jumps, missionMinutes, route } from "@/game/map";
import { PageHead, Panel } from "../ui";
import { IconMinus, IconPlus } from "../icons";

const STAR: Record<StarSystem["star"], string> = { yellow: "#f1d79a", red: "#e08f72", blue: "#9cc0ff", white: "#eef3fa", binary: "#f6e2b0" };
const BASE = { x: 80, y: 150, w: 860, h: 690 };
const byId = (id: string) => SYSTEMS.find((s) => s.id === id)!;

export function GalaxyScreen() {
  const g = useGame();
  const [sel, setSel] = useState<string>(g.focusSystem ?? HOME_SYSTEM);
  const [vb, setVb] = useState(BASE);
  const drag = useRef<{ x: number; y: number; vb: typeof BASE; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const zoom = (f: number) => setVb((v) => {
    const w = Math.min(BASE.w * 1.2, Math.max(260, v.w * f));
    const h = w * (BASE.h / BASE.w);
    return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
  });
  const down = (e: PointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, vb, moved: false }; };
  const move = (e: PointerEvent) => {
    const d = drag.current; const el = svgRef.current;
    if (!d || !el) return;
    const k = d.vb.w / el.clientWidth;
    const dx = (e.clientX - d.x) * k, dy = (e.clientY - d.y) * k;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    setVb({ ...d.vb, x: d.vb.x - dx, y: d.vb.y - dy });
  };
  const up = () => { setTimeout(() => (drag.current = null), 0); };
  const pick = (id: string) => { if (!drag.current?.moved) setSel(id); };

  const inFlight = g.missions.filter((m) => m.endsAt > g.now);
  const known = (s: StarSystem) => s.knowledge !== "unknown";

  return (
    <>
      <PageHead path="galaxy/first-contact" title="The Galaxy" sub="Twelve systems on the lanes we know of. Most of it is still dark. Drag to pan, tap a system for details." />
      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr)", alignItems: "start" }}>
        <div className="grid galaxy-grid">
          <div>
            <div className="galaxy-wrap">
              <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} style={{ aspectRatio: `${BASE.w} / ${BASE.h}` }}
                onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} role="img" aria-label="Galaxy map">
                <defs>
                  <radialGradient id="fog"><stop offset="0" stopColor="#7796c8" stopOpacity=".18" /><stop offset="1" stopColor="#7796c8" stopOpacity="0" /></radialGradient>
                  <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#ffffff07" /></pattern>
                </defs>
                <rect x="-200" y="-200" width="1400" height="1400" fill="url(#grid)" />
                {Array.from({ length: 90 }, (_, i) => (
                  <circle key={i} cx={(i * 397) % 1000} cy={(i * 659 + 120) % 1000} r={i % 7 === 0 ? 1.2 : 0.7} fill="#ffffff" opacity={0.08 + (i % 5) * 0.04} />
                ))}

                {LANES.map(([a, b]) => {
                  const A = byId(a), B = byId(b);
                  const both = known(A) && known(B);
                  return <line key={a + b} x1={A.x} y1={A.y} x2={B.x} y2={B.y} className={`lane ${both ? "known" : ""}`} strokeDasharray={both ? undefined : "2 6"} opacity={both ? 1 : 0.5} />;
                })}

                {inFlight.map((m) => {
                  const path = route(HOME_SYSTEM, m.systemId).map(byId);
                  const d = path.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
                  const t = Math.min(1, (g.now - m.startedAt) / (m.endsAt - m.startedAt));
                  const seg = Math.min(path.length - 2, Math.floor(t * (path.length - 1)));
                  const f = t * (path.length - 1) - seg;
                  const P = path[seg], Q = path[seg + 1] ?? P;
                  return (
                    <g key={m.id}>
                      <path d={d} className="route" />
                      <circle cx={P.x + (Q.x - P.x) * f} cy={P.y + (Q.y - P.y) * f} r="4" fill="var(--teal)" />
                    </g>
                  );
                })}

                {SYSTEMS.map((s) => {
                  const selected = s.id === sel;
                  const sig = SIGNALS.find((x) => x.systemId === s.id);
                  if (s.knowledge === "unknown") {
                    return (
                      <g key={s.id} onClick={() => pick(s.id)} style={{ cursor: "pointer" }}>
                        <circle cx={s.x} cy={s.y} r="34" fill="url(#fog)" />
                        <circle cx={s.x} cy={s.y} r="2" fill="#5b6878" />
                        <text x={s.x} y={s.y + 26} textAnchor="middle" className="sys-label dim" style={{ fontSize: 14 }}>uncharted</text>
                        {selected && <circle cx={s.x} cy={s.y} r="16" fill="none" stroke="var(--muted)" strokeDasharray="3 4" />}
                      </g>
                    );
                  }
                  const r = s.knowledge === "detected" ? 5 : 7;
                  return (
                    <g key={s.id} onClick={() => pick(s.id)} style={{ cursor: "pointer" }}>
                      <circle cx={s.x} cy={s.y} r="26" fill="transparent" />
                      {s.knowledge !== "detected" && <circle cx={s.x} cy={s.y} r={r * 3} fill={STAR[s.star]} opacity=".08" />}
                      <circle cx={s.x} cy={s.y} r={r} fill={s.knowledge === "detected" ? "none" : STAR[s.star]} stroke={STAR[s.star]} strokeOpacity={s.knowledge === "detected" ? 0.7 : 0} strokeWidth="1.5" />
                      {s.star === "binary" && s.knowledge !== "detected" && <circle cx={s.x + 9} cy={s.y - 6} r="3" fill={STAR.red} />}
                      {s.id === HOME_SYSTEM && <circle cx={s.x} cy={s.y} r="13" fill="none" stroke="var(--teal)" strokeWidth="1.2" />}
                      {sig && (
                        <g>
                          <circle cx={s.x + 16} cy={s.y - 14} r="4" fill="var(--gold)" />
                          <circle cx={s.x + 16} cy={s.y - 14} r="8" fill="none" stroke="var(--gold)" className="pulse" />
                        </g>
                      )}
                      {selected && <circle cx={s.x} cy={s.y} r="19" fill="none" stroke="var(--ink)" strokeOpacity=".7" strokeDasharray="3 4" />}
                      <text x={s.x} y={s.y + 34} textAnchor="middle" className={`sys-label ${s.knowledge === "detected" ? "dim" : ""}`}>{s.name}</text>
                    </g>
                  );
                })}
              </svg>
              <div className="map-tools">
                <button className="btn sm" aria-label="Zoom in" onClick={() => zoom(0.8)}><IconPlus /></button>
                <button className="btn sm" aria-label="Zoom out" onClick={() => zoom(1.25)}><IconMinus /></button>
              </div>
            </div>
            <div className="map-legend">
              <span><span className="dot teal" /> home</span>
              <span><span className="dot" style={{ color: "#eef3fa" }} /> scanned</span>
              <span><span className="dot" style={{ color: "transparent", border: "1px solid #9cc0ff" }} /> detected</span>
              <span><span className="dot muted" /> uncharted</span>
              <span><span className="dot gold" /> unknown signal</span>
              <span className="teal">- - probe route</span>
            </div>
          </div>
          <SystemPanel id={sel} />
        </div>
      </div>
    </>
  );
}

function SystemPanel({ id }: { id: string }) {
  const g = useGame();
  const s = byId(id);
  const j = jumps(HOME_SYSTEM, id);
  const optics = g.research.survey_optics ?? 0;
  const planets = PLANETS.filter((p) => p.systemId === id);
  const signals = SIGNALS.filter((x) => x.systemId === id);
  const flying = g.missions.filter((m) => m.endsAt > g.now && m.systemId === id);
  const [sent, setSent] = useState<string | null>(null);

  const send = (kind: "Scan" | "Survey" | "Investigate", target: string, strength = 1) => {
    if (g.probesFree < 1) return;
    g.launch({ kind, target, systemId: id, probe: `Probe KS-${g.probesTotal + 1}`, totalMin: missionMinutes(kind, j, optics, strength) });
    setSent(`${kind} mission launched toward ${target}.`);
  };

  const status = { unknown: "Uncharted", detected: "Detected, not scanned", scanned: "Scanned", surveyed: "Surveyed" }[s.knowledge];

  return (
    <Panel title={s.knowledge === "unknown" ? "Uncharted region" : s.name} meta={`${j} jump${j === 1 ? "" : "s"}`}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        <span className={`chip ${s.knowledge === "scanned" || s.knowledge === "surveyed" ? "teal" : ""}`}>{status}</span>
        {s.knowledge !== "unknown" && <span className="chip">{s.star} star</span>}
        {s.region === "settled" && <span className="chip blue">settled</span>}
      </div>

      {s.knowledge === "unknown" && (
        <p className="muted" style={{ fontSize: 13 }}>Nothing on our instruments yet. Deep Scanning or a scan of a neighbouring system may detect what is out here.</p>
      )}

      {s.knowledge === "detected" && (
        <>
          <p className="muted" style={{ fontSize: 13 }}>Something is there. A scan would reveal its planets and any signals.</p>
          <button className="btn primary" style={{ width: "100%" }} disabled={g.probesFree < 1} onClick={() => send("Scan", s.name)}>
            Scan system · {missionMinutes("Scan", j, optics)} min
          </button>
        </>
      )}

      {(s.knowledge === "scanned" || s.knowledge === "surveyed") && (
        <div className="rows">
          {planets.length === 0 && <div className="empty">No bodies of interest.</div>}
          {planets.map((p) => (
            <div className="row" key={p.id}>
              <span className="grow">
                {p.name} <span className="muted" style={{ fontSize: 12 }}>· {p.kind}</span>
                <div className="muted" style={{ fontSize: 12 }}>{p.owner ? `home of ${p.owner}` : p.knowledge === "surveyed" ? "surveyed" : "not surveyed"}</div>
              </span>
              {!p.owner && p.knowledge !== "surveyed" && (
                <button className="btn sm" disabled={g.probesFree < 1} onClick={() => send("Survey", p.name)}>Survey · {missionMinutes("Survey", j, optics)}m</button>
              )}
              {p.knowledge === "surveyed" && !p.owner && <span className="chip gold">discovery</span>}
            </div>
          ))}
        </div>
      )}

      {signals.length > 0 && s.knowledge !== "unknown" && (
        <div style={{ marginTop: 14 }}>
          {signals.map((x) => {
            const ok = (g.research.signal_analysis ?? 0) >= x.strength;
            return (
              <div key={x.id} className="disc-card" style={{ marginBottom: 8 }}>
                <div className="h">{x.label}</div>
                <div className="muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>Unknown signal · strength {x.strength}{x.fading ? " · fading" : ""}</div>
                <button className="btn sm gold" disabled={!ok || g.probesFree < 1} onClick={() => send("Investigate", x.label, x.strength)}>
                  {ok ? `Investigate · ${missionMinutes("Investigate", j, optics, x.strength)} min` : `Needs Signal Analysis ${x.strength}`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {flying.length > 0 && <p className="teal" style={{ fontSize: 13, marginTop: 12 }}>{flying.length} of your probes en route here.</p>}
      {g.probesFree < 1 && s.knowledge !== "unknown" && <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>All probes are out. Upgrade the Probe Bay for more slots.</p>}
      {sent && <p className="teal" style={{ fontSize: 13, marginTop: 10 }}>{sent}</p>}
    </Panel>
  );
}
