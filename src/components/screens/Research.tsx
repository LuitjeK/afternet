"use client";

import { useGame } from "../state";
import { TECHS, techCost } from "@/game/config";
import { CostLine, Countdown, PageHead, Panel, Progress } from "../ui";

export function ResearchScreen() {
  const g = useGame();
  return (
    <>
      <PageHead path="research" title="Research" sub="One project at a time. Research unlocks deeper scans, stronger signals and the Precursor fragments." />
      <div className="grid g2">
        {TECHS.map((t) => {
          const lvl = g.research[t.id] ?? 0;
          const target = lvl + 1;
          const cost = techCost(t, target);
          const job = g.researchJob?.tech === t.id ? g.researchJob : null;
          const maxed = lvl >= t.max;
          return (
            <Panel key={t.id} title={t.name} meta={`${lvl}/${t.max}`}>
              <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
                {Array.from({ length: t.max }, (_, i) => (
                  <span key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i < lvl ? "var(--blue)" : "#ffffff12" }} />
                ))}
              </div>
              <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>{t.effect}</p>
              {job ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                    <span className="blue">Researching level {job.targetLevel}</span>
                    <Countdown endsAt={job.endsAt} now={g.now} />
                  </div>
                  <Progress {...job} now={g.now} tone="blue" />
                </>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  {maxed ? <span className="muted" style={{ fontSize: 13 }}>Fully researched</span> : <CostLine cost={cost} have={g.stock} />}
                  <button className="btn sm" disabled={maxed || !!g.researchJob || !g.canAfford(cost)} onClick={() => g.startResearch(t.id)}>
                    {maxed ? "Done" : g.researchJob ? "Lab busy" : "Start"}
                  </button>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </>
  );
}
