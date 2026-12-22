// Specialisation (Plan 5, 5.3): at level 5 an important building becomes one of two things, for the whole season.
// The effects apply where they matter in engine.ts, colonies.ts and breakthroughs.ts, through `spec`.

import type { FSave } from "./engine";

export const SPEC_AT = 5;
export interface SpecDef { id: SpecId; name: string; good: string; price: string }
export type SpecBuilding = "shipyard" | "research_lab" | "scanner_array" | "gun_platform" | "metal_extractor";
export type SpecId = "mass_yard" | "elite_yard" | "open_institute" | "black_lab" | "wide_net" | "deep_ear" | "flak_ring" | "planet_net" | "deep_core" | "foundry";

export const SPECS: Record<SpecBuilding, [SpecDef, SpecDef]> = {
  shipyard: [
    { id: "mass_yard", name: "Mass Yard", good: "Ships cost 25% less and build 40% faster.", price: "They hit and hold 10% less." },
    { id: "elite_yard", name: "Elite Yard", good: "Ships hit and hold 25% more.", price: "They cost 20% more and build 30% slower." },
  ],
  research_lab: [
    { id: "open_institute", name: "Open Institute", good: "Studies take 40% less time.", price: "Raids are on you 2 h sooner: the Remnant reads along." },
    { id: "black_lab", name: "Black Lab", good: "The Remnant only gets a breakthrough every second time you choose.", price: "Studies cost 50% more." },
  ],
  scanner_array: [
    { id: "wide_net", name: "Wide Net", good: "A surface scan covers every planet in the system.", price: "It costs twice as much Data." },
    { id: "deep_ear", name: "Deep Ear", good: "Raids are seen 3 h earlier and half as many scans are noticed.", price: "Your own scans take 50% longer." },
  ],
  gun_platform: [
    { id: "flak_ring", name: "Flak Ring", good: "3 home turrets per level instead of 2.", price: "Colonies have 1 turret less." },
    { id: "planet_net", name: "Planet Net", good: "Every colony gets 3 extra turrets.", price: "1 home turret per level instead of 2." },
  ],
  metal_extractor: [
    { id: "deep_core", name: "Deep Core", good: "Your base makes 35% more Metals.", price: "And 15% fewer Minerals." },
    { id: "foundry", name: "Foundry", good: "Building at your base costs 20% fewer Metals.", price: "Your base makes 10% fewer Metals." },
  ],
};
export const SPEC_BUILDINGS = Object.keys(SPECS) as SpecBuilding[];
export const isSpecBuilding = (id: string): id is SpecBuilding => id in SPECS;
export const specOf = (s: Pick<FSave, "specs">, b: string) => (isSpecBuilding(b) ? SPECS[b].find((d) => d.id === s.specs[b]) : undefined);
export const spec = (s: Pick<FSave, "specs">, id: SpecId) => Object.values(s.specs).includes(id);
/** Buildings that are ready for the choice and don't have it yet. */
export const specsOpen = (s: Pick<FSave, "specs" | "levels">) => SPEC_BUILDINGS.filter((b) => !s.specs[b] && (s.levels[b] ?? 0) >= SPEC_AT);
