"use client";

import type { Force } from "@/game/frontier/combat";
import { UNITS, type UnitId } from "@/game/frontier/config";

export function ForceLine({ force, empty = "none" }: { force: Force; empty?: string }) {
  const parts = (Object.keys(force) as UnitId[]).filter((k) => (force[k] ?? 0) > 0).map((k) => `${force[k]} ${UNITS[k].name}${force[k] === 1 ? "" : "s"}`);
  return <span className="mono" style={{ fontSize: 12 }}>{parts.join(" · ") || empty}</span>;
}
