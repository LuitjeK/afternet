"use client";

import { useRef, useState, type PointerEvent } from "react";
import { useGame } from "../state";
import { jumpsOn, missionMinutes, routeOn, type MissionKind } from "@/game/map";
import { PageHead, Panel } from "../ui";
import { IconMinus, IconPlus } from "../icons";
import * as L from "@/game/local";
import { missionFactor, type ProbeType, type Risk } from "@/game/config";
import { PlanetArt } from "../art";

type Sys = L.View["map"]["systems"][number];
const STAR: Record<string, string> = { yellow: "#f1d79a", red: "#e08f72", blue: "#9cc0ff", white: "#eef3fa", binary: "#f6e2b0" };
// Where known planets sit around their star on the map (degrees, 0 = right, 90 = down). Keeps clear of the label below and the signal marker top-right.
const PLANET_ANGLES = [200, 160, 240, 125, 280];
const BASE = { x: 80, y: 150, w: 880, h: 690 };

export function GalaxyScreen() {
  const g = useGame();
  const m = g.v.map;
  const [sel, setSel] = useState<string>(g.focusSystem ?? g.v.homeSystem);
  const [vb, setVb] = useState(BASE);
  const drag = useRef<{ x: number; y: number; vb: typeof BASE; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const byId = (id: string) => m.systems.find((s) => s.id === id);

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
    if (d.moved) setVb({ ...d.vb, x: d.vb.x - dx, y: d.vb.y - dy });
  };
  const up = () => { setTimeout(() => (drag.current = null), 0); };
  const pick = (id: string) => { if (!drag.current?.moved) setSel(id); };
  const known = (s?: Sys) => !!s && s.state !== "unknown";

  return (
    <>
      <PageHead path="galaxy" title="The Galaxy" sub="The lanes we know of. Most of it is still dark. Drag to pan, tap a system for details." />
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

              {m.lanes.map(([a, b]) => {
                const A = byId(a), B = byId(b);
                if (!A || !B) return null;
                if (!known(A) && !known(B)) return null;
                const both = known(A) && known(B);
                return <line key={a + b} x1={A.x} y1={A.y} x2={B.x} y2={B.y} className={`lane ${both ? "known" : ""}`} strokeDasharray={both ? undefined : "2 6"} opacity={both ? 1 : 0.5} />;
              })}

              {g.missions.map((mi) => {
                const path = routeOn(m.lanes, g.v.homeSystem, mi.systemId).map(byId).filter(Boolean) as Sys[];
                if (path.length < 2) return null;
                const d = path.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
                const t = Math.min(1, Math.max(0, (g.now - mi.launchedAt) / (mi.arrivesAt - mi.launchedAt)));
                const seg = Math.min(path.length - 2, Math.floor(t * (path.length - 1)));
                const f = t * (path.length - 1) - seg;
                const P = path[seg], Q = path[seg + 1] ?? P;
                return (
                  <g key={mi.id}>
                    <path d={d} className="route" />
                    <circle cx={P.x + (Q.x - P.x) * f} cy={P.y + (Q.y - P.y) * f} r="4" fill="var(--teal)" />
                  </g>
                );
              })}

              {m.systems.map((s) => {
                const selected = s.id === sel;
                const sig = m.signals.some((x) => x.systemId === s.id && x.state === "detected");
                if (s.state === "unknown") {
                  return (
                    <g key={s.id} onClick={() => pick(s.id)} style={{ cursor: "pointer" }}>
                      <circle cx={s.x} cy={s.y} r="34" fill="url(#fog)" />
                      <circle cx={s.x} cy={s.y} r="2" fill="#5b6878" />
                      {selected && <circle cx={s.x} cy={s.y} r="16" fill="none" stroke="var(--muted)" strokeDasharray="3 4" />}
                    </g>
                  );
                }
                const r = s.state === "detected" ? 5 : 7;
                return (
                  <g key={s.id} onClick={() => pick(s.id)} style={{ cursor: "pointer" }}>
                    <circle cx={s.x} cy={s.y} r="26" fill="transparent" />
                    {s.state !== "detected" && <circle cx={s.x} cy={s.y} r={r * 3} fill={STAR[s.star]} opacity=".08" />}
                    <circle cx={s.x} cy={s.y} r={r} fill={s.state === "detected" ? "none" : STAR[s.star]} stroke={STAR[s.star]} strokeOpacity={s.state === "detected" ? 0.7 : 0} strokeWidth="1.5" />
                    {s.star === "binary" && s.state !== "detected" && <circle cx={s.x + 9} cy={s.y - 6} r="3" fill={STAR.red} />}
                    {s.id === g.v.homeSystem && <circle cx={s.x} cy={s.y} r="13" fill="none" stroke="var(--teal)" strokeWidth="1.2" />}
                    {s.storm && <circle cx={s.x} cy={s.y} r="22" fill="none" stroke="var(--blue)" strokeDasharray="1 5" />}
                    {sig && (
                      <g>
                        <circle cx={s.x + 16} cy={s.y - 14} r="4" fill="var(--gold)" />
                        <circle cx={s.x + 16} cy={s.y - 14} r="8" fill="none" stroke="var(--gold)" className="pulse" />
                      </g>
                    )}
                    {m.planets.filter((p) => p.systemId === s.id && !p.home).map((p, i) => {
                      const a = (PLANET_ANGLES[i % PLANET_ANGLES.length] * Math.PI) / 180;
                      const px = s.x + Math.cos(a) * 26, py = s.y + Math.sin(a) * 26;
                      return p.state === "surveyed"
                        ? <circle key={p.id} cx={px} cy={py} r="4.5" fill="var(--gold)" />
                        : <circle key={p.id} cx={px} cy={py} r="3.5" fill="none" stroke="#9aa7b8" strokeWidth="1.2" />;
                    })}
                    {selected && <circle cx={s.x} cy={s.y} r="19" fill="none" stroke="var(--ink)" strokeOpacity=".7" strokeDasharray="3 4" />}
                    <text x={s.x} y={s.y + 34} textAnchor="middle" className={`sys-label ${s.state === "detected" ? "dim" : ""}`}>{s.name}</text>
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
            <span><span className="dot" style={{ color: "var(--gold)", transform: "scale(.7)" }} /> discovered planet</span>
            <span className="teal">- - probe route</span>
          </div>
        </div>
        <SystemPanel id={sel} />
      </div>
    </>
  );
}

export function useLaunch() {
  const g = useGame();
  const s = g.v;
  const minutesFor = (kind: MissionKind, systemId: string, strength = 1, type?: ProbeType, risk?: Risk) => {
    const sys = s.map.systems.find((x) => x.id === systemId);
    const pt = type ?? L.defaultProbe(s.probes)?.type;
    return missionMinutes(kind, jumpsOn(s.map.lanes, s.homeSystem, systemId), { optics: g.tech.survey_optics ?? 0, strength, storm: sys?.storm, factor: missionFactor(pt, risk ?? "normal", g.tech) });
  };
  const launch = (kind: MissionKind, targetId: string, label: string, opts: { probeId?: string; risk?: Risk } = {}) =>
    g.run((sv, t) => L.launchMission(sv, kind, targetId, t, undefined, opts), `Probe launched toward ${label}.`);
  return { minutesFor, launch };
}

function SystemPanel({ id }: { id: string }) {
  const g = useGame();
  const m = g.v.map;
  const s = m.systems.find((x) => x.id === id);
  const { minutesFor, launch } = useLaunch();
  if (!s) return null;
  const j = jumpsOn(m.lanes, g.v.homeSystem, id);
  const planets = m.planets.filter((p) => p.systemId === id);
  const signals = m.signals.filter((x) => x.systemId === id);
  const flying = g.missions.filter((mi) => mi.systemId === id);
  const flyingTo = (targetId: string) => flying.some((f) => f.targetId === targetId);
  const noProbe = g.probesDocked < 1;
  const status = { unknown: "Uncharted", detected: "Detected, not scanned", scanned: "Scanned", surveyed: "Surveyed" }[s.state];

  return (
    <Panel title={s.state === "unknown" ? "Uncharted region" : s.name} meta={s.state === "unknown" ? undefined : `${j} jump${j === 1 ? "" : "s"}`}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        <span className={`chip ${s.state === "scanned" ? "teal" : ""}`}>{status}</span>
        {s.state !== "unknown" && <span className="chip">{s.star} star</span>}
        {s.region === "settled" && <span className="chip blue">settled</span>}
        {s.storm && <span className="chip blue">ion storm</span>}
      </div>

      {s.state === "unknown" && <p className="muted" style={{ fontSize: 13 }}>Nothing on our instruments. Scanning a neighbouring system will bring it onto your charts.</p>}

      {s.state === "detected" && (
        <>
          <p className="muted" style={{ fontSize: 13 }}>Something is there. A scan reveals its planets and any signals.</p>
          <button className="btn primary" style={{ width: "100%" }} disabled={noProbe || flying.length > 0} onClick={() => launch("scan", s.id, s.name)}>
            {flying.length ? "Probe en route" : `Scan system · ${minutesFor("scan", s.id)} min`}
          </button>
        </>
      )}

      {s.state === "scanned" && (
        <div className="rows">
          {planets.length === 0 && <div className="empty">No bodies of interest.</div>}
          {planets.map((p) => (
            <div className="row" key={p.id}>
              <PlanetArt kind={p.home ? g.v.me.origin?.planetKind ?? "ark" : p.kind} id={p.home ? `home-${p.name}` : p.id} size={40} />
              <span className="grow">
                {p.name} <span className="muted" style={{ fontSize: 12 }}>· {p.kind}</span>
                <div className="muted" style={{ fontSize: 12 }}>{p.home ? "your home world" : p.state === "surveyed" ? (p.choice === "harvest" ? "harvested" : p.choice === "preserve" ? "left untouched" : "surveyed") : "not surveyed"}</div>
              </span>
              {!p.home && p.state === "scanned" && (
                <button className="btn sm" disabled={noProbe || flyingTo(p.id)} onClick={() => launch("survey", p.id, p.name)}>
                  {flyingTo(p.id) ? "en route" : `Survey · ${minutesFor("survey", s.id)}m`}
                </button>
              )}
              {p.state === "surveyed" && !p.home && <span className="chip gold">discovered</span>}
            </div>
          ))}
        </div>
      )}

      {signals.length > 0 && (
        <div style={{ marginTop: 14 }}>
          {signals.map((x) => {
            const ok = (g.tech.signal_analysis ?? 0) >= x.strength;
            return (
              <div key={x.id} className="disc-card" style={{ marginBottom: 8 }}>
                <div className="h">{x.label}</div>
                <div className="muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>Unknown signal · strength {x.strength}{x.fading ? " · fading" : ""}</div>
                {x.state === "surveyed" ? <span className="chip gold">investigated</span> : (
                  <button className="btn sm gold" disabled={!ok || noProbe || flyingTo(x.id)} onClick={() => launch("investigate", x.id, x.label)}>
                    {flyingTo(x.id) ? "en route" : ok ? `Investigate · ${minutesFor("investigate", s.id, x.strength)} min` : `Needs Signal Analysis ${x.strength}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {flying.length > 0 && <p className="teal" style={{ fontSize: 13, marginTop: 12 }}>{flying.length} of your probes en route here.</p>}
      {noProbe && s.state !== "unknown" && <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>No probe docked. Wait for one to return or build another in Exploration.</p>}
      {!noProbe && s.state !== "unknown" && <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>Quick launch sends a Surveyor on a normal approach. Pick the probe and approach yourself in <button className="teal" style={{ background: "none", border: 0, padding: 0, textDecoration: "underline", fontSize: 12 }} onClick={() => g.setView("explore")}>Exploration</button>.</p>}
    </Panel>
  );
}
