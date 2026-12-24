"use client";

// What something still needs, always shown next to it (Plan 5, 5.1), and the choice at level 5 (5.3).

import { useState } from "react";
import * as F from "@/game/frontier/engine";
import { ALL_FBUILDINGS } from "@/game/frontier/config";
import { met, needText, type Need } from "@/game/frontier/needs";
import { SPECS, specsOpen, type SpecBuilding, type SpecId } from "@/game/frontier/specs";
import { Panel } from "../ui";
import { useFrontier } from "./state";

/** The save with levels as they are this second, for checks on screen. */
export function useLive(): F.FSave {
  const g = useFrontier();
  return { ...g.save, stock: g.stock, levels: g.levels };
}

/** Everything it needs, with what you already have ticked off. Nothing at all once it is all there.
 *  What is missing is a button to the place where you get it, so never put this inside another button. */
export function Needs({ needs }: { needs: Need[] }) {
  const g = useFrontier(), s = useLive();
  if (needs.every((n) => met(s, n))) return null;
  return (
    <span className="needs">
      {"never" in needs[0] ? null : <span className="muted">Needs</span>}
      {needs.map((n) => {
        const text = needText(n);
        if (met(s, n)) return <span key={text} className="chip teal">✓ {text}</span>;
        if ("never" in n) return <span key={text} className="chip gold">{text}</span>;
        return <button key={text} type="button" className="chip gold need-go" aria-label={`Needs ${text}. Open ${"area" in n ? "Research" : "the building"}.`} onClick={() => g.goGet(n)}>{text}<span aria-hidden>›</span></button>;
      })}
    </span>
  );
}

function SpecChoice({ building }: { building: SpecBuilding }) {
  const g = useFrontier();
  const [pick, setPick] = useState<SpecId | null>(null);
  const name = ALL_FBUILDINGS.find((b) => b.id === building)!.name;
  const chosen = SPECS[building].find((d) => d.id === pick);
  return (
    <Panel title={<span className="teal">What will your {name} become?</span>} meta="for the whole season" className="span2 event-card">
      <div className="offer-grid two" role="radiogroup" aria-label={name}>
        {SPECS[building].map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={pick === d.id} className={`role-opt ${pick === d.id ? "on" : ""}`} onClick={() => setPick(d.id)}>
            <b>{d.name}</b><span className="teal">{d.good}</span><span className="gold">{d.price}</span>
          </button>
        ))}
      </div>
      <button className="btn primary" style={{ width: "100%", marginTop: 12 }} disabled={!chosen} onClick={() => chosen && g.run((s, t) => F.specialise(s, building, chosen.id, t), `Your ${name} is a ${chosen.name} now.`)}>{chosen ? `Build the ${chosen.name}` : "Pick one"}</button>
    </Panel>
  );
}

export function SpecChoices() {
  const s = useLive();
  return <>{specsOpen(s).map((b) => <SpecChoice key={b} building={b} />)}</>;
}
