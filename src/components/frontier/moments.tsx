"use client";

// Big moments fill the screen (Plan 6, 6.2): a landing, a conquest, a loss and a new chapter. Only while you watch;
// after an absence the recap tells it. Rules in game/frontier/moments.ts.

import { useState } from "react";
import { chapterMoment, momentsSince, type Moment, type MomentKind } from "@/game/frontier/moments";
import { ACTS } from "@/game/frontier/season";
import { planetAt } from "@/game/frontier/sector";
import { rand } from "@/game/rand";
import { lookFor } from "../art";
import { Sheet } from "./planet";
import { WatchButton } from "./replay";
import { LandingCard } from "./screens";
import { PEOPLE_COLOR, ShipShape, type People } from "./ships";
import { useFrontier } from "./state";

const SEEN = "afternet.frontier.act.v1";
const seenAct = (season: number) => { try { const [a, b] = (localStorage.getItem(SEEN) ?? "").split(":").map(Number); return a === season ? b : 0; } catch { return 4; } };

/** One wide picture; on a phone you see the middle of it. */
export function MomentArt({ kind, you, light, dark, act = 1 }: { kind: MomentKind; you: People; light: string; dark: string; act?: number }) {
  const c = PEOPLE_COLOR[you], red = PEOPLE_COLOR.remnant, tone = kind === "loss" || act > 2 && kind === "chapter" ? red : c;
  return (
    <svg className={`moment-art ${kind}`} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="mo-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060414" /><stop offset=".6" stopColor="#1b1444" /><stop offset="1" stopColor={tone} stopOpacity=".75" /></linearGradient>
        <radialGradient id="mo-ball" cx=".34" cy=".28" r=".85"><stop offset="0" stopColor="#fff" /><stop offset=".18" stopColor={light} /><stop offset=".75" stopColor={dark} /><stop offset="1" stopColor="#05040f" /></radialGradient>
        <radialGradient id="mo-glow"><stop offset="0" stopColor={tone} stopOpacity=".75" /><stop offset="1" stopColor={tone} stopOpacity="0" /></radialGradient>
        <linearGradient id="mo-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light} /><stop offset=".25" stopColor={dark} /><stop offset="1" stopColor="#06050f" /></linearGradient>
        <linearGradient id="mo-fire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff6d8" /><stop offset=".4" stopColor="#ffb95e" /><stop offset="1" stopColor="#ff6a3c" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#mo-sky)" />
      {Array.from({ length: 170 }, (_, i) => <circle key={i} cx={(rand(i * 5 + 1) * 1600).toFixed(0)} cy={(rand(i * 5 + 2) * 620).toFixed(0)} r={[1, 1.5, 2.4][i % 3]} fill="#fff" opacity={0.25 + rand(i) * 0.6} className={i % 9 ? undefined : "twinkle"} />)}
      {kind === "landing" && <>
        <circle cx="1010" cy="190" r="70" fill="url(#mo-ball)" />
        <path d={`M0 640${Array.from({ length: 17 }, (_, i) => `L${i * 100} ${(600 - rand(i + 31) * 110).toFixed(0)}`).join("")}V900H0Z`} fill={dark} opacity=".6" />
        <path d="M0 690Q800 610 1600 690V900H0Z" fill="url(#mo-soil)" />
        <g className="mo-down"><path d="M765 470L800 700L835 470Z" fill="url(#mo-fire)" className="mo-flame" /><g transform="translate(800 400) rotate(-90) scale(8)"><ShipShape unit="lander" people={you} /></g></g>
        <g className="mo-dust">{Array.from({ length: 16 }, (_, i) => <ellipse key={i} cx={800 + (i % 2 ? 1 : -1) * (30 + i * 19)} cy={676 - rand(i + 3) * 18} rx={46 + rand(i) * 40} ry={16 + rand(i + 9) * 14} fill={light} opacity=".3" />)}</g>
        {[[640, 250, 2.4], [1030, 340, 2]].map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) rotate(12) scale(${k})`} opacity=".9"><ShipShape unit="escort" people={you} /></g>)}
      </>}
      {kind === "conquest" && <>
        <circle cx="800" cy="420" r="430" fill="url(#mo-glow)" className="mo-rays" />
        <g className="mo-rays" stroke={c} strokeOpacity=".22" strokeWidth="16">{Array.from({ length: 18 }, (_, i) => <path key={i} d={`M800 420L${(800 + Math.cos((i * Math.PI) / 9) * 1000).toFixed(0)} ${(420 + Math.sin((i * Math.PI) / 9) * 1000).toFixed(0)}`} />)}</g>
        <circle cx="800" cy="470" r="185" fill="url(#mo-ball)" />
        <ellipse cx="800" cy="470" rx="300" ry="76" fill="none" stroke={c} strokeWidth="9" className="mo-ring" pathLength="100" />
        <g className="mo-flag"><path d="M800 288V130" stroke="#f3eeff" strokeWidth="8" strokeLinecap="round" /><path d="M804 134C850 112 880 160 930 136V214C880 238 850 190 804 212Z" fill={c} /></g>
        {[-1, 1].flatMap((d) => [0, 1, 2].map((i) => <g key={`${d}${i}`} transform={`translate(${800 + d * (190 + i * 92)} ${640 + i * 40}) scale(${d * 2.3} 2.3)`}><ShipShape unit={i ? "striker" : "escort"} people={you} /></g>))}
      </>}
      {kind === "loss" && <>
        <circle cx="800" cy="430" r="430" fill="url(#mo-glow)" />
        <circle cx="800" cy="440" r="200" fill="url(#mo-ball)" /><circle cx="800" cy="440" r="200" fill="#2a0508" opacity=".6" />
        <path d="M705 330l40 50-22 34 52 38-12 62M880 300l-26 60 30 40-30 66 34 40" fill="none" stroke="#ff8a5c" strokeWidth="7" className="twinkle" />
        {[[720, 380], [845, 350], [770, 500], [880, 470], [812, 430], [700, 460]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="13" fill="#ffd98a" className="twinkle" style={{ animationDelay: `${i * -0.7}s` }} /><path d={`M${x} ${y}q-18 -70 14 -130`} stroke="#2b2430" strokeWidth="20" strokeOpacity=".75" fill="none" strokeLinecap="round" className="mo-smoke" /></g>)}
        <g className="mo-down">{[[800, 150, 6], [650, 215, 3.6], [950, 215, 3.6], [570, 300, 2.6], [1030, 300, 2.6]].map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) rotate(90) scale(${k})`}><ShipShape unit="raider" people="remnant" /></g>)}</g>
      </>}
      {kind === "chapter" && <>
        <circle cx="800" cy="400" r="420" fill="url(#mo-glow)" className="mo-rays" />
        {[330, 262, 194].slice(0, Math.max(1, act - 1)).map((q, i) => <circle key={q} cx="800" cy="400" r={q} fill="none" stroke={tone} strokeWidth={6 - i} strokeOpacity=".7" strokeDasharray={`${60 - i * 12} ${18 + i * 5}`} className="mo-orbit" style={{ animationDirection: i % 2 ? "reverse" : "normal" }} />)}
        <path d="M800 235L835 360L960 400L835 440L800 565L765 440L640 400L765 360Z" fill="#fff" fillOpacity=".92" /><path d="M800 300L822 378L900 400L822 422L800 500L778 422L700 400L778 378Z" fill={tone} />
        <path d="M0 800Q800 700 1600 800V900H0Z" fill="#070513" />
        {[[800, 610, 4.4], [700, 655, 3], [900, 655, 3], [615, 700, 2.2], [985, 700, 2.2]].slice(0, act > 2 ? 5 : act * 2 - 1).map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) rotate(-90) scale(${k})`}><ShipShape unit={act > 2 ? "raider" : "striker"} people={act > 2 ? "remnant" : you} /></g>)}
      </>}
    </svg>
  );
}

const EYEBROW: Record<MomentKind, string> = { landing: "Landed", conquest: "Conquest", loss: "Lost, for now", chapter: "A new chapter" };

export function Moments() {
  const g = useFrontier(), s = g.save;
  const [since, setSince] = useState(g.now), [act, setAct] = useState(() => seenAct(s.createdAt)), [orders, setOrders] = useState<string | null>(null);
  // What the recap told already doesn't come back as a surprise.
  const told = g.briefing?.until ?? 0;
  if (told > since) setSince(told);
  const landed = orders && s.fleets.find((f) => f.id === orders && f.phase === "landed");
  if (landed) return <Sheet title="Your fleet waits for orders" onClose={() => setOrders(null)}><div className="sheet-cards"><LandingCard f={landed} /></div></Sheet>;
  if (g.briefing || g.target || s.ending) return null;
  const m: Moment | null = chapterMoment(s, act, g.now) ?? momentsSince(s, since)[0] ?? null;
  if (!m) return null;
  const close = () => {
    if (m.kind === "chapter") { setAct(m.act!); try { localStorage.setItem(SEEN, `${s.createdAt}:${m.act}`); } catch { /* it shows once more */ } }
    else setSince(g.now);
  };
  const look = lookFor((m.coord && planetAt(s.seed, m.coord)?.kind) || "rocky");
  return (
    <div className="moment-full" role="dialog" aria-modal aria-label={m.title} key={m.key}>
      <MomentArt kind={m.kind} you={s.race} light={look.light} dark={look.dark} act={m.act} />
      <div className="moment-text">
        <span className="eyebrow">{m.kind === "chapter" ? `Act ${m.act} of ${ACTS.length}` : EYEBROW[m.kind]}</span>
        <h2>{m.title}</h2>
        <p>{m.text}</p>
        <WatchButton report={m.report} />
        <div className="moment-foot">
          {m.fleet ? <><button className="btn" onClick={close}>Later</button><button className="btn primary" autoFocus onClick={() => { setOrders(m.fleet!); close(); }}>Give orders</button></>
            : m.coord ? <><button className="btn" onClick={() => { close(); g.setTarget(m.coord!); }}>Look at the planet</button><button className="btn primary" autoFocus onClick={close}>Continue</button></>
            : <button className="btn primary" autoFocus onClick={close}>{m.kind === "chapter" && m.act === 1 ? "Begin" : "Continue"}</button>}
        </div>
      </div>
    </div>
  );
}
