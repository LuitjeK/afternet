"use client";

import { useGame } from "../state";
import * as L from "@/game/local";
import { DOCTRINES, TECHS, techCost, techSeconds, type TechDef } from "@/game/config";
import { CostLine, Countdown, PageHead, Panel, Progress, duration } from "../ui";

export function ResearchScreen() {
  return (
    <>
      <PageHead path="research" title="Research" sub="One project at a time. Research unlocks deeper scans, stronger signals and the Precursor fragments. A Decoder Lab makes every project faster." />
      <div className="grid g2">
        {TECHS.map((t) => <TechCard key={t.id} t={t} />)}
      </div>
      <h2 style={{ fontSize: 16, margin: "28px 0 4px" }}>Doctrines</h2>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>Three choices that shape how you play. Each pair is either-or: researching one closes the other for good.</p>
      <div className="grid" style={{ gap: 16 }}>
        {[0, 2, 4].map((i) => (
          <div key={i} className="grid g2 doctrine-pair">
            <TechCard t={DOCTRINES[i]} />
            <TechCard t={DOCTRINES[i + 1]} />
          </div>
        ))}
      </div>
    </>
  );
}

function TechCard({ t }: { t: TechDef }) {
  const g = useGame();
  const job = g.activeQueue("research");
  const lvl = g.tech[t.id] ?? 0;
  const target = lvl + 1;
  const cost = techCost(t, target);
  const mine = job?.target === t.id ? job : null;
  const maxed = lvl >= t.max;
  const closed = !!t.excludes && ((g.tech[t.excludes] ?? 0) > 0 || job?.target === t.excludes);
  return (
    <Panel title={t.name} meta={closed ? "closed" : `${lvl}/${t.max}`} className={closed ? "closed" : ""}>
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
      ) : closed ? (
        <span className="muted" style={{ fontSize: 13 }}>You chose the other path.</span>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          {maxed ? <span className="muted" style={{ fontSize: 13 }}>Fully researched</span> : (
            <div><CostLine cost={cost} have={g.stock} /><div className="mono muted" style={{ fontSize: 12 }}>{duration(techSeconds(t, target, g.levels) * 1000)}</div></div>
          )}
          <button className="btn sm" disabled={maxed || !!job || !g.canAfford(cost)} onClick={() => g.run((s, now) => L.startResearch(s, t.id, now), `${t.name} research started.`)}>
            {maxed ? "Done" : job ? "Lab busy" : t.excludes ? "Choose" : "Start"}
          </button>
        </div>
      )}
    </Panel>
  );
}
