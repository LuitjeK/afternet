"use client";

// The map of the sector (Plan 5, 1.1 and Plan 6, 1.1 and 6.1): suns with their planets in orbit, territory you can see
// at a glance, everything that moves, and fog where you haven't been. The screen around it is in mapscreen.tsx.

import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { rand } from "@/game/rand";
import { nameOfSystem, systemOf } from "@/game/frontier/colonies";
import { roleDef, scanDef } from "@/game/frontier/config";
import * as F from "@/game/frontier/engine";
import { signals } from "@/game/frontier/finds";
import { FACTIONS, factionDef } from "@/game/frontier/factions";
import { meetPoints, raidRoute } from "@/game/frontier/raids";
import { fleetAt, gatherings, raidAt, raidTarget, route, viewLanes, type Holder, type SystemView } from "@/game/frontier/map";
import { RINGS } from "@/game/frontier/finale";
import { GENERALS } from "@/game/frontier/generals";
import { FEATURES, SHIFTS, featureKnown, madeFor, shiftAt } from "@/game/frontier/kinds";
import { leviathanOf } from "@/game/frontier/leviathan";
import { deadStar, rogueAt } from "@/game/frontier/secrets";
import { planetAt } from "@/game/frontier/sector";
import { RIVALS, RIVAL_IDS, rivalDef, rivalsOf, type RivalId } from "@/game/frontier/rivals";
import { BeastShape } from "./sky";
import { actAt } from "@/game/frontier/season";
import { warOf } from "@/game/frontier/war";
import { PlanetArt, lookFor } from "../art";
import { doneShare, duration, range } from "../ui";
import { Backdrop, type Clear, type Glow } from "./backdrop";
import { FACES } from "./faces";
import { Emblem, PEOPLE_COLOR, ShipShape, type People } from "./ships";
import { ForceLine, ScanBar } from "./parts";
import { useFrontier } from "./state";

type Point = [number, number];
export interface Layout { w: number; h: number; k: number; phone: boolean; at: Record<number, Point> }
export interface Inset { l: number; r: number; t: number; b: number }
/** Where the systems lie, from 0 to 1. Home on the left and The Bastion on the right; on a phone home is at the bottom. */
const WIDE: Record<number, Point> = { 1: [0, 0.6], 2: [0.21, 0.16], 3: [0.24, 1], 4: [0.44, 0], 5: [0.47, 0.78], 6: [0.67, 0.22], 7: [0.7, 0.98], 8: [0.88, 0], 9: [1, 0.6] };
const TALL: Record<number, Point> = { 1: [0.45, 1], 2: [0.04, 0.79], 3: [0.95, 0.76], 4: [0, 0.52], 5: [0.96, 0.49], 6: [0.08, 0.25], 7: [1, 0.23], 8: [0.05, 0], 9: [0.66, 0.02] };
export function layoutFor(w: number, h: number, phone: boolean, i: Inset): Layout {
  const iw = Math.max(200, w - i.l - i.r), ih = Math.max(200, h - i.t - i.b), at = phone ? TALL : WIDE;
  return { w, h, phone, k: phone ? Math.min(0.72, ih / 640) : Math.max(0.72, Math.min(1.2, iw / 1000, ih / 480)), at: Object.fromEntries(Object.entries(at).map(([n, [x, y]]) => [n, [i.l + x * iw, i.t + y * ih]])) };
}
const SIZE = [0, 30, 21, 20, 23, 20, 22, 20, 21, 32];
const WILD = "#8d86b8", UNKNOWN = "#8f95b5";
const SQUASH = 0.62;
const colorOf = (h: Holder, you: People) => (h === "you" ? PEOPLE_COLOR[you] : h === "wild" ? WILD : h === "unknown" ? UNKNOWN : isRival(h) ? rivalDef(h).color : PEOPLE_COLOR[h]);
const isRival = (h: Holder): h is RivalId => (RIVAL_IDS as string[]).includes(h);

const orbit = (m: Layout, n: number, slot: number) => (SIZE[n] * 1.3 + 11 + slot * (m.phone ? 8 : 10)) * m.k;
export function dotAt(m: Layout, n: number, slot: number): Point {
  const [x, y] = m.at[n], a = slot * 2.2 + n * 1.3, o = orbit(m, n, slot);
  return [x + Math.cos(a) * o, y + Math.sin(a) * o * SQUASH];
}
const slotOf = (coord: string) => Number(coord.split(":")[2]);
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
const id = (c: string) => c.slice(1);

function Mover({ points, t, back, color, label, clock, onClick, onHint, children }: { points: Point[]; t: number; back?: boolean; color: string; label: string; /** time left, written above it */ clock?: string; onClick: () => void; /** pointed at with a mouse, or no longer */ onHint: (at: Point | null) => void; children: ReactNode }) {
  const p = along(points, t);
  return (
    <g className="mover">
      <path d={line(points)} className="route" style={{ stroke: color }} />
      <g transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`} role="button" tabIndex={0} aria-label={label} onClick={onClick} onKeyDown={(e) => { if (e.key === "Enter") onClick(); }} {...pointing((on) => onHint(on ? [p.x, p.y] : null))}>
        <circle r="22" fill="transparent" />
        <g transform={`rotate(${(p.angle + (back ? 180 : 0)).toFixed(0)})`}><path d="M-14 0H-46" stroke={color} strokeWidth="5" strokeOpacity=".28" strokeLinecap="round" />{children}</g>
        {clock && <g transform="translate(0 -38)"><rect x="-34" y="-11" width="68" height="21" rx="10.5" fill="#0b0c22" fillOpacity=".9" stroke={color} /><text y="4" className="clock" style={{ fill: color }}>{clock}</text></g>}
      </g>
    </g>
  );
}
/** Only a mouse can point at something without pressing it. */
const pointing = (set: (on: boolean) => void) => ({ onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse") set(true); }, onPointerLeave: () => set(false) });

type Hint = { at: Point } & ({ planet: string } | { fleet: string } | { raid: true });
/** What you point at, in a few lines beside it (desktop). */
function HintCard({ m, hint }: { m: Layout; hint: Hint }) {
  const g = useFrontier(), s = g.save, [x, y] = hint.at;
  const box = (title: ReactNode, body: ReactNode, foot: string) => (
    <div className="hud hint" role="status" style={{ ...(x > m.w - 290 ? { right: m.w - x + 20 } : { left: x + 20 }), ...(y > m.h / 2 ? { bottom: m.h - y - 10 } : { top: y - 10 }) }}>
      <b>{title}</b>{body}<span className="muted">{foot}</span>
    </div>
  );
  if ("planet" in hint) {
    const p = F.planets(s).find((q) => q.coord === hint.planet);
    if (!p) return null;
    return box(p.owner === "home" ? s.homeName : p.name, <><span><PlanetLine p={p} open /></span>{traits(s, p)}{p.scanning.length > 0 && <span className="blue">Scan running, {duration(p.scanning[0].finishesAt - g.now)}</span>}</>, p.owner === "home" || p.known || p.colony || p.faction ? `${p.kind} · ${p.coord}` : p.coord);
  }
  if ("raid" in hint) {
    const raid = s.incoming;
    return raid && box(<span className="danger-text">{raid.rival ? `${rivalDef(raid.rival).short} comes for` : "Raid on"} {raid.target ? planetAt(s.seed, raid.target)?.name : s.homeName}</span>, <ForceLine force={raid.force} />, `Arrives in ${duration(raid.arrivesAt - g.now)}`);
  }
  const f = s.fleets.find((q) => q.id === hint.fleet);
  if (!f) return null;
  const place = f.find ? "a strange signal" : f.hunt ? "an ambush" : planetAt(s.seed, f.coord)?.name ?? f.coord;
  return box(f.phase === "back" ? "Fleet coming home" : f.phase === "out" ? `Fleet to ${place}` : `Fleet at ${place}`, <ForceLine force={f.ships} />,
    f.phase === "out" ? `Arrives in ${duration(f.arrivesAt - g.now)}` : f.phase === "back" ? `Home in ${duration((f.returnsAt ?? g.now) - g.now)}` : f.phase === "holding" ? "Holding the planet until the outpost stands" : "Waits for your orders");
}

/** What is special about a planet you know, for the hint beside it. */
function traits(s: F.FSave, p: F.PlanetView) {
  const rare = featureKnown(s, p.coord), shift = shiftAt(s, p.coord);
  if (p.owner === "home" || !(p.known || p.colony)) return null;
  return <><span className="blue">{madeFor(s, p.coord)}</span>{rare && <span className="gold">{FEATURES[rare].name}</span>}{shift && <span className="gold">{SHIFTS[shift.id].name}{shift.on ? " now" : " coming"}</span>}</>;
}

const until = (ms: number) => duration(ms).replace(/ \d\ds$/, "");

export function SectorMap({ m, systems, picked, onPick, onScout, onBeast }: { onBeast: () => void; m: Layout; systems: SystemView[]; picked: number | null; onPick: (n: number) => void; onScout: () => void }) {
  const g = useFrontier();
  const { save: s, now } = g;
  const [hint, setHint] = useState<Hint | null>(null);
  const you = s.race, tone = (h: Holder) => colorOf(h, you);
  const sight = (n: number) => systems[n - 1].sight;
  const lanes = viewLanes(s, systems).filter(({ a, b }) => sight(a) !== "dark" && sight(b) !== "dark" && (sight(a) === "open" || sight(b) === "open"));
  const lit = systems.filter((v) => v.sight === "open");
  const look = `${m.w}x${m.h}:${m.at[1]}:${systems.map((v) => `${v.sight}${v.holder}${v.second}`).join()}`;
  const [glows, clear] = useMemo((): [Glow[], Clear[]] => [
    lit.flatMap((v) => [{ x: m.at[v.n][0], y: m.at[v.n][1], color: tone(v.holder), size: (v.holder === "wild" ? 90 : 135) * m.k }, ...(v.second ? [{ x: m.at[v.n][0] + 40 * m.k, y: m.at[v.n][1] - 34 * m.k, color: tone(v.second), size: 80 * m.k }] : [])]),
    systems.filter((v) => v.sight !== "dark").map((v) => ({ x: m.at[v.n][0], y: m.at[v.n][1], r: (v.sight === "open" ? 185 : 80) * m.k, full: v.sight === "open" ? 1 : 0.3 })),
  ], [look]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = [...new Set(lit.flatMap((v) => v.dots.map((d) => lookFor(planetAt(s.seed, d.coord)!.kind))))];
  const path = (to: number, coord?: string): Point[] => {
    const end = coord ? dotAt(m, to, slotOf(coord)) : m.at[to];
    return to === 1 ? [m.at[1], end] : [...route(1, to).slice(0, -1).map((n) => m.at[n]), end];
  };
  /** The part of a route you can see. What comes out of the fog appears halfway the last lane. */
  const outOfFog = (nodes: number[]): Point[] => {
    const i = nodes.findIndex((n) => sight(n) !== "dark");
    if (i <= 0) return nodes.map((n) => m.at[n]);
    const a = m.at[nodes[i - 1]], b = m.at[nodes[i]];
    return [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...nodes.slice(i).map((n) => m.at[n])];
  };
  const next = s.world?.front.next;
  const raid = s.incoming, hit = raid ? raidTarget(raid) : 0;
  const project = (c: string) => warOf(s).projects.find((p) => p.site === c);
  const strange = signals(s);
  const scout = s.world?.event?.key === "scout";
  return (
    <>
      <Backdrop w={m.w} h={m.h} seed={s.seed} glows={glows} clear={clear} look={look} />
      <svg className="starmap" viewBox={`0 0 ${m.w} ${m.h}`} width={m.w} height={m.h} role="group" aria-label="Map of the sector">
        <defs>
          {[...new Set([...lit.map((v) => tone(v.holder)), UNKNOWN])].map((c) => <radialGradient key={c} id={`sun${id(c)}`}><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor="#fff1d6" /><stop offset=".5" stopColor={c} /><stop offset=".66" stopColor={c} stopOpacity=".5" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>)}
          {kinds.map((l) => <radialGradient key={l.light} id={`pl${id(l.light)}`} cx=".32" cy=".3" r=".85"><stop offset="0" stopColor="#fff" /><stop offset=".25" stopColor={l.light} /><stop offset="1" stopColor={l.dark} /></radialGradient>)}
        </defs>
        {lanes.map(({ a, b, state }) => {
          const d = line([m.at[a], m.at[b]]), open = sight(a) === "open" && sight(b) === "open";
          return (
            <g key={`${a}-${b}`}>
              <path d={d} className={`way ${open ? state : "unsure"}`} style={state === "supply" ? { stroke: PEOPLE_COLOR[you] } : undefined} />
              {/* Traffic: your convoys on your lanes, patrols on theirs. */}
              {open && (state === "supply" || state === "remnant") && [0, 1].map((k) => (
                <circle key={k} r="2.1" className="traffic" fill={state === "supply" ? "#fff" : "#ff9078"} style={{ offsetPath: `path("${k ? line([m.at[b], m.at[a]]) : d}")`, animationDuration: `${14 + ((a * 5 + b * 3 + k * 4) % 9)}s`, animationDelay: `${-((a + b * k) * 3)}s` }} />
              ))}
            </g>
          );
        })}
        {systems.map((v) => {
          if (v.sight === "dark") return null;
          const [x, y] = m.at[v.n], r = SIZE[v.n] * m.k, c = tone(v.holder), open = v.sight === "open", name = open ? nameOfSystem(s, v.n) : "Unknown signal";
          const last = orbit(m, v.n, Math.max(...v.dots.map((d) => d.slot)));
          return (
            <g key={v.n} className={`sun ${picked === v.n ? "on" : ""}`} role="button" tabIndex={0} aria-pressed={picked === v.n} aria-label={`${name}${open ? `, ${v.holder === "you" ? "yours" : v.holder === "remnant" ? "Remnant" : v.holder === "wild" ? "unclaimed" : v.holder === "unknown" ? "unknown" : isRival(v.holder) ? rivalDef(v.holder).name : factionDef(v.holder).name}` : ""}`}
              onClick={() => onPick(v.n)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(v.n); } }}>
              <ellipse cx={x} cy={y} rx={open ? last + 8 : 40} ry={open ? last * SQUASH + 14 : 40} fill="transparent" />
              {picked === v.n && <ellipse cx={x} cy={y} rx={(open ? last : r) + 12} ry={(open ? last * SQUASH : r) + 12} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" strokeDasharray="3 5" />}
              {hit === v.n && <circle cx={x} cy={y} r={r + 8} fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2.5" className="pulse" />}
              {!open ? <>
                <circle cx={x} cy={y} r={r * 0.95} fill="none" stroke="#c9c6ee" strokeOpacity=".5" strokeDasharray="3 6" />
                <circle cx={x} cy={y} r={r * 0.95} fill="none" stroke="#c9c6ee" strokeOpacity=".5" className="pulse" />
                <circle cx={x} cy={y} r={r * 0.34} fill="#d9d6f6" opacity=".7" className="twinkle" />
              </> : <>
                {v.dots.map((d) => <ellipse key={d.coord} cx={x} cy={y} rx={orbit(m, v.n, d.slot)} ry={orbit(m, v.n, d.slot) * SQUASH} fill="none" stroke="#fff" strokeOpacity=".13" />)}
                <circle cx={x} cy={y} r={r * 1.7} fill={`url(#sun${id(c)})`} opacity=".9" />
                {v.n === 9 && actAt(s, now).id === 4 && RINGS.map((ring, i) => i >= warOf(s).siege.ring && <circle key={ring.name} cx={x} cy={y} r={r + 6 + (RINGS.length - i) * 5} fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" strokeDasharray={`${18 - i * 4} 5`} strokeOpacity=".9" />)}
                {v.dots.map((d) => {
                  const [dx, dy] = dotAt(m, v.n, d.slot), size = (d.home ? 8.5 : 4.8 + rand(v.n * 31 + d.slot) * 2.8) * Math.max(0.85, m.k), done = project(d.coord), known = d.holder !== "unknown";
                  return (
                    <g key={d.coord} transform={`translate(${dx.toFixed(1)} ${dy.toFixed(1)})`} {...pointing((on) => setHint(on ? { at: [dx, dy], planet: d.coord } : null))}>
                      <circle r="13" fill="transparent" />
                      <circle r={size} fill={known ? `url(#pl${id(lookFor(planetAt(s.seed, d.coord)!.kind).light)})` : "#1b1a35"} stroke={known ? "none" : "#b4b8d8"} strokeDasharray={known ? undefined : "2 2"} />
                      {known && d.holder !== "wild" && <circle r={size + 3.4} fill="none" stroke={d.lost ? PEOPLE_COLOR.remnant : tone(d.holder)} strokeWidth={d.lost ? 3 : 1.9} strokeDasharray={d.lost ? "4 3" : undefined} />}
                      {featureKnown(s, d.coord) && <path d="M0 11L3 14L0 17L-3 14Z" fill="#8fe3ff"><title>A rare find</title></path>}
                      {shiftAt(s, d.coord) && <circle r={size + 6.5} fill="none" stroke="#ffb95e" strokeWidth="1.6" strokeDasharray="2 4" className={shiftAt(s, d.coord)!.on ? "twinkle" : undefined}><title>This planet is changing</title></circle>}
                      {done && <path d="M0 -15L3 -11L0 -7L-3 -11Z" fill={done.done >= 3 ? "#ffe9a8" : "none"} stroke="#ffe9a8" strokeWidth="1.4" className={done.until ? "twinkle" : undefined} />}
                    </g>
                  );
                })}
                {strange.includes(v.n) && <g className="signal-mark" transform={m.phone ? `translate(${x + (x < m.w / 2 ? 1 : -1) * (last + 13)} ${y - 6}) scale(.8)` : `translate(${x - last * 0.76 - 14} ${y - last * SQUASH * 0.76 - 12})`}><title>A strange signal</title><circle r="15" className="pulse" /><path d="M0 -11L11 0L0 11L-11 0Z" /><text y="5">?</text></g>}
                {v.camp && <g transform={`translate(${x + r + 16} ${y - r - 14})`}><title>The Drift camps here</title><circle r="11" fill="#0c0920" fillOpacity=".8" stroke={PEOPLE_COLOR.drift} strokeWidth="1" /><g transform="translate(-8 -8)"><g transform="scale(.66)"><Emblem people="drift" /></g></g></g>}
              </>}
              <text x={x} y={y + (open ? last * SQUASH + 22 : r + 20)} className={open ? "" : "vague"}>{name}</text>
            </g>
          );
        })}
        {gatherings(s).map(({ at: c, system }) => {
          const n = systemOf(c), [x, y] = sight(n) === "open" ? dotAt(m, n, slotOf(c)) : m.at[n], to = m.at[system];
          return (
            <g key={c + system} className="plan">
              <title>The Remnant gathers here</title>
              <path d={`M${x} ${y}Q${(x + to[0]) / 2 + 22} ${(y + to[1]) / 2 - 26} ${to[0]} ${to[1]}`} className="threat" />
              <circle cx={x} cy={y} r="11" fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" className="pulse" />
              <path d={`M${x - 7} ${y - 13}l7 -5l7 5`} fill="none" stroke="#ffb08a" strokeWidth="2" />
            </g>
          );
        })}
        <Lords m={m} sight={sight} onPick={onPick} />
        {(s.world?.quarrel || s.factions?.war) && <Quarrel m={m} seen={(n) => sight(n) === "open"} />}
        <Sky m={m} sight={sight} onPick={onPick} onBeast={onBeast} />
        <Rivals m={m} sight={sight} onPick={onPick} />
        <Friends m={m} onPick={onPick} />
        <Scans m={m} open={(n) => sight(n) === "open"} />
        {s.fleets.filter((f) => f.phase !== "home").map((f) => {
          const n = systemOf(f.coord), p = fleetAt(f, now);
          const end = f.phase === "out" ? f.arrivesAt : f.phase === "back" ? f.returnsAt ?? now : now;
          const label = f.find && f.phase === "out" ? `Fleet to a signal, ${duration(end - now)}` : f.hunt && f.phase === "out" ? `Ambush, ${duration(end - now)}` : f.phase === "out" ? `Fleet to ${f.coord}, ${duration(end - now)}` : f.phase === "back" ? `Fleet coming home, ${duration(end - now)}` : `Fleet on ${f.coord}`;
          return (
            <Mover key={f.id} points={path(n, sight(n) === "open" && !f.hunt && !f.find ? f.coord : undefined)} t={p.at} back={p.homeward} color={PEOPLE_COLOR[you]} label={label} clock={end > now ? until(end - now) : undefined} onClick={() => onPick(n)} onHint={(at) => setHint(at && { at, fleet: f.id })}>
              <ShipShape unit="escort" people={you} />
              {F.shipCount(f.ships) > 3 && <g transform="translate(-17 16) scale(.62)"><ShipShape unit="striker" people={you} /></g>}
              {f.partner && f.phase === "out" && <g transform="translate(-16 -16) scale(.62)"><ShipShape unit="escort" people={f.partner.id} /></g>}
            </Mover>
          );
        })}
        {scout && (() => { const [x, y] = [m.at[1][0] + 58 * m.k, m.at[1][1] - 74 * m.k]; return (
          <g transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label="A damaged scout" className="scout" onClick={onScout} onKeyDown={(e) => { if (e.key === "Enter") onScout(); }}>
            <circle r="26" fill="transparent" /><circle r="16" fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" className="pulse" />
            <g className="hover"><g transform="rotate(152)"><ShipShape unit="drone" people="remnant" /></g><circle cx="9" cy="-6" r="3" fill="#ffb95e" className="twinkle" /><circle cx="14" cy="-9" r="4" fill="#9fa3bd" opacity=".4" className="smoke" /></g>
          </g>
        ); })()}
        {/* Where you can still catch the raid, and when it passes. */}
        {raid && meetPoints(s, raid, now).map((p) => { const [x, y] = m.at[p.system]; return (
          <g key={p.system} className="meet-point" transform={`translate(${x} ${y - 40 * m.k})`}><title>The raid passes here</title><rect x="-31" y="-11" width="62" height="20" rx="10" /><text y="3">{until(p.at - now)}</text></g>
        ); })}
        {next && sight(systemOf(next.coord)) === "open" && (() => { const [x, y] = dotAt(m, systemOf(next.coord), slotOf(next.coord)); return <g className="front-goal"><title>{next.dig ? "The Remnant digs in here next" : "The front comes here next"}</title><circle cx={x} cy={y} r="13" className="pulse" /><path d={`M${x} ${y - 14}l-5 -9h10Z`} /></g>; })()}
        {raid && (
          <Mover points={outOfFog(raidRoute(raid))} t={raidAt(raid, now)} color={raid.rival ? rivalDef(raid.rival).color : "#ff6a52"} label={`${raid.rival ? rivalDef(raid.rival).name : "Remnant raid"}, ${duration(raid.arrivesAt - now)}`} clock={until(raid.arrivesAt - now)} onClick={() => onPick(hit)} onHint={(at) => setHint(at && { at, raid: true })}>
            {raid.rival ? <RivalFace id={raid.rival} /> : <>
              <ShipShape unit="raider" people="remnant" />
              <g transform="translate(-16 -16) scale(.62)"><ShipShape unit="drone" people="remnant" /></g>
              <g transform="translate(-16 16) scale(.62)"><ShipShape unit="drone" people="remnant" /></g>
            </>}
          </Mover>
        )}
      </svg>
      {hint && <HintCard m={m} hint={hint} />}
    </>
  );
}

/** Scans that are running: a beam from your base, and a bar at the planet that fills up. One per planet: the first to finish. */
function Scans({ m, open }: { m: Layout; open: (n: number) => boolean }) {
  const { save: s, now } = useFrontier();
  const first = F.planets(s).flatMap((p) => p.scanning.slice(0, 1));
  return first.map((j, i) => {
    const n = systemOf(j.coord), [sx, sy] = m.at[n], w = 34;
    // In a system you don't know there are no planets to point at yet: the bars stand in a row under the signal.
    const row = first.slice(0, i).filter((x) => systemOf(x.coord) === n).length;
    const [x, y] = open(n) ? dotAt(m, n, slotOf(j.coord)) : [sx, sy];
    const dx = x - sx, beside = open(n) && Math.abs(dx) > 12, by = !open(n) ? sy + 48 * m.k + row * 12 : beside ? y - 2.5 : y + (y > sy ? 14 : -19);
    const bx = Math.max(4, Math.min(m.w - w - 4, beside ? (dx > 0 ? x + 14 : x - 14 - w) : x - w / 2));
    const label = `${scanDef(j.kind).name} of ${j.coord}, ${duration(j.finishesAt - now)}`;
    return (
      <g key={j.id} className="scan-mark" role="img" aria-label={label}>
        <title>{label}</title>
        <path d={line([m.at[1], [x, y]])} className="beam" />
        <circle cx={x} cy={y} r="10" className="pulse" />
        <circle cx={x} cy={y} r="10" />
        <rect x={bx - 2} y={by - 2} width={w + 4} height="9" rx="4.5" className="track" />
        <rect x={bx} y={by} width={w * doneShare(j.startedAt, j.finishesAt, now)} height="5" rx="2.5" className="fill" />
      </g>
    );
  });
}

/** The generals and their fleets: in sight where you can see them, a rumour where you can't. */
function Lords({ m, sight, onPick }: { m: Layout; sight: (n: number) => string; onPick: (n: number) => void }) {
  const { save: s, now } = useFrontier();
  return GENERALS.map((d) => {
    const l = s.world?.lords?.[d.id];
    if (!l || l.goneUntil || (l.raid && s.incoming?.id === l.raid)) return null;
    const n = systemOf(l.coord), from = systemOf(l.from), spot = (c: string): Point => (sight(systemOf(c)) === "open" ? dotAt(m, systemOf(c), slotOf(c)) : m.at[systemOf(c)]);
    if (sight(n) !== "open") {
      if (sight(n) !== "near") return null;
      const [x, y] = m.at[n];
      return <g key={d.id} className="lord" transform={`translate(${x + 24 * m.k} ${y - 30 * m.k})`} opacity=".75"><title>{`Rumour: ${d.name} was heard here`}</title><circle r="11" fill="#2a0f16" stroke={PEOPLE_COLOR.remnant} strokeDasharray="3 3" /><text y="4.5">?</text></g>;
    }
    const goal = spot(l.coord), way: Point[] = l.here || l.from === l.coord ? [goal] : sight(from) === "open" ? [spot(l.from), ...route(from, n).slice(1, -1).map((k) => m.at[k]), goal] : [[(m.at[from][0] + goal[0]) / 2, (m.at[from][1] + goal[1]) / 2], goal];
    const p = way.length > 1 ? along(way, doneShare(l.leftAt, l.arrivesAt, now)) : { x: goal[0], y: goal[1], angle: 0 }, label = `${d.name}, ${l.here ? `on ${planetAt(s.seed, l.coord)!.name}` : `on the way to ${planetAt(s.seed, l.coord)!.name}`}`;
    return (
      <g key={d.id} className="lord" role="button" tabIndex={0} aria-label={label} onClick={() => onPick(n)} onKeyDown={(e) => { if (e.key === "Enter") onPick(n); }}>
        <title>{label}</title>
        {way.length > 1 && <path d={line(way)} className="threat" opacity=".55" />}
        {l.here && <circle cx={goal[0]} cy={goal[1]} r="14" fill="none" stroke={PEOPLE_COLOR.remnant} strokeWidth="2" strokeDasharray="5 4" />}
        <g transform={`translate(${(p.x + (l.here ? 20 : 0)).toFixed(1)} ${(p.y - (l.here ? 20 : 0)).toFixed(1)})`}>
          <circle r="22" fill="transparent" />
          <clipPath id={`lord-${d.id}`}><circle r="13" /></clipPath>
          <circle r="14.5" fill="#2a0f16" stroke={PEOPLE_COLOR.remnant} strokeWidth="2.2" />
          <image href={FACES[d.name].src} x="-13" y="-13" width="26" height="26" preserveAspectRatio="xMidYMid slice" clipPath={`url(#lord-${d.id})`} />
        </g>
      </g>
    );
  });
}

/** What is larger than all of you: a star that went out, a dark world passing by, and the Leviathan. */
function Sky({ m, sight, onPick, onBeast }: { m: Layout; sight: (n: number) => string; onPick: (n: number) => void; onBeast: () => void }) {
  const { save: s, now } = useFrontier();
  const dead = deadStar(s), rogue = rogueAt(s), l = s.ending ? null : leviathanOf(s), press = (f: () => void) => ({ role: "button", tabIndex: 0, onClick: f, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") f(); } });
  const at = (n: number): Point => m.at[n], out: Point = l ? [at(l.system)[0] * 1.5 - m.w * 0.25, at(l.system)[1] * 1.5 - m.h * 0.25] : [0, 0];
  const way: Point[] = l ? [l.from ? at(l.from) : out, at(l.system)] : [], p = l ? (l.here ? { x: way[1][0], y: way[1][1], angle: 0 } : along(way, doneShare(l.leftAt, l.arrivesAt, now))) : null, left = !!l && way[1][0] < way[0][0], k = Math.max(0.62, m.k * 0.9);
  return (
    <>
      {dead && sight(dead) === "open" && (() => { const [x, y] = at(dead), r = SIZE[dead] * m.k; return <g pointerEvents="none"><circle cx={x} cy={y} r={r * 1.5} fill="#05030f" opacity=".82" /><circle cx={x} cy={y} r={r * 1.5} fill="none" stroke="#9fc3ff" strokeOpacity=".6" strokeDasharray="1 5" /><circle cx={x} cy={y} r={r * 0.3} fill="#eaf2ff" className="twinkle" /></g>; })()}
      {rogue && sight(rogue) !== "dark" && (() => { const [x, y] = at(rogue); return (
        <g className="scout" transform={`translate(${x - 58 * m.k} ${y + 40 * m.k})`} aria-label="The dark world" {...press(() => onPick(rogue))}>
          <title>The dark world</title><circle r="24" fill="transparent" /><circle r="17" fill="none" stroke="#8fa6d8" strokeWidth="1.5" className="pulse" /><circle r="11" fill="#0a0d18" stroke="#8fa6d8" strokeWidth="1.4" /><path d="M-8,-7 A11,11 0 0 1 9,-6" fill="none" stroke="#dbe6ff" strokeWidth="1.6" /><circle cx="3" cy="3" r="1" fill="#ffd9a0" className="twinkle" />
        </g>
      ); })()}
      {l && p && (
        <g aria-label={l.here ? "The Leviathan, resting" : `The Leviathan, ${duration(l.arrivesAt - now)}`} {...press(onBeast)} className="leviathan">
          <title>The Leviathan</title>
          {!l.here && <path d={line(way)} fill="none" stroke="#6fe0d2" strokeWidth="1.6" strokeDasharray="1 9" strokeLinecap="round" opacity=".7" />}
          <g transform={`translate(${p.x.toFixed(1)} ${(p.y - (l.here ? 6 : 0)).toFixed(1)})`}>
            <g transform={`${l.here ? "" : `rotate(${(left ? p.angle + 180 : p.angle).toFixed(0)})`} scale(${left ? -k : k} ${k})`}><ellipse rx="78" ry="34" fill="#041018" opacity=".5" /><BeastShape /></g>
          </g>
        </g>
      )}
    </>
  );
}

function RivalFace({ id }: { id: RivalId }) {
  const d = rivalDef(id);
  return <><clipPath id={`rv-${id}`}><circle r="13" /></clipPath><circle r="15" fill="#0c0f1c" stroke={d.color} strokeWidth="2.6" /><image href={FACES[d.name].src} x="-13" y="-13" width="26" height="26" preserveAspectRatio="xMidYMid slice" clipPath={`url(#rv-${id})`} /></>;
}
/** The other commanders: a ring around their base, and their fleet when it is out. In the fog you see nothing of them. */
function Rivals({ m, sight, onPick }: { m: Layout; sight: (n: number) => string; onPick: (n: number) => void }) {
  const { save: s, now } = useFrontier();
  return RIVAL_IDS.map((id) => {
    const r = rivalsOf(s)[id], d = rivalDef(id);
    if (!r?.worlds.length || r.out) return null;
    const base = r.worlds[0], n = systemOf(base), f = r.flight, on = (c: string) => sight(systemOf(c)) === "open", press = (k: number) => ({ role: "button", tabIndex: 0, onClick: () => onPick(k), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") onPick(k); } });
    const [x, y] = dotAt(m, n, slotOf(base)), way = f && (on(f.from) || on(f.to)) ? route(systemOf(f.from), systemOf(f.to)).map((k) => m.at[k]) : null, path: Point[] = f && way ? [dotAt(m, systemOf(f.from), slotOf(f.from)), ...way.slice(1, -1), dotAt(m, systemOf(f.to), slotOf(f.to))] : [], p = f && way ? along(path, doneShare(f.leftAt, f.arrivesAt, now)) : null;
    return (
      <g key={id}>
        {on(base) && <g aria-label={`Base of ${d.name}`} {...press(n)} className="lord"><title>{`Base of ${d.name}`}</title><circle cx={x} cy={y} r="11" fill="none" stroke={d.color} strokeWidth="1.6" /><path d={`M${x},${y - 11} v-13 l11,4 l-11,4`} fill={d.color} stroke={d.color} strokeWidth="1.4" strokeLinejoin="round" /></g>}
        {f && p && <g aria-label={`${d.name}, on the way, ${duration(f.arrivesAt - now)}`} {...press(systemOf(f.to))} className="lord"><title>{`${d.name}, on the way to ${on(f.to) ? planetAt(s.seed, f.to)!.name : "the fog"}`}</title><path d={line(path)} fill="none" stroke={d.color} strokeWidth="1.8" strokeDasharray="5 6" opacity=".6" /><g transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}><RivalFace id={id} /></g></g>}
      </g>
    );
  });
}

/** Friends who come to help: a raid to meet, or goods to bring. */
function Friends({ m, onPick }: { m: Layout; onPick: (n: number) => void }) {
  const { save: s, now } = useFrontier();
  return (s.factions?.flights ?? []).map((f) => (
    <Mover key={f.id} points={route(f.from, f.to).map((n) => m.at[n])} t={doneShare(f.leftAt, f.arrivesAt, now)} color={PEOPLE_COLOR[f.who]} label={`${factionDef(f.who).name}: ${f.kind === "convoy" ? "a convoy for you" : "on the way to meet the raid"}, ${duration(f.arrivesAt - now)}`} clock={until(f.arrivesAt - now)} onClick={() => onPick(f.to)} onHint={() => {}}>
      <ShipShape unit={f.kind === "convoy" ? "lander" : "escort"} people={f.who} />
      <g transform="translate(-17 15) scale(.62)"><ShipShape unit={f.kind === "convoy" ? "escort" : "striker"} people={f.who} /></g>
    </Mover>
  ));
}

/** Two factions fighting it out: sparks between their worlds, as far as you can see them. */
function Quarrel({ m, seen }: { m: Layout; seen: (n: number) => boolean }) {
  const { save: s } = useFrontier();
  const where = (s.factions!.war ?? s.world!.quarrel!).pair.map((who) => { const c = s.factions!.of[who].planets.at(-1); return c ? { n: systemOf(c), p: dotAt(m, systemOf(c), slotOf(c)) } : { n: s.factions!.camp, p: m.at[s.factions!.camp] }; });
  if (!where.every((x) => seen(x.n))) return null;
  const [a, b] = where.map((x) => x.p);
  return (
    <g className="plan">
      <title>Two factions are fighting</title>
      <path d={line([a, b])} stroke="#ffe9a8" strokeWidth="1.6" strokeDasharray="2 9" className="twinkle" />
      {[0.35, 0.5, 0.65].map((t, i) => { const p = along([a, b], t); return <circle key={t} cx={p.x} cy={p.y} r="3.4" fill="#ffe9a8" className="spark" style={{ animationDelay: `${i * 0.5}s` }} />; })}
    </g>
  );
}

export function Key({ systems }: { systems: SystemView[] }) {
  const { save: s } = useFrontier();
  const seen = new Set(systems.flatMap((v) => v.dots.map((d) => d.holder)));
  const items: [string, string][] = [["You", PEOPLE_COLOR[s.race]], ["Remnant", PEOPLE_COLOR.remnant], ...FACTIONS.filter((f) => seen.has(f.id)).map((f): [string, string] => [f.name, PEOPLE_COLOR[f.id]]), ...RIVALS.filter((r) => seen.has(r.id)).map((r): [string, string] => [r.name, r.color]), ["Unclaimed", WILD]];
  return <div className="map-key">{items.map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}<span><i className="open" />Not scanned</span></div>;
}

/** Who holds a planet, as far as you know. */
function PlanetLine({ p, open }: { p: F.PlanetView; open: boolean }) {
  const owner = p.owner === "home" ? "home" : p.colony ? "yours" : p.known;
  return <>{!open ? "scan it to see what it is" : owner === "home" ? "your base" : p.colony ? <span className={p.colony.occupier ? "danger-text" : "teal"}>{p.colony.occupier ? "occupied by the Remnant" : `yours · ${roleDef(p.colony.role).name} ${p.colony.level}`}</span> : p.faction ? <span style={{ color: PEOPLE_COLOR[p.faction] }}>{factionDef(p.faction).name}</span> : p.rival ? <span style={{ color: rivalDef(p.rival).color }}>{rivalDef(p.rival).name}</span> : owner === "remnant" ? `Remnant${p.defence ? ` · ${range(p.defence.drones)} drones, ${range(p.defence.turrets)} turrets` : ""}` : owner === "wild" ? "unclaimed" : "not scanned yet"}</>;
}

/** The planets of one system, one line each. A signal only shows that something is there. */
export function PlanetRows({ v }: { v: SystemView }) {
  const g = useFrontier();
  const s = g.save, open = v.sight === "open";
  return (
    <div className="rows">
      {F.planets(s).filter((p) => p.system === v.n).map((p) => {
        return (
          <button key={p.coord} className={`row planet-row ${g.target === p.coord ? "on" : ""}`} onClick={() => (p.owner === "home" ? g.setView("base") : g.setTarget(p.coord))}>
            <PlanetArt kind={p.kind} id={p.coord} size={38} hidden={!open || (!p.known && !p.colony && !p.faction)} role={p.colony?.role} level={p.colony?.level} lost={!!p.colony?.occupier} tone={PEOPLE_COLOR[s.race]} />
            <span className="grow" style={{ textAlign: "left" }}>
              {p.owner === "home" ? s.homeName : open ? p.name : `Signal ${"ABCDEF"[p.slot - 1]}`} <span className="mono muted" style={{ fontSize: 11 }}>{p.coord}</span>
              <div className="muted" style={{ fontSize: 12 }}>
                <PlanetLine p={p} open={open} />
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
