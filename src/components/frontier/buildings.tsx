// The buildings of your base (Plan 5, 6.1). Each stands on y = 0, about 68 wide and at most 64 high, and gets more
// parts with its level. Light falls from the upper left. Drawn in code, no image files.

import { useId, type ReactNode } from "react";
import { rand } from "@/game/rand";
import type { RaceId } from "@/game/frontier/races";
import { mix } from "./hulls";
import { PEOPLE_COLOR, ShipShape } from "./ships";

const LINE = "#0a0e1a", LAMP = "#ffe3a0", STEEL = "#6d7d99", RUST = "#a8783f";
const upTo = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i);

/** Materials and parts, all in the light of one drawing. */
function kit(id: string, c: string) {
  const url = (k: string) => `url(#${id}${k})`;
  const across = (k: string, base: string) => <linearGradient id={id + k} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={mix(base, LINE, 0.35)} /><stop offset=".28" stopColor={mix(base, "#ffffff", 0.5)} /><stop offset=".55" stopColor={base} /><stop offset="1" stopColor={mix(base, LINE, 0.68)} /></linearGradient>;
  const down = (k: string, a: string, b: string) => <linearGradient id={id + k} x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>;
  const ball = (k: string, a: string, b: string, d: string) => <radialGradient id={id + k} cx=".34" cy=".28" r=".85"><stop offset="0" stopColor={a} /><stop offset=".45" stopColor={b} /><stop offset="1" stopColor={d} /></radialGradient>;
  const defs = (
    <defs>
      {across("cyl", STEEL)}{across("cylc", mix(c, STEEL, 0.35))}{across("rust", RUST)}
      {down("wall", "#5d6d8a", "#28334a")}{down("side", "#2c3750", "#141a2b")}{down("roof", "#a9b8d0", "#5d6d8a")}{down("trim", mix(c, "#ffffff", 0.35), mix(c, LINE, 0.35))}
      {down("cell", "#5aa0f2", "#12306b")}{down("beam", mix(STEEL, "#ffffff", 0.35), mix(STEEL, LINE, 0.4))}{down("dish", "#ffffff", "#66758f")}
      {ball("tank", "#eef4ff", "#8093b2", "#232d43")}{ball("dome", "#efe6ff", "#8f74e0", "#241a4d")}{ball("orb", "#ffffff", "#7fe0ff", "#1d6f94")}
      <radialGradient id={`${id}glow`}><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset=".3" stopColor="#7fe0ff" stopOpacity=".5" /><stop offset="1" stopColor="#7fe0ff" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}warm`}><stop offset="0" stopColor="#ffd98a" stopOpacity=".55" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient>
    </defs>
  );
  const edge = { stroke: LINE, strokeWidth: 0.7, strokeLinejoin: "round" as const };
  return {
    url, defs, edge,
    /** What it stands on, with its shadow. */
    slab: (w: number, lights = true) => <g><ellipse cx="3" cy="2.6" rx={w + 5} ry="4" fill="#000" opacity=".38" /><path d={`M${-w} 0L${-w + 3} -2.4H${w - 3}L${w} 0V2.2H${-w}Z`} fill={url("wall")} {...edge} /><path d={`M${-w + 3} -2.1H${w - 3}`} stroke="#a9b8d0" strokeWidth=".6" strokeOpacity=".7" />{lights && upTo(4).map((i) => <rect key={i} x={-w + 4 + (i * (2 * w - 10)) / 3} y=".5" width="2" height=".9" fill={i % 3 ? LAMP : c} />)}</g>,
    box: (x: number, w: number, h: number, y = -2, d = 5, wall = "wall") => (
      <g>
        <path d={`M${x + w} ${y}V${y - h}L${x + w + d} ${y - h - d * 0.5}V${y - d * 0.35}Z`} fill={url("side")} {...edge} />
        <path d={`M${x} ${y - h}L${x + d} ${y - h - d * 0.5}H${x + w + d}L${x + w} ${y - h}Z`} fill={url("roof")} {...edge} />
        <rect x={x} y={y - h} width={w} height={h} fill={url(wall)} {...edge} />
        <path d={`M${x + 0.5} ${y - h + 0.6}H${x + w - 0.5}`} stroke="#fff" strokeOpacity=".35" strokeWidth=".6" />
      </g>),
    windows: (x: number, y: number, cols: number, rows: number, seed: number, dx = 3.2, dy = 3.8) => <g>{upTo(cols * rows).map((i) => <rect key={i} x={x + (i % cols) * dx} y={y + Math.floor(i / cols) * dy} width={dx * 0.55} height={dy * 0.45} fill={rand(seed * 53 + i) > 0.28 ? LAMP : "#182238"} />)}</g>,
    /** A round tank or column with hoops. */
    drum: (x: number, w: number, h: number, mat = "cyl", y = -2) => (
      <g>
        <path d={`M${x} ${y}V${y - h}H${x + w}V${y}A${w / 2} ${w * 0.16} 0 0 1 ${x} ${y}Z`} fill={url(mat)} {...edge} />
        <ellipse cx={x + w / 2} cy={y - h} rx={w / 2} ry={w * 0.17} fill={url("roof")} {...edge} />
        {upTo(Math.floor(h / 8)).map((i) => <path key={i} d={`M${x} ${y - 6 - i * 8}A${w / 2} ${w * 0.16} 0 0 0 ${x + w} ${y - 6 - i * 8}`} fill="none" stroke={LINE} strokeOpacity=".5" strokeWidth=".6" />)}
      </g>),
    /** A mast of crossed beams from half width a at the bottom to b at the top. */
    lattice: (x: number, a: number, b: number, h: number, color = STEEL, y = -2) => {
      const n = Math.max(2, Math.round(h / 8)), at = (i: number) => a + ((b - a) * i) / n, yy = (i: number) => y - (h * i) / n;
      return <g fill="none" strokeLinecap="round"><path d={upTo(n).map((i) => `M${x - at(i)} ${yy(i)}L${x + at(i + 1)} ${yy(i + 1)}M${x + at(i)} ${yy(i)}L${x - at(i + 1)} ${yy(i + 1)}M${x - at(i + 1)} ${yy(i + 1)}H${x + at(i + 1)}`).join("")} stroke={mix(color, LINE, 0.35)} strokeWidth=".8" /><path d={`M${x + a} ${y}L${x + b} ${y - h}`} stroke={mix(color, LINE, 0.3)} strokeWidth="1.7" /><path d={`M${x - a} ${y}L${x - b} ${y - h}`} stroke={mix(color, "#ffffff", 0.4)} strokeWidth="1.7" /></g>;
    },
    lamp: (x: number, y: number, color = "#ff8f7a", r = 1.3) => <g><circle cx={x} cy={y} r={r * 3} fill={color} opacity=".18" /><circle cx={x} cy={y} r={r} fill={color} className="twinkle" /></g>,
    pipe: (d: string, w = 1.8) => <g fill="none" strokeLinejoin="round"><path d={d} stroke={LINE} strokeWidth={w + 1.1} /><path d={d} stroke={STEEL} strokeWidth={w} /><path d={d} stroke="#c9d6ea" strokeWidth={w * 0.3} /></g>,
  };
}

/** A dish on a foot, looking up to the left. */
function Dish({ k, x, r, foot }: { k: ReturnType<typeof kit>; x: number; r: number; foot: number }) {
  const y = -2 - foot - r * 0.55;
  return (
    <g>
      <path d={`M${x - r * 0.42} -2L${x - r * 0.12} ${y}H${x + r * 0.2}L${x + r * 0.5} -2Z`} fill={k.url("beam")} {...k.edge} /><path d={`M${x - r * 0.3} ${-2 - foot * 0.35}H${x + r * 0.4}`} stroke={LINE} strokeWidth=".6" />
      <g transform={`translate(${x} ${y}) rotate(-38)`}>
        <path d={`M${-r} 0Q${-r * 0.6} ${r * 0.82} 0 ${r * 0.86}Q${r * 0.6} ${r * 0.82} ${r} 0Z`} fill={k.url("side")} {...k.edge} />
        <ellipse rx={r} ry={r * 0.36} fill={k.url("dish")} {...k.edge} /><ellipse rx={r * 0.66} ry={r * 0.23} cy={r * 0.04} fill="none" stroke="#3b4963" strokeWidth=".5" /><ellipse rx={r * 0.32} ry={r * 0.11} cy={r * 0.08} fill="#46546f" fillOpacity=".7" />
        <path d={`M${-r} 0L${r} 0M${-r * 0.5} ${-r * 0.3}L${r * 0.5} ${r * 0.3}M${r * 0.5} ${-r * 0.3}L${-r * 0.5} ${r * 0.3}`} stroke="#3b4963" strokeWidth=".4" />
        <path d={`M${-r * 0.7} ${r * 0.1}L0 ${-r * 0.95}L${r * 0.7} ${r * 0.1}M0 ${r * 0.3}V${-r * 0.95}`} fill="none" stroke="#c9d6ea" strokeWidth=".8" /><circle cy={-r * 0.98} r={Math.max(1.2, r * 0.12)} fill="#ffd98a" className="twinkle" />
      </g>
    </g>
  );
}

export function Building({ id, lvl, race }: { id: string; lvl: number; race: RaceId }) {
  const uid = `b${useId().replace(/[^a-zA-Z0-9]/g, "")}`, c = PEOPLE_COLOR[race], k = kit(uid, c), l = Math.min(10, lvl);
  const draw = (): ReactNode => {
    switch (id) {
      case "metal_extractor": {
        const rig = (x: number, h: number) => (
          <g key={x}>
            <path d={`M${x} ${-h}V-3`} stroke={LINE} strokeWidth="3" /><path d={`M${x} ${-h}V-3`} stroke="#c9d6ea" strokeWidth="1.5" strokeDasharray="2.4 1.2" />
            {k.lattice(x, 8, 2.6, h, RUST)}
            <path d={`M${x - 4.5} ${-h - 2}H${x + 4.5}V${-h - 5}H${x - 4.5}Z`} fill={k.url("trim")} {...k.edge} /><circle cx={x} cy={-h - 7} r="3.6" fill={k.url("side")} stroke="#e0b878" strokeWidth="1.3" /><path d={`M${x - 3} ${-h - 7}H${x + 3}M${x} ${-h - 10}V${-h - 4}`} stroke="#e0b878" strokeWidth=".6" />
            <path d={`M${x - 3.4} -2L${x - 2} -8H${x + 2}L${x + 3.4} -2Z`} fill={k.url("rust")} {...k.edge} />
          </g>);
        return <>{k.slab(31)}
          {l >= 7 && rig(17, 24 + l * 1.4)}{k.box(-1, 12 + (l > 3 ? 3 : 0), 9 + l * 0.5)}{k.windows(1.5, -8.6 - l * 0.4, 3, 1, 4)}{rig(-9, 24 + l * 2.4)}
          <path d="M-33 1Q-31 -9 -25.5 -10Q-20 -9 -16 1Z" fill="#6b4a2a" {...k.edge} /><path d="M-30 -2l3 -4 3 1M-24 -7l3 3M-27 0l4 -2" fill="none" stroke="#c08a4c" strokeWidth=".9" /><circle cx="-26" cy="-5" r=".9" fill="#ffd98a" />
          {l >= 3 && <><path d="M11 -15L28 -7" stroke={LINE} strokeWidth="3.6" /><path d="M11 -15L28 -7" stroke={RUST} strokeWidth="2.2" strokeDasharray="2 1" /><path d="M20 -10V-2M26 -7.5V-2" stroke={STEEL} strokeWidth="1.2" /></>}
          {k.lamp(-9, -36 - l * 2.4)}</>;
      }
      case "mineral_refinery": {
        const col = 26 + l * 2.6;
        return <>{k.slab(32)}
          {l >= 6 && k.drum(18, 8, 22 + l * 1.4)}
          {k.drum(-13, 9, col, "cylc")}{k.drum(-2, 11, 18 + l * 1.3)}{l >= 3 && k.drum(11, 9, 14 + l)}
          <path d="M-29 -2L-27 -8M-17 -2L-19 -8" stroke={STEEL} strokeWidth="1.6" /><circle cx="-23" cy="-12" r={6 + l * 0.18} fill={k.url("tank")} {...k.edge} /><path d="M-29.4 -12Q-23 -9.4 -16.6 -12" fill="none" stroke={LINE} strokeWidth=".6" />
          {k.pipe(`M-23 -18V-22H-13`)}{k.pipe(`M-4 ${-col * 0.62}H3.5V${-20 - l * 1.3}`)}{k.pipe("M-22 -5H24V-2", 1.4)}
          <path d={`M-14.4 ${-col * 0.45}H-2.6M-14.4 ${-col * 0.8}H-2.6`} stroke="#ffd98a" strokeWidth=".8" strokeDasharray="1.2 1.4" />
          <path d={`M-9.6 ${-col - 2}V${-col - 7}H-7.4V${-col - 2}`} fill={k.url("beam")} {...k.edge} /><path d={`M-10 ${-col - 7}Q-9.4 ${-col - 12} -7.6 ${-col - 14}Q-6.4 ${-col - 10} -7 ${-col - 7}Z`} fill="#ffb95e" className="twinkle" />
          <circle cx="4" cy={-22 - l * 1.3} r="4" fill="#9fb4cc" className="smoke" />{k.box(22, 6, 6, -2, 3)}{k.windows(23.4, -6.4, 2, 1, 2, 2.4)}</>;
      }
      case "solar_array": {
        // Panels behind each other; every other level puts up one more.
        const spots = [[-13, 0], [13, 0], [-20, -13], [2, -13], [22, -13]].slice(0, 1 + Math.ceil(l / 2)).reverse();
        return <>{k.slab(33)}
          {l >= 6 && <g>{k.lattice(0, 5, 2, 34 + l * 1.6)}<path d={`M-5 ${-38 - l * 1.6}H5L3.4 ${-46 - l * 1.6}H-3.4Z`} fill={k.url("tank")} {...k.edge} /><circle cy={-42 - l * 1.6} r="9" fill={k.url("warm")} /><circle cy={-42 - l * 1.6} r="2" fill="#fff6d8" className="twinkle" /></g>}
          {spots.map(([x, y]) => <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
            <path d="M0 -8V-1M-5 -1H5" stroke={LINE} strokeWidth="3" /><path d="M0 -8V-1M-5 -1H5" stroke={STEEL} strokeWidth="1.7" />
            <path d="M-12 -4L-6 -17H12L7 -4Z" transform="translate(.8 1.4)" fill={LINE} /><path d="M-12 -4L-6 -17H12L7 -4Z" fill={k.url("cell")} stroke="#c9d6ea" strokeWidth=".9" strokeLinejoin="round" />
            <path d="M-10 -8.4H8.6M-8 -12.7H10.4M-7.2 -4L-1.5 -17M-2.4 -4L3 -17M2.3 -4L7.5 -17" stroke="#a8d0ff" strokeOpacity=".65" strokeWidth=".5" /><path d="M-9.4 -6L-5 -16H-1.5L-6.4 -6Z" fill="#fff" fillOpacity=".22" />
          </g>)}
          {k.box(-3.5, 7, 5, 0, 3)}<path d="M.6 -4.6L-1 -2.2H1L-.4 -.2" fill="none" stroke="#ffd98a" strokeWidth=".8" /></>;
      }
      case "data_uplink": {
        const h = 32 + l * 2.4;
        return <>{k.slab(27)}
          {k.box(6, 14, 10 + l * 0.4)}{k.windows(8, -9.4, 4, 2, 9, 3, 3.4)}{l >= 4 && k.box(-24, 11, 8)}{l >= 4 && k.windows(-22, -8, 3, 1, 3)}
          {k.lattice(-2, 8, 2, h)}
          {upTo(1 + Math.floor(l / 2)).map((i) => { const y = -h * (0.42 + i * 0.105), s = i % 2 ? 1 : -1; return <g key={i} transform={`translate(${-2 + s * 5.4} ${y}) scale(${s} 1)`}><path d="M-3 0H1" stroke={STEEL} strokeWidth="1.2" /><ellipse cx="2.2" rx="1.7" ry="3.6" fill={k.url("dish")} {...k.edge} /></g>; })}
          <path d={`M-2 ${-h - 2}V${-h - 11}M-5 ${-h - 4.6}H1M-4 ${-h - 7.4}H0`} stroke="#c9d6ea" strokeWidth="1.1" />{k.lamp(-2, -h - 12, "#ffc76b", 1.6)}
          <path d={`M4 ${-h - 16}A7 7 0 0 1 4 ${-h - 6.6}M7.5 ${-h - 19}A12 12 0 0 1 7.5 ${-h - 4}M-8 ${-h - 16}A7 7 0 0 0 -8 ${-h - 6.6}M-11.5 ${-h - 19}A12 12 0 0 0 -11.5 ${-h - 4}`} fill="none" stroke={c} strokeWidth="1" strokeLinecap="round" className="twinkle" /></>;
      }
      case "storage_depot": {
        const tint = [mix(c, "#33415c", 0.25), "#a8683f", "#4c7f78", "#7a86a0", "#9a8a4a"], rows = [4, 3, 2];
        const crates = rows.flatMap((n, r) => upTo(n).map((i) => [i, r] as const)).slice(0, Math.min(9, 1 + l));
        return <>{k.slab(33)}
          <g><path d="M-31 -2V-15Q-20 -27 -9 -15V-2Z" fill={k.url("wall")} {...k.edge} /><path d="M-9 -2V-15Q-20 -27 -31 -15L-27 -17.4Q-16 -29 -4.6 -17V-4Z" fill={k.url("roof")} {...k.edge} /><path d="M-27 -2V-12H-13V-2Z" fill={LINE} /><path d="M-27 -10.4H-13M-27 -8.6H-13M-27 -6.8H-13" stroke={STEEL} strokeWidth=".8" /><path d="M-26 -2.6H-14" stroke={LAMP} strokeWidth="1.6" /><path d="M-23.4 -15.6H-16.6" stroke={c} strokeWidth="1.6" /></g>
          {crates.map(([i, r]) => { const x = -3 + r * 4 + i * 8.4, y = -2 - r * 7.6, t = tint[(i * 2 + r * 3) % 5]; return <g key={`${i}${r}`}>
            <path d={`M${x + 8} ${y}V${y - 7}L${x + 10} ${y - 8.4}V${y - 1.4}Z`} fill={mix(t, LINE, 0.6)} {...k.edge} /><path d={`M${x} ${y - 7}L${x + 2} ${y - 8.4}H${x + 10}L${x + 8} ${y - 7}Z`} fill={mix(t, "#ffffff", 0.4)} {...k.edge} /><rect x={x} y={y - 7} width="8" height="7" fill={t} {...k.edge} />
            <path d={`M${x + 1.8} ${y - 6}V${y - 1}M${x + 3.4} ${y - 6}V${y - 1}M${x + 5} ${y - 6}V${y - 1}`} stroke={LINE} strokeOpacity=".5" strokeWidth=".6" /><rect x={x + 5.9} y={y - 5.6} width="1.3" height="1.3" fill={LAMP} /></g>; })}
          {l >= 4 && <g><path d="M-3 -41H33" stroke={LINE} strokeWidth="3.6" /><path d="M-3 -41H33" stroke="#e0b04a" strokeWidth="2.2" />{k.lattice(31, 2, 1.6, 39, "#c79a3c")}<path d={`M10 -40V${l > 8 ? -32 : -30}`} stroke="#c9d6ea" strokeWidth=".7" /><rect x="7.5" y="-42.5" width="5" height="3.6" fill={k.url("trim")} {...k.edge} />{k.lamp(31, -44)}</g>}</>;
      }
      case "shipyard": {
        const w = 29, h = 32 + l * 1.7;
        return <>{k.slab(35)}
          <path d={`M${-w} -2V${-h}L0 ${-h - 9}L${w} ${-h}V-2Z`} fill="#0b1122" fillOpacity=".85" /><ellipse cx="0" cy={-h * 0.45} rx="26" ry={h * 0.42} fill={k.url("warm")} />
          <path d={upTo(5).map((i) => `M${-20 + i * 10} -2V${-h - 2}`).join("")} stroke="#26324b" strokeWidth="1.2" /><path d={`M${-w} ${-h * 0.66}H${w}`} stroke="#26324b" strokeWidth="1.4" />
          <path d="M-22 -2L-19 -7H19L22 -2Z" fill={k.url("beam")} {...k.edge} /><path d="M-14 -7V-10M14 -7V-10M0 -7V-9" stroke={STEEL} strokeWidth="1.6" />
          <g transform={`translate(1 ${-9 - h * 0.22}) scale(${(0.86 + l * 0.022).toFixed(2)})`}><ShipShape unit={l >= 3 ? "striker" : "escort"} people={race} /></g>
          <path d={`M10 ${-h + 1}V${-h * 0.62}`} stroke="#c9d6ea" strokeWidth=".9" /><path d={`M6 ${-h - 1.6}H14V${-h + 2}H6Z`} fill="#e0b04a" {...k.edge} /><circle cx="10" cy={-h * 0.6} r="1.5" fill="#fff" className="twinkle" /><circle cx="10" cy={-h * 0.6} r="5" fill={k.url("glow")} className="twinkle" />
          {[-1, 1].map((s) => <g key={s}><rect x={s * w - 3.4} y={-h - 1} width="6.8" height={h - 1} fill={k.url("cyl")} {...k.edge} /><path d={upTo(4).map((i) => `M${s * w - 3.4} ${-7 - (i * h) / 4.6}H${s * w + 3.4}`).join("")} stroke={LINE} strokeWidth=".6" /><path d={`M${s * w} -5V${-h + 3}`} stroke={LAMP} strokeWidth="1" strokeDasharray="1.4 3.4" /></g>)}
          <path d={`M${-w - 6} ${-h}L0 ${-h - 11}L${w + 6} ${-h}L${w + 6} ${-h - 3.6}L0 ${-h - 15.4}L${-w - 6} ${-h - 3.6}Z`} fill={k.url("roof")} {...k.edge} /><path d={`M${-w - 5} ${-h - 1.6}L0 ${-h - 13}L${w + 5} ${-h - 1.6}`} fill="none" stroke={c} strokeWidth="1.3" />
          {k.lamp(0, -h - 16.4, "#a8ffd2")}{l >= 6 && k.lamp(-w - 4, -h - 5)}{l >= 6 && k.lamp(w + 4, -h - 5)}</>;
      }
      case "research_lab": {
        const r = 17 + l * 1.1;
        return <>{k.slab(33)}
          {k.box(-31, 15, 9 + l * 0.7)}{k.windows(-29, -8.4 - l * 0.4, 4, 1 + Math.floor(l / 3), 6)}{k.box(17, 11, 7 + l * 0.7)}{k.windows(19, -7, 3, 1, 8)}
          <rect x={-r - 1} y="-8" width={2 * r + 2} height="6" rx="1" fill={k.url("cyl")} {...k.edge} /><path d={`M${-r + 1} -5H${r - 1}`} stroke={LAMP} strokeWidth="1.3" strokeDasharray="2.2 1.8" />
          <path d={`M${-r} -8A${r} ${r * 1.12} 0 0 1 ${r} -8Z`} fill={k.url("dome")} stroke="#cbb8ff" strokeWidth=".9" />
          <path d={`M0 -8V${-8 - r * 1.12}M${-r * 0.5} -8Q${-r * 0.46} ${-8 - r * 0.8} 0 ${-8 - r * 1.12}M${r * 0.5} -8Q${r * 0.46} ${-8 - r * 0.8} 0 ${-8 - r * 1.12}M${-r * 0.94} ${-8 - r * 0.38}H${r * 0.94}M${-r * 0.74} ${-8 - r * 0.75}H${r * 0.74}`} fill="none" stroke="#efe6ff" strokeOpacity=".5" strokeWidth=".6" />
          <circle cy={-8 - r * 0.42} r={r * 0.42} fill={k.url("glow")} /><path d={`M0 ${-8 - r * 0.62}L${r * 0.14} ${-8 - r * 0.42}L0 ${-8 - r * 0.22}L${-r * 0.14} ${-8 - r * 0.42}Z`} fill="#fff" className="twinkle" /><ellipse cy={-8 - r * 0.42} rx={r * 0.34} ry={r * 0.1} fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth=".7" />
          <path d={`M${-r * 0.78} ${-8 - r * 0.42}Q${-r * 0.6} ${-8 - r * 0.86} ${-r * 0.2} ${-8 - r * 1}`} fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="1.6" strokeLinecap="round" />
          <path d={`M-2.4 ${-7 - r * 1.12}L-1 ${-15 - r * 1.12}H1L2.4 ${-7 - r * 1.12}Z`} fill={k.url("beam")} {...k.edge} />{k.lamp(0, -16.5 - r * 1.12, "#e3d8ff", 1.5)}
          {l >= 3 && <Dish k={k} x={24} r={5} foot={11} />}</>;
      }
      case "scanner_array": return <>{k.slab(31)}
        {k.box(-9, 13, 7)}{k.windows(-7, -6.6, 3, 1, 5)}
        {l >= 3 && <Dish k={k} x={20} r={7 + l * 0.2} foot={8} />}{l >= 5 && <Dish k={k} x={-23} r={5.6} foot={6} />}
        <Dish k={k} x={-2} r={14 + l * 0.7} foot={13 + l * 0.6} />
        <path d="M-15 -2L-12 -6H-8L-5 -2Z" fill={k.url("trim")} {...k.edge} /></>;
      case "gun_platform": {
        const guns = Math.min(4, 1 + Math.floor(l / 3)), spots = [[0, -21], [-19, -8], [19, -8], [0, -39]].slice(0, guns);
        return <>{k.slab(34)}
          {guns > 3 && <path d="M-9 -20L-7 -31H7L9 -20Z" fill={k.url("cyl")} {...k.edge} />}
          <path d="M-20 -2L-14 -14H14L20 -2Z" fill={k.url("wall")} {...k.edge} /><path d="M-14 -14L-12 -16H12L14 -14Z" fill={k.url("roof")} {...k.edge} /><path d="M-9 -9.4H-3M3 -9.4H9" stroke={LINE} strokeWidth="2.6" /><path d="M-8.4 -9.2H-3.6M3.6 -9.2H8.4" stroke={LAMP} strokeWidth="1" /><path d="M-3 -2V-7H3V-2Z" fill={LINE} /><path d="M-16.6 -5.4H-5M5 -5.4H16.6" stroke={c} strokeWidth="1.2" />
          {spots.toReversed().map(([x, y]) => <g key={`${x}${y}`}>{y === -8 && <path d={`M${x - 11} -2L${x - 9} -6H${x + 9}L${x + 11} -2Z`} fill={k.url("cyl")} {...k.edge} />}<g transform={`translate(${x} ${y - (y === -8 ? 4 : 5)}) scale(${y === -8 ? 0.62 : 0.8})`}><ShipShape unit="turret" people={race} /></g></g>)}
          {upTo(7).map((i) => <path key={i} d={`M${-34 + i * 10} 1L${-32.4 + i * 10} -3H${-28 + i * 10}L${-26.4 + i * 10} 1Z`} fill={i % 2 ? "#4a566f" : "#5d6a86"} {...k.edge} />)}
        </>;
      }
      default: {
        const h = 22 + l * 2, y = -h - 10;
        return <>{k.slab(31)}
          <circle cy={y} r={17 + l} fill={k.url("glow")} opacity=".75" />
          {k.drum(-10, 20, 9, "cylc")}{k.drum(-6, 12, h - 4)}<path d={`M-6 ${-h * 0.45}H6M-6 ${-h * 0.65}H6`} stroke="#7fe0ff" strokeWidth="1.2" />
          {[-1, 1].map((s) => <g key={s}><path d={`M${s * 25} -2Q${s * 28} ${-h * 0.9} ${s * 11} ${y - 1}Q${s * 20} ${-h * 0.8} ${s * 17} -2Z`} fill={k.url("beam")} {...k.edge} /><path d={`M${s * 22} -4Q${s * 24} ${-h * 0.8} ${s * 13} ${y + 1}`} fill="none" stroke={c} strokeWidth="1" /><path d={`M${s * 10.6} ${y - 1}Q${s * 8} ${y - 4} ${s * 6} ${y + 1}T${s * 2} ${y}`} fill="none" stroke="#dff8ff" strokeWidth=".8" className="twinkle" /></g>)}
          <circle cy={y} r={5 + l * 0.6} fill={k.url("orb")} /><ellipse cy={y} rx={9 + l * 0.7} ry="2.6" fill="none" stroke="#bff0ff" strokeWidth=".9" transform={`rotate(-14 0 ${y})`} /></>;
      }
    }
  };
  return <g>{k.defs}{draw()}</g>;
}

/** One building as a picture of its own; faint when you have yet to build it. */
export function BuildingArt({ id, lvl, race, size = 64 }: { id: string; lvl: number; race: RaceId; size?: number }) {
  return <svg className="building-art" width={size} height={size} viewBox="-38 -68 76 76" aria-hidden><g opacity={lvl ? 1 : 0.35}><Building id={id} lvl={lvl || 1} race={race} /></g></svg>;
}

/** Your town: more and higher towers as the base grows, in the building style of your people. */
export function Town({ race, all }: { race: RaceId; all: number }) {
  const uid = `t${useId().replace(/[^a-zA-Z0-9]/g, "")}`, c = PEOPLE_COLOR[race], k = kit(uid, c), n = Math.min(9, 3 + Math.floor(all / 9));
  const tower = (i: number) => {
    const w = 13 - Math.min(4, i * 0.5), h = Math.max(18, Math.min(66, 34 + all * 0.6) - i * 6 - (i % 2) * 5), x = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 8.4, a = x - w / 2, b = x + w / 2, y = -2, mat = i % 3 === 1 ? "cylc" : "cyl";
    const d = race === "hearthborn" ? `M${a} ${y}V${-h * 0.55}H${a + 1.4}V${-h * 0.86}L${x - 2} ${-h}H${x + 2}L${b - 1.4} ${-h * 0.86}V${-h * 0.55}H${b}V${y}Z`
      : race === "vael" ? `M${a} ${y}Q${a + 1} ${-h * 0.5} ${x} ${-h * 1.08}Q${b - 1} ${-h * 0.5} ${b} ${y}Z`
      : `M${a + 1.6} ${y}L${a} ${-h * 0.55}L${x - 1.4} ${-h}L${b} ${-h * 0.7}L${b - 1.6} ${y}Z`;
    const lit = (q: number) => (race === "vael" ? w * 0.34 * (1 - q) + 0.6 : w * 0.3);
    return (
      <g key={i}>
        <path d={d} fill={k.url(mat)} {...k.edge} />
        {race === "ixen" && <path d={`M${x - 1.4} ${-h}L${x + 1} ${y}L${b - 1.6} ${y}L${b} ${-h * 0.7}Z`} fill={LINE} fillOpacity=".35" />}
        {upTo(Math.floor((h * 0.78) / 3.4)).map((j) => { const q = (j * 3.4) / h, r = lit(q); return <path key={j} d={`M${(x - r).toFixed(1)} ${(-6 - j * 3.4).toFixed(1)}H${(x + r).toFixed(1)}`} stroke={rand(i * 41 + j) > 0.25 ? LAMP : "#1b2740"} strokeWidth="1.2" strokeDasharray={`${(1 + rand(i + j * 7) * 1.4).toFixed(1)} .9`} />; })}
        {race === "hearthborn" && <path d={`M${a} ${-h * 0.55}H${b}`} stroke={c} strokeWidth="1.2" />}{race === "vael" && <path d={`M${a + 1.6} ${-h * 0.3}Q${x} ${-h * 0.24} ${b - 1.6} ${-h * 0.3}`} fill="none" stroke={c} strokeWidth="1.2" />}{race === "ixen" && <path d={`M${a + 0.4} ${-h * 0.5}L${b - 0.4} ${-h * 0.6}`} stroke={c} strokeWidth="1.1" />}
        {i < 3 && <><path d={`M${x} ${-h * (race === "vael" ? 1.05 : 1)}v-7`} stroke="#c9d6ea" strokeWidth=".8" />{k.lamp(x, -h * (race === "vael" ? 1.05 : 1) - 7.6, i ? "#ff8f7a" : c, 1)}</>}
      </g>
    );
  };
  return (
    <g>{k.defs}{k.slab(36, false)}
      <ellipse cy="-16" rx="42" ry="26" fill={k.url("warm")} opacity=".6" />
      {upTo(n).reverse().map(tower)}
      {n > 4 && <path d="M-17 -17H17" stroke={LINE} strokeWidth="2.6" />}{n > 4 && <path d="M-17 -17H17" stroke="#c9d6ea" strokeWidth="1.3" strokeDasharray="3 .8" />}
      {[-28, -16, 9, 21].map((x, i) => <g key={x}>{k.box(x, 8, 5 + (i % 2) * 2.4, -1, 3)}{k.windows(x + 1.4, -4.4 - (i % 2) * 2, 2, 1, i + 12, 3)}</g>)}
    </g>
  );
}
