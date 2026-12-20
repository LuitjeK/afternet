"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useGame } from "../state";
import { jumpsOn, missionMinutes, routeOn, type MissionKind } from "@/game/map";
import { PageHead, Panel } from "../ui";
import { IconMinus, IconPlus } from "../icons";
import * as L from "@/game/local";
import { missionFactor, type ProbeType, type Risk } from "@/game/config";
import { PlanetArt, lookFor } from "../art";
import { Countdown } from "../ui";

type Sys = L.View["map"]["systems"][number];
const STAR: Record<string, string> = { yellow: "#f1d79a", red: "#e08f72", blue: "#9cc0ff", white: "#eef3fa", binary: "#f6e2b0" };
// Where known planets sit around their star on the map (degrees, 0 = right, 90 = down). Keeps clear of the label below and the signal marker top-right.
const PLANET_ANGLES = [200, 160, 240, 125, 280];
const BASE = { x: 60, y: 150, w: 940, h: 690 };
const WIDE = { x: 60, y: 150, w: 1130, h: 690 };
// Soft colour fields behind the map (B1): one per region.
const REGION_TINT: Record<string, string> = { settled: "#55c7b0", frontier: "#7d6cc8", hidden: "#d6a75c", beyond: "#5f9cff" };
const CHOICE_DOT: Record<string, string> = { harvest: "#e08f72", preserve: "#55c7b0", study: "var(--gold)", auto: "var(--gold)" };

export function GalaxyScreen() {
  const g = useGame();
  const m = g.v.map;
  const [sel, setSel] = useState<string>(g.focusSystem ?? g.v.homeSystem);
  const wide = m.systems.some((x) => x.region === "beyond");
  const base = wide ? WIDE : BASE;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(base.h / base.w);
  const [vb, setVb] = useState(base);
  // The map fills its box (taller on a phone). Keep the view's shape in step with the box (B1).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.clientHeight / Math.max(1, el.clientWidth);
      setRatio(r);
      setVb(() => {
        const h = Math.max(base.h, base.w * r);
        const w = h / r;
        const home = m.systems.find((x) => x.id === (g.focusSystem ?? g.v.homeSystem));
        const cx = w < base.w && home ? home.x : base.x + base.w / 2;
        return { x: cx - w / 2, y: base.y + base.h / 2 - h / 2, w, h };
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [wide]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useRef<{ x: number; y: number; vb: typeof BASE; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const byId = (id: string) => m.systems.find((s) => s.id === id);

  const zoom = (f: number) => setVb((v) => {
    const w = Math.min(base.w * 1.3, Math.max(240, v.w * f));
    const h = w * ratio;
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
          <div className="galaxy-wrap" ref={wrapRef}>
            <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} role="img" aria-label="Galaxy map">
              <defs>
                <radialGradient id="fog"><stop offset="0" stopColor="#7796c8" stopOpacity=".18" /><stop offset="1" stopColor="#7796c8" stopOpacity="0" /></radialGradient>
                <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#ffffff07" /></pattern>
                {Object.entries(REGION_TINT).map(([k, c]) => (
                  <radialGradient key={k} id={`neb-${k}`}><stop offset="0" stopColor={c} stopOpacity=".16" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>
                ))}
                <radialGradient id="reach"><stop offset="0" stopColor="#55c7b0" stopOpacity=".16" /><stop offset=".7" stopColor="#55c7b0" stopOpacity=".05" /><stop offset="1" stopColor="#55c7b0" stopOpacity="0" /></radialGradient>
                <linearGradient id="trail" x1="0" x2="1"><stop offset="0" stopColor="#55c7b0" stopOpacity="0" /><stop offset="1" stopColor="#55c7b0" stopOpacity=".9" /></linearGradient>
              </defs>
              <rect x="-400" y="-400" width="2000" height="1600" fill="url(#grid)" />
              {/* Nebulae: one colour field per known region. */}
              {m.systems.filter((x) => x.state !== "unknown").map((x) => (
                <ellipse key={`n-${x.id}`} cx={x.x} cy={x.y} rx={170} ry={120} fill={`url(#neb-${x.region})`} />
              ))}
              {/* Your reach: everything you have scanned glows. */}
              {m.systems.filter((x) => x.state === "scanned" || x.state === "surveyed").map((x) => (
                <circle key={`r-${x.id}`} cx={x.x} cy={x.y} r={95} fill="url(#reach)" />
              ))}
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
                const hx = P.x + (Q.x - P.x) * f, hy = P.y + (Q.y - P.y) * f;
                const tx = P.x + (Q.x - P.x) * Math.max(0, f - 0.25), ty = P.y + (Q.y - P.y) * Math.max(0, f - 0.25);
                return (
                  <g key={mi.id}>
                    <path d={d} className="route" />
                    <line x1={tx} y1={ty} x2={hx} y2={hy} stroke="url(#trail)" strokeWidth="3" strokeLinecap="round" />
                    <circle cx={hx} cy={hy} r="9" fill="var(--teal)" opacity=".18" className="pulse-soft" />
                    <circle cx={hx} cy={hy} r="4" fill="var(--teal)" />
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
                      if (p.state !== "surveyed") return <circle key={p.id} cx={px} cy={py} r="3.5" fill="none" stroke="#9aa7b8" strokeWidth="1.2" />;
                      // The map remembers what you did (D5): harvested sites are scarred, untouched ones glow.
                      const c = CHOICE_DOT[p.choice ?? "auto"];
                      return (
                        <g key={p.id}>
                          {p.choice === "preserve" && <circle cx={px} cy={py} r="8" fill={c} opacity=".25" className="pulse-soft" />}
                          <circle cx={px} cy={py} r="4.5" fill={c} />
                          {p.choice === "harvest" && <path d={`M${px - 3} ${py - 3} l6 6 M${px + 3} ${py - 3} l-6 6`} stroke="#2a0d06" strokeWidth="1.3" />}
                        </g>
                      );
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
            <span><span className="dot" style={{ color: "var(--gold)", transform: "scale(.7)" }} /> studied</span>
            <span><span className="dot" style={{ color: "#e08f72", transform: "scale(.7)" }} /> harvested</span>
            <span><span className="dot" style={{ color: "#55c7b0", transform: "scale(.7)" }} /> left untouched</span>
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

      {(s.state === "scanned" || s.state === "surveyed") && <Orrery systemId={s.id} star={s.star} />}
      {s.id === "meridian" && <RelayStatus />}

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

const STAR_FILL: Record<string, string> = STAR;

/** A small live view of a system (B2): planets on their orbits, your probes on the way in. */
function Orrery({ systemId, star }: { systemId: string; star: string }) {
  const g = useGame();
  const planets = g.v.map.planets.filter((p) => p.systemId === systemId);
  const flying = g.missions.filter((mi) => mi.systemId === systemId);
  const slots = planets.map((p) => (p.home ? g.v.planet.slot : (Number(p.id.split("-").pop()) || 1)));
  const maxSlot = Math.max(3, ...slots);
  const rx = (slot: number) => 22 + (slot / maxSlot) * 100;
  return (
    <svg viewBox="0 0 260 130" width="100%" className="orrery" aria-label="System view">
      <circle cx="130" cy="65" r="26" fill={STAR_FILL[star]} opacity=".08" />
      <circle cx="130" cy="65" r="9" fill={STAR_FILL[star]} />
      {star === "binary" && <circle cx="143" cy="58" r="4" fill={STAR.red} />}
      {planets.map((p, i) => {
        const a = rx(slots[i]), b = a * 0.38;
        const path = `M${130 + a} 65 A${a} ${b} 0 1 1 ${130 - a} 65 A${a} ${b} 0 1 1 ${130 + a} 65`;
        const look = lookFor(p.home ? g.v.me.origin?.planetKind ?? "ark" : p.kind);
        const dur = 12 + slots[i] * 6;
        const begin = -((i * 7.3) % dur);
        const c = p.home ? "var(--teal)" : p.state === "surveyed" ? CHOICE_DOT[p.choice ?? "auto"] : look.light;
        return (
          <g key={p.id}>
            <ellipse cx="130" cy="65" rx={a} ry={b} fill="none" stroke="#ffffff14" />
            <circle r={p.home ? 5 : 4} fill={c}>
              <animateMotion dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite" path={path} />
            </circle>
          </g>
        );
      })}
      {flying.map((mi, k) => {
        const t = Math.min(1, Math.max(0, (g.now - mi.launchedAt) / (mi.arrivesAt - mi.launchedAt)));
        const x = 6 + t * 110, y = 14 + k * 10 + t * 40;
        return <g key={mi.id}><line x1="0" y1={14 + k * 10} x2={x} y2={y} stroke="url(#trail)" strokeWidth="2" /><circle cx={x} cy={y} r="3" fill="var(--teal)" /></g>;
      })}
    </svg>
  );
}

function RelayStatus() {
  const g = useGame();
  const r = g.v.relay;
  if (r.found) return <p className="gold" style={{ fontSize: 13 }}>You have landed on the Relay.</p>;
  return (
    <div className="disc-card" style={{ margin: "10px 0" }}>
      <div className="h">The Relay</div>
      <div style={{ fontSize: 13, marginTop: 4 }}>
        {!r.listened ? <span className="muted">Sealed. Raise the Relay Beacon to stage {r.beaconNeeded} and listen with {r.probesNeeded} probes at once.</span>
          : r.open && r.closesAt ? <span className="teal">Open now · closes in <Countdown endsAt={r.closesAt} now={g.now} /></span>
            : r.opensAt ? <span className="muted">Closed · opens in <Countdown endsAt={r.opensAt} now={g.now} /></span> : null}
      </div>
    </div>
  );
}
