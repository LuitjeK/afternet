import { LANES } from "./mock";

/** Shortest path through the jump-lane graph (BFS). Returns system ids including both ends. */
export function route(from: string, to: string): string[] {
  const adj = new Map<string, string[]>();
  for (const [a, b] of LANES) {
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

export const jumps = (from: string, to: string) => Math.max(0, route(from, to).length - 1);

/** Base mission minutes from GAME_DESIGN §6, with Survey Optics applied. */
export function missionMinutes(kind: "Scan" | "Survey" | "Investigate", j: number, optics = 0, strength = 1) {
  const base = kind === "Scan" ? 10 + 15 * j : kind === "Survey" ? 20 + 20 * j : (30 + 30 * j) * strength;
  return Math.round(base * (1 - 0.1 * optics));
}
