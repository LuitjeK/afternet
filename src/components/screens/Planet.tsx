"use client";

import { useState } from "react";
import { useGame } from "../state";
import { BUILDINGS, MAX_BUILDING_LEVEL, buildingCost, buildingSeconds, energyUse, productionAt } from "@/game/config";
import { CostLine, Countdown, PageHead, Panel, PlanetGlyph, Progress, duration, fmt } from "../ui";

export function PlanetScreen() {
  const g = useGame();
  const p = g.snap.planet;
  const e = g.rates.energy;
  const build = g.activeQueue("building");
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(p.name);

  return (
    <>
      <PageHead path={`${p.systemId}/${p.slot}`} title={p.name} sub={`Home world in the ${p.systemName} system, orbit ${p.slot}. The only planet you control.`}>
        {!p.renamed && !renaming && <button className="btn sm" onClick={() => setRenaming(true)}>Rename (once)</button>}
      </PageHead>

      {renaming && (
        <form className="panel" style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}
          onSubmit={async (ev) => { ev.preventDefault(); if (await g.run(() => g.actions.updateProfile({ planetName: newName }), "Planet renamed.")) setRenaming(false); }}>
          <input className="field" style={{ flex: "1 1 200px" }} value={newName} onChange={(ev) => setNewName(ev.target.value)} maxLength={24} aria-label="New planet name" />
          <button className="btn primary" disabled={g.pending}>Save name</button>
          <button type="button" className="btn" onClick={() => setRenaming(false)}>Cancel</button>
        </form>
      )}

      <div className="grid g3" style={{ marginBottom: 16 }}>
        <Panel className="span2">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
            <PlanetGlyph size={140} />
            <dl className="kv" style={{ flex: "1 1 220px" }}>
              <dt>Storage cap</dt><dd>{fmt(g.cap)} each</dd>
              <dt>Probe slots</dt><dd>{g.levels.probe_bay}</dd>
              <dt>Energy</dt><dd style={{ color: e.efficiency < 1 ? "var(--gold)" : "var(--teal)" }}>{e.produced} / {e.consumed} {e.efficiency < 1 ? `(${Math.round(e.efficiency * 100)}% output)` : ""}</dd>
            </dl>
          </div>
          {e.efficiency < 1 && <p className="gold" style={{ fontSize: 13, margin: "12px 0 0" }}>Your buildings need more energy than you produce, so they run slower. Upgrade the Solar Array.</p>}
        </Panel>
        <Panel title="Production per hour">
          <dl className="kv">
            <dt>Metals</dt><dd>+{fmt(g.rates.metals)}</dd>
            <dt>Minerals</dt><dd>+{fmt(g.rates.minerals)}</dd>
            <dt>Data</dt><dd>+{fmt(g.rates.data)}</dd>
          </dl>
          <p className="muted" style={{ fontSize: 12, margin: "12px 0 0" }}>Production continues while you are offline, up to the storage cap.</p>
        </Panel>
      </div>

      <div className="grid g2">
        {BUILDINGS.map((def) => {
          const lvl = g.levels[def.id] ?? 0;
          const target = lvl + 1;
          const cost = buildingCost(def, target);
          const secs = buildingSeconds(def, target);
          const mine = build?.target === def.id ? build : null;
          const maxed = lvl >= MAX_BUILDING_LEVEL;
          const effect = def.produces
            ? `${productionAt(def, lvl)} → ${productionAt(def, target)} ${def.produces.resource}/h`
            : def.id === "storage_depot" ? "Raises every storage cap ×1.5" : "+1 probe slot";
          return (
            <Panel key={def.id} title={<>{def.name} <span className="mono muted" style={{ fontWeight: 400 }}>lv {lvl}</span></>} meta={def.energyPerLevel ? `−${energyUse(def, lvl)} energy` : undefined}>
              <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{def.blurb}</p>
              <div className="mono" style={{ fontSize: 12, marginBottom: 10 }}>{effect}{def.energyPerLevel ? ` · uses ${def.energyPerLevel} more energy` : ""}</div>
              {mine ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                    <span className="teal">Upgrading to {mine.targetLevel}</span>
                    <Countdown endsAt={mine.finishesAt} now={g.now} />
                  </div>
                  <Progress startedAt={mine.startedAt} endsAt={mine.finishesAt} now={g.now} />
                </>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <CostLine cost={cost} have={g.stock} />
                    <div className="mono muted" style={{ fontSize: 12 }}>{duration(secs * 1000)}</div>
                  </div>
                  <button className="btn sm primary" disabled={g.pending || maxed || !!build || !g.canAfford(cost)} onClick={() => g.run(() => g.actions.upgradeBuilding(def.id), `${def.name} upgrade started.`)}>
                    {maxed ? "Max level" : build ? "Queue busy" : `Upgrade to ${target}`}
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
