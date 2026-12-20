// Client-safe map helpers (no universe content imported here, so nothing leaks into the browser bundle).

export function routeOn(lanes: [string, string][], from: string, to: string): string[] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of lanes) {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const prev = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const n of adj.get(cur) ?? []) if (!prev.has(n)) { prev.set(n, cur); queue.push(n); }
  }
  if (!prev.has(to)) return [];
  const path: string[] = [];
  for (let c: string | null = to; c; c = prev.get(c) ?? null) path.unshift(c);
  return path;
}

export const jumpsOn = (lanes: [string, string][], from: string, to: string) => Math.max(0, routeOn(lanes, from, to).length - 1);

/** "listen" is the three-probe mission to Null Meridian (D2). */
export type MissionKind = "scan" | "survey" | "investigate" | "listen";

/** Mission duration in minutes (GAME_DESIGN §6). */
export function missionMinutes(kind: MissionKind, j: number, opts: { optics?: number; strength?: number; storm?: boolean; charted?: boolean; factor?: number } = {}) {
  const base = kind === "scan" ? 10 + 15 * j : kind === "survey" ? 20 + 20 * j : kind === "listen" ? 40 + 25 * j : (30 + 30 * j) * (opts.strength ?? 1);
  let m = base * (1 - 0.1 * (opts.optics ?? 0)) * (opts.factor ?? 1);
  if (opts.charted) m *= 0.75;
  if (opts.storm) m *= 1.5;
  return Math.max(1, Math.round(m));
}
