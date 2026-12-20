"use client";

import { useState } from "react";
import { useGame } from "../state";
import * as L from "@/game/local";
import { BUILDINGS, SPECS, SPEC_UNLOCK_LEVELS, TRADE_MIN, buildingCost, buildingSeconds, energyUse, maxLevel, productionAt, totalLevels } from "@/game/config";
import { CHAPTERS } from "@/game/story";
import { HomePlanet } from "../art";
import { CostLine, Countdown, PageHead, Panel, Progress, duration, fmt } from "../ui";

export function PlanetScreen() {
  const g = useGame();
  const p = g.v.planet;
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
          onSubmit={async (ev) => { ev.preventDefault(); if (g.run((s, t) => L.rename(s, newName, t), "Planet renamed.")) setRenaming(false); }}>
          <input className="field" style={{ flex: "1 1 200px" }} value={newName} onChange={(ev) => setNewName(ev.target.value)} maxLength={24} aria-label="New planet name" />
          <button className="btn primary" >Save name</button>
          <button type="button" className="btn" onClick={() => setRenaming(false)}>Cancel</button>
        </form>
      )}

      <div className="grid g3" style={{ marginBottom: 16 }}>
        <Panel className="span2">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
            <HomePlanet kind={g.v.me.origin?.planetKind ?? "ark"} name={p.name} levels={g.levels} rank={g.v.rank.index} spec={g.v.spec?.id} size={190} />
            <dl className="kv" style={{ flex: "1 1 220px" }}>
              <dt>Rank</dt><dd className="teal">{g.v.rank.name}</dd>
              <dt>Storage cap</dt><dd>{fmt(g.cap)} each</dd>
              <dt>Probe slots</dt><dd>{g.slots}</dd>
              {g.v.spec && <><dt>Specialisation</dt><dd>{g.v.spec.name}</dd></>}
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

      <Ranks />
      <Specialisation />
      <TradePost />

      <div className="grid g2">
        {BUILDINGS.map((def) => {
          const lvl = g.levels[def.id] ?? 0;
          const target = lvl + 1;
          const cost = buildingCost(def, target);
          const secs = buildingSeconds(def, target);
          const mine = build?.target === def.id ? build : null;
          const maxed = lvl >= maxLevel(def);
          const lockedCh = (def.unlockChapter ?? 0) > (g.v.chapter?.index ?? 99) ? def.unlockChapter! : null;
          if (lockedCh !== null) {
            return (
              <Panel key={def.id} title={<>{def.name} <span className="chip" style={{ fontSize: 11 }}>locked</span></>} className="closed">
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>{def.blurb}</p>
                <p className="mono" style={{ fontSize: 12, margin: "8px 0 0" }}>Opens in {CHAPTERS[lockedCh].title}</p>
              </Panel>
            );
          }
          const effect = def.produces
            ? `${productionAt(def, lvl)} → ${productionAt(def, target)} ${def.produces.resource}/h`
            : def.id === "storage_depot" ? "Raises every storage cap ×1.5" : def.effect ?? "+1 probe slot";
          return (
            <Panel key={def.id} className={def.id === "relay_beacon" ? "beacon-card" : ""} title={<>{def.name} <span className="mono muted" style={{ fontWeight: 400 }}>{def.id === "relay_beacon" ? `stage ${lvl}/${maxLevel(def)}` : `lv ${lvl}`}</span></>} meta={def.energyPerLevel ? `−${energyUse(def, lvl)} energy` : undefined}>
              <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{def.blurb}</p>
              {def.id === "relay_beacon" && <div className="stages">{Array.from({ length: maxLevel(def) }, (_, i) => <i key={i} className={i < lvl ? "on" : ""} />)}</div>}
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
                  <button className="btn sm primary" disabled={maxed || !!build || !g.canAfford(cost)} onClick={() => g.run((s, t) => L.upgradeBuilding(s, def.id, t), `${def.name} upgrade started.`)}>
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

function Specialisation() {
  const g = useGame();
  if (g.v.spec) return null;
  const total = totalLevels(g.levels);
  const open = total >= SPEC_UNLOCK_LEVELS;
  return (
    <Panel title="Specialisation" meta={open ? "choose one" : `${total}/${SPEC_UNLOCK_LEVELS} building levels`} className="spec-panel">
      <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
        {open ? "Your planet is ready to grow in one direction. This choice is permanent." : `At ${SPEC_UNLOCK_LEVELS} building levels in total, your planet can specialise. You can only pick one.`}
      </p>
      <div className="choices">
        {SPECS.map((x) => (
          <button key={x.id} className="choice" disabled={!open} onClick={() => g.run((s, t) => L.chooseSpec(s, x.id, t), `${x.name} chosen.`)}>
            <b>{x.name}</b>
            <span className="muted">{x.effect}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}

function Ranks() {
  const g = useGame();
  const r = g.v.rank;
  const prev = r.ranks[r.index].at;
  const pct = r.next ? Math.min(100, ((r.levels - prev) / (r.next.at - prev)) * 100) : 100;
  return (
    <Panel title="Planet rank" meta={`${r.levels} building levels`} className="rank-panel">
      <div className="ranks">
        {r.ranks.map((x, i) => <span key={x.name} className={`rank ${i < r.index ? "done" : i === r.index ? "now" : ""}`}>{x.name}</span>)}
      </div>
      <p className="muted" style={{ fontSize: 13, margin: "8px 0" }}>{r.line} Every rank adds 5% to all production.</p>
      {r.next && <><div className="bar"><i style={{ width: `${pct}%` }} /></div><div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{r.next.name} at {r.next.at} building levels</div></>}
    </Panel>
  );
}

function TradePost() {
  const g = useGame();
  const lvl = g.levels.trade_post ?? 0;
  const [amount, setAmount] = useState(500);
  if (lvl < 1) return null;
  const ratio = g.v.tradeRatio;
  const max = Math.floor(g.stock.metals);
  const amt = Math.min(amount, max);
  return (
    <Panel title="Trade Post" meta={`${ratio} Metals → 1 Mineral`} className="trade">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        <input type="range" min={TRADE_MIN} max={Math.max(TRADE_MIN, max)} step={50} value={amt} onChange={(e) => setAmount(+e.target.value)} style={{ flex: "1 1 180px" }} aria-label="Metals to trade" />
        <span className="mono" style={{ fontSize: 13 }}>{fmt(amt)} Met → {fmt(Math.floor(amt / ratio))} Min</span>
        <button className="btn sm primary" disabled={max < TRADE_MIN} onClick={() => g.run((s, t) => L.trade(s, amt, t), `Traded ${fmt(amt)} Metals.`)}>Trade</button>
      </div>
    </Panel>
  );
}
