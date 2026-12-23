// How ships are built, seen from above with the nose to the right. A ship is put together from parts (hull, wings,
// engines, guns); its people decide the shape of those parts, its type which parts it has. Drawn in code, no image files.

import { useId, type ReactNode } from "react";
import type { UnitId } from "@/game/frontier/config";

export type Style = "block" | "wing" | "shard" | "claw";

/** Two hex colours mixed; t = 0 is the first. */
export function mix(a: string, b: string, t: number) {
  const at = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) * (1 - t) + at(b, i) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** The hull itself: tail at x0, nose at x1, w to either side. */
function body(style: Style, x0: number, x1: number, w: number) {
  const m = x0 + (x1 - x0) * 0.5;
  if (style === "block") return `M${x1} ${-w * 0.32}V${w * 0.32}L${x1 - 2.5} ${w * 0.6}H${m + 2}L${m} ${w}H${x0 + 1.5}L${x0} ${w * 0.7}V${-w * 0.7}L${x0 + 1.5} ${-w}H${m}L${m + 2} ${-w * 0.6}H${x1 - 2.5}Z`;
  if (style === "wing") return `M${x1} 0C${x1 - 5} ${w * 0.75} ${m} ${w * 1.15} ${x0} ${w * 0.55}L${x0 + 1.5} 0L${x0} ${-w * 0.55}C${m} ${-w * 1.15} ${x1 - 5} ${-w * 0.75} ${x1} 0Z`;
  if (style === "shard") return `M${x1} 0L${m + 3} ${w * 0.8}L${m - 2} ${w}L${x0} ${w * 0.45}L${x0 + 2} 0L${x0} ${-w * 0.45}L${m - 2} ${-w}L${m + 3} ${-w * 0.8}Z`;
  return `M${x1} ${w * 0.4}L${x1 - 4} 0L${x1} ${-w * 0.4}L${x1 - 5} ${-w * 0.72}L${m} ${-w}L${x0 + 2} ${-w * 0.8}L${x0} ${-w * 0.35}L${x0 + 2} 0L${x0} ${w * 0.35}L${x0 + 2} ${w * 0.8}L${m} ${w}L${x1 - 5} ${w * 0.72}Z`;
}
/** The upper wing: root from r0 (front) to r1 (back) at y, tip at s from tf to tb. */
function wing(style: Style, r0: number, r1: number, y: number, s: number, tf: number, tb: number) {
  if (style === "block") return `M${r0} ${-y}L${tf + 1} ${-s + 1.5}L${tf} ${-s}H${tb}V${-s + 2}L${r1} ${-y}Z`;
  if (style === "wing") return `M${r0} ${-y}C${r0 - 2} ${-s * 0.72} ${tb + 5} ${-s} ${tb - 3} ${-s}Q${(r1 + tb) / 2 + 4} ${-(y + s) / 2} ${r1} ${-y}Z`;
  if (style === "shard") return `M${r0} ${-y}L${tf + 1} ${-s}L${tb - 2} ${-s * 0.7}L${(r1 + tb) / 2 + 2} ${-(y + s * 0.7) / 2}L${r1} ${-y}Z`;
  return `M${r0} ${-y}L${tf} ${-s * 0.76}L${r0 + 4} ${-s * 0.8}L${tf + 1} ${-s}L${tb} ${-s * 0.74}L${tb + 2} ${-s * 0.5}L${r1} ${-y}Z`;
}
const lerp = (a: number, b: number, t: number) => +(a + (b - a) * t).toFixed(2);

/** Both sides of the ship: the far side lies in the shade. */
const Both = ({ children }: { children: (side: "l" | "d") => ReactNode }) => <>{children("l")}<g transform="scale(1 -1)">{children("d")}</g></>;

export function HullArt({ unit, style, color: c, dark }: { unit: UnitId; style: Style; color: string; /** the Remnant: scorched hulls, hot engines */ dark?: boolean }) {
  const id = `h${useId().replace(/[^a-zA-Z0-9]/g, "")}`, url = (k: string) => `url(#${id}${k})`;
  const metal = dark ? "#5b4a50" : "#8fa0ba", bright = mix(c, dark ? "#d9b3a6" : "#ffffff", dark ? 0.62 : 0.8), mid = mix(c, metal, dark ? 0.6 : 0.74), shade = mix(c, "#141b2c", 0.78), seam = mix(c, "#070b16", 0.82);
  const hot = dark ? "#ffb066" : mix(c, "#c8f4ff", 0.65);
  const plate = { stroke: seam, strokeWidth: 0.45, strokeLinejoin: "round" as const };

  const defs = (
    <defs>
      <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={mid} /><stop offset=".32" stopColor={bright} /><stop offset=".55" stopColor={mid} /><stop offset="1" stopColor={shade} /></linearGradient>
      <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={mix(mid, bright, 0.35)} /><stop offset="1" stopColor={mix(mid, shade, 0.45)} /></linearGradient>
      <linearGradient id={`${id}d`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={mix(mid, shade, 0.4)} /><stop offset="1" stopColor={shade} /></linearGradient>
      <linearGradient id={`${id}f`} x1="1" y1="0" x2="0" y2="0"><stop offset="0" stopColor="#fff" /><stop offset=".22" stopColor={hot} /><stop offset="1" stopColor={hot} stopOpacity="0" /></linearGradient>
      <linearGradient id={`${id}g`} x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stopColor={dark ? "#ffe9b8" : "#e8fbff"} /><stop offset=".45" stopColor={dark ? "#ff9a4d" : "#4fb4dc"} /><stop offset="1" stopColor={dark ? "#5a1408" : "#0d2b47"} /></linearGradient>
    </defs>
  );
  const jet = (x: number, y: number, r: number, len = r * 4.4) => (
    <g key={`j${x}${y}`}>
      <path className="plume" d={`M${x - 1} ${y - r * 0.8}Q${x - len * 0.5} ${y - r * 0.55} ${x - len} ${y}Q${x - len * 0.5} ${y + r * 0.55} ${x - 1} ${y + r * 0.8}Z`} fill={url("f")} />
      <path d={`M${x + 2.4} ${y - r * 0.75}L${x - 1} ${y - r}V${y + r}L${x + 2.4} ${y + r * 0.75}Z`} fill={shade} {...plate} />
      <path d={`M${x - 0.7} ${y - r * 0.72}V${y + r * 0.72}`} stroke={hot} strokeWidth=".8" />
    </g>
  );
  const gun = (x0: number, x1: number, y: number, t: number) => (
    <g key={`g${x0}${y}`}>
      <path d={`M${x0} ${y}H${x1}`} stroke={seam} strokeWidth={t + 0.7} />
      <path d={`M${x0} ${y}H${x1}`} stroke={mid} strokeWidth={t} />
      <path d={`M${x0} ${y - t * 0.22}H${x1}`} stroke={bright} strokeWidth={t * 0.3} />
      <path d={`M${x1 - 1.4} ${y}H${x1 + 0.3}`} stroke={seam} strokeWidth={t + 0.8} />
    </g>
  );
  const hull = (x0: number, x1: number, w: number, seams: number[] = []) => (
    <g>
      <path d={body(style, x0, x1, w)} fill={url("b")} stroke={mix(c, seam, 0.35)} strokeWidth=".6" strokeLinejoin="round" />
      <path d={seams.map((x) => `M${x} ${-w * 0.56}V${w * 0.56}`).join("")} stroke={seam} strokeWidth=".4" strokeOpacity=".7" />
      <path d={`M${x0 + 2.5} ${-w * 0.3}H${lerp(x0, x1, 0.62)}M${x0 + 2.5} ${w * 0.3}H${lerp(x0, x1, 0.62)}`} stroke={seam} strokeWidth=".35" strokeOpacity=".6" />
    </g>
  );
  const glass = (x: number, l: number, w: number) => (
    <g><path d={style === "wing" || style === "shard" ? `M${x + l} 0Q${x + l * 0.5} ${-w} ${x} 0Q${x + l * 0.5} ${w} ${x + l} 0Z` : `M${x + l} ${-w * 0.35}V${w * 0.35}L${x + l * 0.6} ${w}H${x}V${-w}H${x + l * 0.6}Z`} fill={url("g")} stroke={seam} strokeWidth=".5" /><path d={`M${x + l * 0.3} ${-w * 0.4}H${x + l * 0.65}`} stroke="#fff" strokeWidth=".35" strokeOpacity=".9" /></g>
  );
  /** Wings with a painted band in the colour of the owner, a flap line and a light on the tip. */
  const wings = (r0: number, r1: number, y: number, s: number, tf: number, tb: number) => (
    <Both>{(side) => <g>
      <path d={wing(style, r0, r1, y, s, tf, tb)} fill={url(side)} stroke={mix(c, seam, 0.35)} strokeWidth=".55" strokeLinejoin="round" />
      <path d={`M${lerp(r0, tf, 0.42) - 1} ${lerp(-y, -s, 0.4)}L${lerp(r1, tb, 0.42) + 1.6} ${lerp(-y, -s, 0.4)}`} stroke={side === "l" ? c : mix(c, shade, 0.3)} strokeWidth="1.3" />
      <path d={`M${lerp(r0, tf, 0.2) - 1} ${lerp(-y, -s, 0.2)}L${lerp(r1, tb, 0.2) + 1.4} ${lerp(-y, -s, 0.2)}M${lerp(r1, tb, 0.15) + 2.4} ${lerp(-y, -s, 0.12)}L${lerp(r1, tb, 0.75) + 2.2} ${lerp(-y, -s, 0.68)}`} stroke={seam} strokeWidth=".35" strokeOpacity=".75" />
      {style === "block" && <rect x={tb - 0.8} y={-s - 0.9} width={tf - tb + 2.6} height="1.9" rx=".7" fill={mid} {...plate} />}
      {style === "shard" && <path d={`M${r0} ${-y}L${tf + 1} ${-s}L${lerp(tf, tb, 0.45)} ${-s * 0.6}Z`} fill={side === "l" ? "#fff" : c} fillOpacity=".28" />}
      <circle cx={style === "wing" ? tb - 2.4 : tb} cy={style === "claw" || style === "shard" ? -s * 0.74 : -s + 0.1} r=".6" fill={dark ? "#ffcf7a" : side === "l" ? "#a8ffd2" : "#ff9d9d"} />
    </g>}</Both>
  );
  const crate = (x: number, y: number, w: number, h: number, tint = mid) => (
    <g key={`c${x}${y}`}><rect x={x} y={y} width={w} height={h} rx=".5" fill={tint} {...plate} /><path d={`M${x + 0.6} ${y + 0.7}H${x + w - 0.6}`} stroke={bright} strokeWidth=".45" strokeOpacity=".8" /><path d={`M${x + w / 3} ${y + 0.8}V${y + h - 0.4}M${x + (w * 2) / 3} ${y + 0.8}V${y + h - 0.4}`} stroke={seam} strokeWidth=".35" /></g>
  );
  /** A gun turret on the hull, seen from above. */
  const mount = (x: number, y: number, r: number) => <g key={`m${x}${y}`}>{gun(x, x + r * 2.6, y - r * 0.38, r * 0.4)}{gun(x, x + r * 2.6, y + r * 0.38, r * 0.4)}<circle cx={x} cy={y} r={r} fill={mid} {...plate} /><circle cx={x - r * 0.15} cy={y - r * 0.2} r={r * 0.5} fill={bright} /></g>;

  switch (unit) {
    case "escort": return (
      <g>{defs}
        {jet(-9, -1.9, 1.5)}{jet(-9, 1.9, 1.5)}
        {wings(4, -8, 2.4, 11, -4, -10)}
        {gun(-3, 6.5, -6.6, 0.9)}{gun(-3, 6.5, 6.6, 0.9)}
        {hull(-10, 14, 3.4, [-5, 1])}
        <path d="M-9.5 0H-3.5" stroke={c} strokeWidth="1.3" />
        {glass(3, 6, 1.5)}
      </g>);
    case "striker": return (
      <g>{defs}
        {jet(-15, -3, 1.7)}{jet(-15, 3, 1.7)}{jet(-15.5, 0, 1.2, 8)}
        {wings(1, -14, 3, 11, -7, -14)}
        {gun(-9, 20, -6.4, 1.9)}{gun(-9, 20, 6.4, 1.9)}
        <Both>{(side) => <g><rect x="-10" y="-8.2" width="11" height="3.6" rx="1.1" fill={url(side)} {...plate} /><path d="M-7.5 -8V-4.8M-4.8 -8V-4.8M-2 -8V-4.8" stroke={seam} strokeWidth=".4" /><path d="M10 -7.6V-5.2M13 -7.6V-5.2" stroke={c} strokeWidth=".9" /></g>}</Both>
        {hull(-15.5, 14, 3.9, [-10, -4, 2])}
        <path d="M-14 0H-7" stroke={c} strokeWidth="1.6" />
        {mount(-4, 0, 1.7)}
        {glass(5, 5, 1.4)}
      </g>);
    case "lander": return (
      <g>{defs}
        {jet(-14.5, -4.2, 2.2)}{jet(-14.5, 4.2, 2.2)}
        <Both>{(side) => <g>
          <path d="M-9 -6L-10 -11M8 -6L9 -11" stroke={seam} strokeWidth="2.4" /><path d="M-9 -6L-10 -11M8 -6L9 -11" stroke={mid} strokeWidth="1.4" />
          {[-10, 9].map((x) => <g key={x}><ellipse cx={x} cy="-11" rx="3.6" ry="2.2" fill={url(side)} {...plate} /><circle cx={x} cy="-11" r="1.2" fill={seam} /><circle cx={x} cy="-11" r=".7" fill={hot} /></g>)}
        </g>}</Both>
        {hull(-15, 15, 8.4)}
        {[-11.5, -5.6, 0.3].flatMap((x) => [crate(x, -5, 5, 4.4, mix(c, metal, 0.35)), crate(x, 0.6, 5, 4.4, mix(shade, mid, 0.5))])}
        <path d="M6.8 -3.6L10.6 -2.4V2.4L6.8 3.6Z" fill={seam} /><path d="M7.4 -1.8H10M7.4 0H10M7.4 1.8H10" stroke="#ffd98a" strokeWidth=".6" />
        {glass(11, 2.6, 1.7)}
      </g>);
    case "corsair": return (
      <g>{defs}
        {jet(-12, -3, 1.3, 7)}{jet(-12, 3, 1.3, 7)}{jet(-13, 0, 1.7, 8)}
        {wings(-1, -12, 2.2, 12.2, -11, -15)}
        <Both>{(side) => <g>
          <path d="M9 -1.6L13 -5L18.5 -4.4M13 -5L17.5 -6.8" fill="none" stroke={side === "l" ? bright : mid} strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round" />
          <g transform="translate(-6.5 -5.6)">{crate(0, 0, 5.4, 2.8, side === "l" ? "#c49a5a" : "#7d5f35")}</g>
        </g>}</Both>
        {hull(-14, 16, 3, [-8, 0])}
        <path d="M-12.5 0H-2" stroke={c} strokeWidth="1.2" strokeDasharray="2.4 1" />
        {glass(4, 7, 1.3)}
      </g>);
    case "sentinel": return (
      <g>{defs}
        {jet(-14, -4.4, 1.9, 6.5)}{jet(-14, 0, 1.9, 6.5)}{jet(-14, 4.4, 1.9, 6.5)}
        <Both>{(side) => <g>
          <path d="M8 -5L10 -11.6H-6L-13 -9.4L-12 -5Z" fill={url(side)} {...plate} />
          <path d="M9.4 -9.8H-5.6L-12.4 -7.8M4 -11.5V-6M-2 -11.5V-6M-7.5 -11V-6" fill="none" stroke={seam} strokeWidth=".45" /><path d="M8.8 -8.2H4.8M2.8 -8.2H-1M-3 -8.2H-6.6" stroke={side === "l" ? c : mix(c, shade, 0.3)} strokeWidth="1.3" />
        </g>}</Both>
        {hull(-14.5, 11, 6.2, [-10, -4])}
        <path d="M10.5 -11.2Q17.5 0 10.5 11.2L13.8 11.6Q21 0 13.8 -11.6Z" fill={url("b")} {...plate} /><path d="M12.8 -8.2L16 -9M14.7 -3.4L18 -3.8M14.7 3.4L18 3.8M12.8 8.2L16 9" stroke={seam} strokeWidth=".5" />
        <path d="M17.2 -10.8Q23.2 0 17.2 10.8" fill="none" stroke={hot} strokeWidth="2.6" strokeOpacity=".25" /><path d="M17.2 -10.8Q23.2 0 17.2 10.8" fill="none" stroke={hot} strokeWidth=".8" />
        {mount(-6.5, 0, 2.3)}{mount(2.6, 0, 1.7)}
      </g>);
    case "phantom": {
      const cloak = mix(c, "#060a18", 0.8);
      return (
        <g>{defs}
          <g opacity=".55">{jet(-8, -2.4, 0.9, 6)}{jet(-8, 2.4, 0.9, 6)}</g>
          <path d={`${wing(style, 10, -8, 0, 12, -8, -13)}`} fill={cloak} fillOpacity=".9" stroke={hot} strokeWidth=".6" strokeLinejoin="round" /><path transform="scale(1 -1)" d={wing(style, 10, -8, 0, 12, -8, -13)} fill={mix(cloak, "#000000", 0.35)} fillOpacity=".9" stroke={c} strokeWidth=".5" strokeLinejoin="round" />
          <Both>{(side) => <path d="M6 -2.2L-6 -7.4M2 -1.8L-8 -4.8" stroke={side === "l" ? c : mix(c, shade, 0.4)} strokeWidth=".5" strokeOpacity=".8" />}</Both>
          <path d={body(style, -9, 16, 2.6)} fill={mix(cloak, c, 0.22)} stroke={hot} strokeWidth=".5" strokeLinejoin="round" />
          <path d="M-6 0H4" stroke={hot} strokeWidth=".7" strokeDasharray="1.6 1.2" />{glass(6, 5, 1)}
        </g>);
    }
    case "drone": return (
      <g>{defs}
        {jet(-7, -2.6, 1.2, 5.5)}{jet(-7, 2.6, 1.2, 5.5)}
        <Both>{(side) => <g>
          <path d="M-5 -3L-8.5 -9.5L-3 -8.2L5 -10L11.5 -6.2L4.5 -7L1 -4Z" fill={url(side)} stroke={mix(c, seam, 0.3)} strokeWidth=".55" strokeLinejoin="round" />
          <path d="M-6.4 -7.6L3.6 -8.4" stroke={side === "l" ? c : mix(c, shade, 0.3)} strokeWidth="1.1" /><path d="M-2 -8L-1.4 -4" stroke={seam} strokeWidth=".4" />
        </g>}</Both>
        <path d="M9 -1.6L5 -4.6H-3L-8 -2.6V2.6L-3 4.6H5L9 1.6Z" fill={url("b")} {...plate} />
        <path d="M-6.6 -1.4H-2M-6.6 1.4H-2M-3 -4.4V4.4" stroke={seam} strokeWidth=".45" />
        <circle cx="3" cy="0" r="3.1" fill={seam} /><circle cx="3" cy="0" r="2.3" fill={url("g")} /><circle cx="2.4" cy="-.7" r=".7" fill="#fff" />
        {gun(8, 13, 0, 1)}
      </g>);
    case "raider": return (
      <g>{defs}
        {jet(-14, -4.4, 2)}{jet(-14, 4.4, 2)}{jet(-15, 0, 1.4, 7)}
        {wings(5, -13, 4.6, 12.6, 1, -11)}
        {hull(-15.5, 16, 6.2)}
        {[-11.4, -5.8].flatMap((x) => [crate(x, -4.2, 4.8, 3.8, "#9a6a3c"), crate(x, 0.5, 4.8, 3.8, "#5f4a48")])}
        <path d="M.4 -4.8V4.8M2 -4.8V4.8" stroke={seam} strokeWidth=".5" />
        <path d="M3.4 -2.6L8 -1.7V1.7L3.4 2.6Z" fill={url("g")} stroke={seam} strokeWidth=".5" /><path d="M5 -2.2V2.2M6.5 -1.9V1.9" stroke={seam} strokeWidth=".4" />
        {gun(9, 17.5, -4.2, 1)}{gun(9, 17.5, 4.2, 1)}
      </g>);
    // Seen from the side: it stands on the ground.
    default: return (
      <g>{defs}
        <path d="M-15 11.5L-12 7H12L15 11.5Z" fill={url("b")} {...plate} /><path d="M-10 9.2H-6M-4 9.2H0M2 9.2H6M8 9.2H11" stroke={dark ? "#ffb066" : "#ffd98a"} strokeWidth=".9" />
        <path d="M-6 7L-5 3.4H5L6 7Z" fill={shade} {...plate} />
        <g transform="rotate(-24 0 0)">
          {gun(4, 19, -2.6, 1.7)}{gun(4, 19, 0.9, 1.7)}<path d="M9.5 -4V2.3M12.6 -4V2.3" stroke={c} strokeWidth="1" />
          <path d="M-9 -3L-6 -6.4H3L8 -4.2V2.4L4 4.6H-6L-9 2Z" fill={url("b")} stroke={mix(c, seam, 0.35)} strokeWidth=".6" strokeLinejoin="round" />
          <path d="M-6.6 -4.6H3.4" stroke={c} strokeWidth="1.3" /><path d="M-3 -6.2V4.4M3.6 -6V4.4M-8.6 -.6H-3" stroke={seam} strokeWidth=".4" /><circle cx=".3" cy="-.6" r="1.6" fill={url("g")} stroke={seam} strokeWidth=".5" />
        </g>
      </g>);
  }
}
