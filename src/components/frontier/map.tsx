"use client";

// The living map (Plan 5, 1.1, style B): coloured space, territory you can see at a glance, and everything that moves.

import { useState, type ReactNode } from "react";
import { rand } from "@/game/rand";
import { nameOfSystem, ownsSystem, systemOf } from "@/game/frontier/colonies";
import { SYSTEM_BONUS, roleDef, scanDef } from "@/game/frontier/config";
import * as F from "@/game/frontier/engine";
import { FACTIONS, factionDef } from "@/game/frontier/factions";
import { SYSTEMS, fleetAt, raidAt, raidFrom, raidTarget, route, viewLanes, viewSystems, type Holder, type SystemView } from "@/game/frontier/map";
import { planTarget } from "@/game/frontier/plans";
import { RINGS } from "@/game/frontier/finale";
import { armName } from "@/game/frontier/sector";
import { actAt } from "@/game/frontier/season";
import { warOf } from "@/game/frontier/war";
import { PlanetArt } from "../art";
import { PageHead, Panel, doneShare, duration, range, usePhone } from "../ui";
import { Emblem, PEOPLE_COLOR, ShipShape, type People } from "./ships";
import { ScanBar } from "./parts";
import { useFrontier } from "./state";

type Point = [number, number];
interface Layout { w: number; h: number; at: Record<number, Point>; r: number }
/** Home on the left and The Bastion on the right; on a phone home is at the bottom. */
const WIDE: Layout = { w: 720, h: 430, r: 1, at: { 1: [74, 215], 2: [182, 108], 3: [182, 318], 4: [302, 92], 5: [312, 306], 6: [432, 122], 7: [442, 322], 8: [552, 112], 9: [636, 232] } };
const TALL: Layout = { w: 400, h: 580, r: 1.08, at: { 1: [200, 512], 2: [92, 430], 3: [308, 424], 4: [78, 322], 5: [298, 316], 6: [104, 212], 7: [312, 206], 8: [96, 104], 9: [236, 78] } };
const SIZE = [0, 27, 19, 18, 22, 18, 21, 18, 19, 30];

const WILD = "#8d86b8", UNKNOWN = "#5d6680";
const colorOf = (h: Holder, you: People) => (h === "you" ? PEOPLE_COLOR[you] : h === "wild" ? WILD : h === "unknown" ? UNKNOWN : PEOPLE_COLOR[h]);

function dotAt(m: Layout, n: number, slot: number): Point {
  const [x, y] = m.at[n], a = -Math.PI / 2 + (slot - 1) * 1.05 + n, r = SIZE[n] * m.r + 12;
  return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.92];
}
/** A point part of the way along a line of points, and which way it is heading. */
function along(points: Point[], t: number): { x: number; y: number; angle: number } {
  const len = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = len.reduce((a, b) => a + b, 0) * t;
  for (let i = 0; i < len.length; i++) {
    if (left > len[i] && i < len.length - 1) { left -= len[i]; continue; }
    const [a, b] = [points[i], points[i + 1]], k = len[i] ? Math.min(1, left / len[i]) : 0;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
  }
  return { x: points[0][0], y: points[0][1], angle: 0 };
}
const line = (ps: Point[]) => `M${ps.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}`;
const glow = (c: string) => `t${c.slice(1)}`;

function Mover({ points, t, back, color, label, onClick, children }: { points: Point[]; t: number; back?: boolean; color: string; label: string; onClick: () => void; children: ReactNode }) {
  const p = along(points, t);
  return (
    <g className="mover">
      <path d={line(points)} className="route" style={{ stroke: color }} />
      <g transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`} role="button" tabIndex={0} aria-label={label} onClick={onClick} onKeyDown={(e) => { if (e.key === "Enter") onClick(); }}>
        <title>{label}</title>
        <circle r="15" fill="#0c0920" fillOpacity=".78" stroke={color} strokeWidth="1.2" />
        <g transform={`rotate(${(p.angle + (back ? 180 : 0)).toFixed(0)}) scale(.72)`}>{children}</g>
      </g>
    </g>
  );
}

function SectorMap({ systems, picked, onPick }: { systems: SystemView[]; picked: number; onPick: (n: number) => void }) {
  const g = useFrontier();
  const phone = usePhone();
  const { save: s, now } = g;
  const m = phone ? TALL : WIDE;
  const lanes = viewLanes(s, systems);
  const you = s.race, tone = (h: Holder) => colorOf(h, you);
  const tones = [...new Set(systems.flatMap((v) => [v.holder, v.second]).filter((h): h is Holder => !!h).map(tone)), "#6a3bb0"];
  const path = (to: number, coord?: string): Point[] => {
    const end = coord ? dotAt(m, to, Number(coord.split(":")[2])) : m.at[to];
    return to === 1 ? [m.at[1], end] : [...route(1, to).slice(0, -1).map((n) => m.at[n]), end];
  };
  const raid = s.incoming, hit = raid ? raidTarget(raid) : 0;
  const raidPath = raid ? [...route(raidFrom(s), hit).map((n) => m.at[n])] : [];
  return (
    <svg className="starmap" viewBox={`0 0 ${m.w} ${m.h}`} role="group" aria-label="Map of Sector 7">
      <defs>
        {tones.map((c) => <radialGradient key={c} id={glow(c)}><stop offset="0" stopColor={c} stopOpacity=".62" /><stop offset=".55" stopColor={c} stopOpacity=".26" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>)}
        {[...new Set(systems.map((v) => tone(v.holder)))].map((c) => <radialGradient key={c} id={`s${glow(c)}`} cx=".32" cy=".3" r=".8"><stop offset="0" stopColor="#fff" /><stop offset=".22" stopColor={c} /><stop offset=".95" stopColor="#0a0a18" /></radialGradient>)}
      </defs>
      <rect width={m.w} height={m.h} fill="#0c0920" />
      {/* Colour of nobody, then territory. */}
      {[[0.55, 0.5, 0.3], [0.2, 0.85, 0.22], [0.85, 0.15, 0.2]].map(([x, y, r]) => <circle key={x} cx={x * m.w} cy={y * m.h} r={r * Math.max(m.w, m.h)} fill={`url(#${glow("#6a3bb0")})`} opacity=".45" />)}
      {systems.map((v) => {
        const [x, y] = m.at[v.n], share = v.dots.filter((d) => d.holder === v.holder || (v.holder === "remnant" && d.holder === "unknown")).length / v.dots.length;
        return (
          <g key={v.n} className="land">
            <circle cx={x} cy={y} r={78 + 42 * share} fill={`url(#${glow(tone(v.holder))})`} opacity={v.holder === "wild" ? 0.35 : 0.85} />
            {v.second && <circle cx={x + 26} cy={y - 24} r="62" fill={`url(#${glow(tone(v.second))})`} opacity=".9" />}
          </g>
        );
      })}
      {Array.from({ length: 150 }, (_, i) => <circle key={i} cx={(rand(i * 3 + 1) * m.w).toFixed(0)} cy={(rand(i * 3 + 2) * m.h).toFixed(0)} r={[0.6, 0.8, 1.2][i % 3]} fill="#fff" opacity={(0.2 + rand(i * 3 + 3) * 0.6).toFixed(2)} className={i % 9 === 0 ? "twinkle" : undefined} />)}
      {lanes.map(({ a, b, state }) => {
        const d = line([m.at[a], m.at[b]]);
        return (
          <g key={`${a}-${b}`}>
            <path d={d} className={`way ${state}`} style={state === "supply" ? { stroke: PEOPLE_COLOR[you] } : undefined} />
            {/* Traffic: your convoys on your lanes, patrols on theirs. */}
            {(state === "supply" || state === "remnant") && [0, 1].map((k) => (
              <circle key={k} r="2.1" className="traffic" fill={state === "supply" ? "#fff" : "#ff9078"} style={{ offsetPath: `path("${k ? line([m.at[b], m.at[a]]) : d}")`, animationDuration: `${14 + ((a * 5 + b * 3 + k * 4) % 9)}s`, animationDelay: `${-((a + b * k) * 3)}s` }} />
            ))}
          </g>
        );
      })}
      {systems.map((v) => {
        const [x, y] = m.at[v.n], r = SIZE[v.n] * m.r, c = tone(v.holder), name = nameOfSystem(s, v.n);
        return (
          <g key={v.n} className={`sun ${picked === v.n ? "on" : ""}`} role="button" tabIndex={0} aria-pressed={picked === v.n} aria-label={`${name}, ${v.holder === "you" ? "yours" : v.holder === "remnant" ? "Remnant" : v.holder === "wild" ? "unclaimed" : v.holder === "unknown" ? "unknown" : factionDef(v.holder).name}`}
            onClick={() => onPick(v.n)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(v.n); } }}>
            <circle cx={x} cy={y} r={r + 24} fill="transparent" />
            {picked === v.n && <circle cx={x} cy={y} r={r + 20} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" strokeDasharray="3 5" />}
            {hit === v.n && <circle cx={x} cy={y} r={r + 8} fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2.5" className="pulse" />}
            <circle cx={x} cy={y} r={r + 9} fill={`url(#${glow(c)})`} />
            {v.n === 9 && actAt(s, now).id === 4 && RINGS.map((ring, i) => i >= warOf(s).siege.ring && <circle key={ring.name} cx={x} cy={y} r={r + 8 + (RINGS.length - i) * 5} fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" strokeDasharray={`${18 - i * 4} 5`} strokeOpacity=".9" />)}
            <circle cx={x} cy={y} r={r} fill={`url(#s${glow(c)})`} />
            {[2, 6, 9].includes(v.n) && <ellipse cx={x} cy={y} rx={r * 1.65} ry={r * 0.38} fill="none" stroke="#f3e2c4" strokeWidth="2.2" strokeOpacity=".65" transform={`rotate(-16 ${x} ${y})`} />}
            {v.dots.filter((d) => !d.home).map((d) => {
              const [dx, dy] = dotAt(m, v.n, d.slot);
              return <circle key={d.coord} cx={dx} cy={dy} r="4.4" fill={d.holder === "unknown" ? "#141329" : tone(d.holder)} stroke={d.lost ? PEOPLE_COLOR.remnant : d.holder === "unknown" ? "#9aa3bd" : "#0a0a18"} strokeWidth={d.lost ? 3 : 1.4} />;
            })}
            {warOf(s).projects.filter((p) => systemOf(p.site) === v.n).map((p) => { const [px, py] = dotAt(m, v.n, Number(p.site.split(":")[2])); return <g key={p.id} transform={`translate(${px} ${py})`}><title>Grand project</title><path d="M0 -11L3 -3L11 0L3 3L0 11L-3 3L-11 0L-3 -3Z" fill={p.done >= 3 ? "#ffe9a8" : "none"} stroke="#ffe9a8" strokeWidth="1.4" className={p.until ? "twinkle" : undefined} /></g>; })}
            {v.camp && <g transform={`translate(${x + r + 14} ${y - r - 10})`}><title>The Drift camps here</title><circle r="11" fill="#0c0920" fillOpacity=".8" stroke={PEOPLE_COLOR.drift} strokeWidth="1" /><g transform="translate(-8 -8)"><g transform="scale(.66)"><Emblem people="drift" /></g></g></g>}
            <text x={x} y={y + r + 30}>{name}</text>
          </g>
        );
      })}
      {[s.world?.plan?.known ? s.world.plan.staging : null, s.world?.blockade?.staging ?? null].filter((c): c is string => !!c).map((c, i) => {
        const [x, y] = dotAt(m, systemOf(c), Number(c.split(":")[2])), to = m.at[i ? s.world!.blockade!.system : planTarget(s, s.world!.plan!)];
        return (
          <g key={c + i} className="plan">
            <title>The Remnant gathers here</title>
            <path d={`M${x} ${y}Q${(x + to[0]) / 2 + 22} ${(y + to[1]) / 2 - 26} ${to[0]} ${to[1]}`} className="threat" />
            <circle cx={x} cy={y} r="9" fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" className="pulse" />
            <path d={`M${x - 7} ${y - 13}l7 -5l7 5`} fill="none" stroke="#ffb08a" strokeWidth="2" />
          </g>
        );
      })}
      {s.world?.quarrel && <Quarrel m={m} />}
      <Scans m={m} />
      {s.fleets.filter((f) => f.phase !== "home").map((f) => {
        const n = systemOf(f.coord), p = fleetAt(f, now);
        const end = f.phase === "out" ? f.arrivesAt : f.phase === "back" ? f.returnsAt ?? now : now;
        const label = f.phase === "out" ? `Fleet to ${f.coord}, ${duration(end - now)}` : f.phase === "back" ? `Fleet coming home, ${duration(end - now)}` : `Fleet on ${f.coord}`;
        return (
          <Mover key={f.id} points={path(n, f.coord)} t={p.at} back={p.homeward} color={PEOPLE_COLOR[you]} label={label} onClick={() => onPick(n)}>
            <ShipShape unit="escort" people={you} />
            {f.partner && f.phase === "out" && <g transform="translate(-6 13) scale(.8)"><ShipShape unit="escort" people={f.partner.id} /></g>}
          </Mover>
        );
      })}
      {raid && (
        <Mover points={raidPath} t={raidAt(raid, now)} color={PEOPLE_COLOR.remnant} label={`Remnant raid, ${duration(raid.arrivesAt - now)}`} onClick={() => onPick(hit)}>
          <ShipShape unit="raider" people="remnant" />
          <g transform="translate(-14 -11) scale(.7)"><ShipShape unit="drone" people="remnant" /></g>
          <g transform="translate(-14 11) scale(.7)"><ShipShape unit="drone" people="remnant" /></g>
        </Mover>
      )}
    </svg>
  );
}

/** Scans that are running: a beam from your base, and a bar at the planet that fills up. One per planet: the first to finish. */
function Scans({ m }: { m: Layout }) {
  const { save: s, now } = useFrontier();
  const first = F.planets(s).flatMap((p) => p.scanning.slice(0, 1));
  return first.map((j) => {
    const n = systemOf(j.coord), [x, y] = dotAt(m, n, Number(j.coord.split(":")[2])), w = 34;
    // Beside the planet, away from its star, so it covers neither the star nor its name. Straight above or below: over it.
    const dx = x - m.at[n][0], beside = Math.abs(dx) > 12, by = beside ? y - 2.5 : y + (y > m.at[n][1] ? 14 : -19);
    const bx = Math.max(4, Math.min(m.w - w - 4, beside ? (dx > 0 ? x + 14 : x - 14 - w) : x - w / 2));
    const label = `${scanDef(j.kind).name} of ${j.coord}, ${duration(j.finishesAt - now)}`;
    return (
      <g key={j.id} className="scan-mark" role="img" aria-label={label}>
        <title>{label}</title>
        <path d={line([m.at[1], [x, y]])} className="beam" />
        <circle cx={x} cy={y} r="8" className="pulse" />
        <circle cx={x} cy={y} r="8" />
        <rect x={bx - 2} y={by - 2} width={w + 4} height="9" rx="4.5" className="track" />
        <rect x={bx} y={by} width={w * doneShare(j.startedAt, j.finishesAt, now)} height="5" rx="2.5" className="fill" />
      </g>
    );
  });
}

/** Two factions fighting it out: sparks between their worlds. */
function Quarrel({ m }: { m: Layout }) {
  const { save: s } = useFrontier();
  const [a, b] = s.world!.quarrel!.pair.map((id): Point => {
    const c = s.factions!.of[id].planets.at(-1);
    return c ? dotAt(m, systemOf(c), Number(c.split(":")[2])) : m.at[s.factions!.camp];
  });
  return (
    <g className="plan">
      <title>Two factions are fighting</title>
      <path d={line([a, b])} stroke="#ffe9a8" strokeWidth="1.6" strokeDasharray="2 9" className="twinkle" />
      {[0.35, 0.5, 0.65].map((t, i) => { const p = along([a, b], t); return <circle key={t} cx={p.x} cy={p.y} r="3.4" fill="#ffe9a8" className="spark" style={{ animationDelay: `${i * 0.5}s` }} />; })}
    </g>
  );
}

function Key({ systems }: { systems: SystemView[] }) {
  const { save: s } = useFrontier();
  const seen = new Set(systems.flatMap((v) => v.dots.map((d) => d.holder)));
  const items: [string, string][] = [["You", PEOPLE_COLOR[s.race]], ["Remnant", PEOPLE_COLOR.remnant], ...FACTIONS.filter((f) => seen.has(f.id) || (f.id === "drift" && s.factions)).map((f): [string, string] => [f.name, PEOPLE_COLOR[f.id]]), ["Unclaimed", WILD]];
  return <div className="map-key">{items.map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}<span><i className="open" />Not scanned</span></div>;
}

/** The planets of one system, one line each. */
export function PlanetRows({ n }: { n: number }) {
  const g = useFrontier();
  const s = g.save;
  return (
    <div className="rows">
      {F.planets(s).filter((p) => p.system === n).map((p) => {
        const owner = p.owner === "home" ? "home" : p.colony ? "yours" : p.intel.surface?.owner ?? (n === 1 ? "wild" : null);
        return (
          <button key={p.coord} className={`row planet-row ${g.target === p.coord ? "on" : ""}`} onClick={() => (p.owner === "home" ? g.setView("base") : g.setTarget(p.coord))}>
            <PlanetArt kind={p.kind} id={p.coord} size={38} hidden={!p.intel.surface && !p.colony && !p.faction && n !== 1} role={p.colony?.role} level={p.colony?.level} lost={!!p.colony?.occupier} tone={PEOPLE_COLOR[s.race]} />
            <span className="grow" style={{ textAlign: "left" }}>
              {p.owner === "home" ? s.homeName : p.name} <span className="mono muted" style={{ fontSize: 11 }}>{p.coord}</span>
              <div className="muted" style={{ fontSize: 12 }}>
                {owner === "home" ? "your base" : p.colony ? <span className={p.colony.occupier ? "danger-text" : "teal"}>{p.colony.occupier ? "occupied by the Remnant" : `yours · ${roleDef(p.colony.role).name} ${p.colony.level}`}</span> : p.faction ? <span style={{ color: PEOPLE_COLOR[p.faction] }}>{factionDef(p.faction).name}</span> : owner === "remnant" ? `Remnant${p.defence ? ` · ${range(p.defence.drones)} drones, ${range(p.defence.turrets)} turrets` : ""}` : owner === "wild" ? "unclaimed" : "not scanned yet"}
              </div>
              {p.scanning.map((j) => <ScanBar key={j.id} job={j} named />)}
            </span>
            {p.fleet && <span className="chip gold">fleet</span>}
          </button>
        );
      })}
    </div>
  );
}

const systemTitle = (s: F.FSave, n: number) => <>{nameOfSystem(s, n)} <span className="muted mono" style={{ fontSize: 12 }}>7:{n}</span></>;
const systemMeta = (s: F.FSave, n: number) => (n === 1 ? "home" : `${s.factions?.camp === n ? "Drift camp · " : ""}distance ${n - 1}`);

const VIEW_KEY = "afternet.map";
const storedList = () => { try { return localStorage.getItem(VIEW_KEY) === "list"; } catch { return false; } };

export function SectorScreen() {
  const g = useFrontier();
  const s = g.save;
  const [list, setList] = useState(storedList);
  const [picked, setPicked] = useState(() => (s.incoming ? raidTarget(s.incoming) : 1));
  const systems = viewSystems(s);
  const show = (v: boolean) => { setList(v); try { localStorage.setItem(VIEW_KEY, v ? "list" : "map"); } catch { /* only a preference */ } };
  return (
    <>
      <PageHead path="sector/7" title={armName(s.seed)} sub="Pick a system to see its planets. The further out, the richer and the better guarded.">
        <div className="seg" role="group" aria-label="Show as">
          <button aria-pressed={!list} onClick={() => show(false)}>Map</button>
          <button aria-pressed={list} onClick={() => show(true)}>List</button>
        </div>
      </PageHead>
      {list ? (
        <div className="grid g3">{SYSTEMS.map((n) => <Panel key={n} title={systemTitle(s, n)} meta={systemMeta(s, n)}><PlanetRows n={n} /></Panel>)}</div>
      ) : (
        <div className="map-screen">
          <div className="map-box">
            <SectorMap systems={systems} picked={picked} onPick={setPicked} />
            <Key systems={systems} />
          </div>
          <Panel title={systemTitle(s, picked)} meta={systemMeta(s, picked)}>
            <PlanetRows n={picked} />
            <p className={ownsSystem(s, picked) ? "teal" : "muted"} style={{ fontSize: 12, margin: "10px 0 0" }}>{ownsSystem(s, picked) ? "Yours: " : "Hold every planet here: "}{SYSTEM_BONUS[picked].replace(/^\w/, (c) => c.toLowerCase())}.</p>
          </Panel>
        </div>
      )}
    </>
  );
}
