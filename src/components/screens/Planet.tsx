"use client";

import { useGame } from "../state";
import { BUILDINGS, MAX_BUILDING_LEVEL, buildingCost, buildingSeconds, energyUse, productionAt } from "@/game/config";
import { CostLine, Countdown, PageHead, Panel, PlanetGlyph, Progress, duration, fmt } from "../ui";
import { PLAYER } from "@/game/mock";

export function PlanetScreen() {
  const g = useGame();
  const p = PLAYER.planet;
  const e = g.rates.energy;

  return (
    <>
      <PageHead path={`halcyon/3/${p.name.toLowerCase()}`} title={p.name} sub={`${p.kind} · ${p.system} system, orbit ${p.slot}. Your home world and the only planet you control.`} />

      <div className="grid g3" style={{ marginBottom: 16 }}>
        <Panel className="span2">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
            <PlanetGlyph size={140} />
            <dl className="kv" style={{ flex: "1 1 220px" }}>
              <dt>Diameter</dt><dd>{p.diameter}</dd>
              <dt>Surface temp.</dt><dd>{p.temperature}</dd>
              <dt>Storage cap</dt><dd>{fmt(g.cap)} each</dd>
              <dt>Probe slots</dt><dd>{g.probesTotal}</dd>
              <dt>Energy</dt><dd style={{ color: e.efficiency < 1 ? "var(--gold)" : "var(--teal)" }}>{e.produced} / {e.consumed} {e.efficiency < 1 ? `(${Math.round(e.efficiency * 100)}% output)` : ""}</dd>
            </dl>
          </div>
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
          const lvl = g.levels[def.id];
          const target = lvl + 1;
          const cost = buildingCost(def, target);
          const secs = buildingSeconds(def, target);
          const building = g.build?.building === def.id ? g.build : null;
          const maxed = lvl >= MAX_BUILDING_LEVEL;
          const effect = def.produces
            ? `${productionAt(def, lvl)} → ${productionAt(def, target)} ${def.produces.resource}/h`
            : def.id === "storage_depot" ? "Raises every storage cap ×1.5" : "+1 probe slot";
          return (
            <Panel key={def.id} title={<>{def.name} <span className="mono muted" style={{ fontWeight: 400 }}>lv {lvl}</span></>} meta={def.energyPerLevel ? `−${energyUse(def, lvl)} energy` : undefined}>
              <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{def.blurb}</p>
              <div className="mono" style={{ fontSize: 12, marginBottom: 10 }}>{effect}</div>
              {building ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                    <span className="teal">Upgrading to {building.targetLevel}</span>
                    <Countdown endsAt={building.endsAt} now={g.now} />
                  </div>
                  <Progress {...building} now={g.now} />
                </>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <CostLine cost={cost} have={g.stock} />
                    <div className="mono muted" style={{ fontSize: 12 }}>{duration(secs * 1000)}</div>
                  </div>
                  <button className="btn sm primary" disabled={maxed || !!g.build || !g.canAfford(cost)} onClick={() => g.upgrade(def.id)}>
                    {maxed ? "Max level" : g.build ? "Queue busy" : `Upgrade to ${target}`}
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
