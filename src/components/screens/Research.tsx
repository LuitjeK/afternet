"use client";

import { useGame } from "../state";
import * as L from "@/game/local";
import { TECHS, techCost, techSeconds } from "@/game/config";
import { CostLine, Countdown, PageHead, Panel, Progress, duration } from "../ui";

export function ResearchScreen() {
  const g = useGame();
  const job = g.activeQueue("research");
  return (
    <>
      <PageHead path="research" title="Research" sub="One project at a time. Research unlocks deeper scans, stronger signals and the Precursor fragments." />
      <div className="grid g2">
        {TECHS.map((t) => {
          const lvl = g.tech[t.id] ?? 0;
          const target = lvl + 1;
          const cost = techCost(t, target);
          const mine = job?.target === t.id ? job : null;
          const maxed = lvl >= t.max;
          return (
            <Panel key={t.id} title={t.name} meta={`${lvl}/${t.max}`}>
              <div style={{ display: "flex", gap: 4, marginBottom: 10 }}>
                {Array.from({ length: t.max }, (_, i) => (
                  <span key={i} style={{ flex: 1, height: 3, borderRadius: 2, background: i < lvl ? "var(--blue)" : "#ffffff12" }} />
                ))}
              </div>
              <p className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>{t.effect}</p>
              {mine ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                    <span className="blue">Researching level {mine.targetLevel}</span>
                    <Countdown endsAt={mine.finishesAt} now={g.now} />
                  </div>
                  <Progress startedAt={mine.startedAt} endsAt={mine.finishesAt} now={g.now} tone="blue" />
                </>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  {maxed ? <span className="muted" style={{ fontSize: 13 }}>Fully researched</span> : (
                    <div><CostLine cost={cost} have={g.stock} /><div className="mono muted" style={{ fontSize: 12 }}>{duration(techSeconds(t, target) * 1000)}</div></div>
                  )}
                  <button className="btn sm" disabled={maxed || !!job || !g.canAfford(cost)} onClick={() => g.run((s, now) => L.startResearch(s, t.id, now), `${t.name} research started.`)}>
                    {maxed ? "Done" : job ? "Lab busy" : "Start"}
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
