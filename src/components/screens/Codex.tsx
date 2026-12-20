"use client";

// Codex (3.3): every discovery in the universe, found or not, and the journey report (3.4).

import { useState } from "react";
import { useGame } from "../state";
import { PlanetArt, SceneArt } from "../art";
import { PageHead, Panel, when } from "../ui";
import { GrowthChart } from "../growth";
import { ChoiceButtons, FragmentCompass } from "../story";

const CHOICE_TEXT = { study: "studied", harvest: "harvested", preserve: "left untouched", auto: "" } as const;
type Filter = "all" | "planet" | "signal" | "fragment";

export function CodexScreen() {
  const g = useGame();
  const s = g.v;
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const items = s.codex.filter((c) => filter === "all" || (filter === "fragment" ? !!c.fragment : filter === "planet" ? c.kind !== "signal" : c.kind === "signal"));
  const found = s.codex.filter((c) => c.found).length;
  const hit = s.codex.find((c) => c.id === open);
  const sel = hit && hit.found ? hit : null;
  const pending = sel && s.pendingChoices.find((p) => p.id === sel.id);

  return (
    <>
      <PageHead path="codex" title="The Codex" sub={`${found} of ${s.codex.length} discoveries. Every wonder in this universe has a page here; the empty ones are still out there.`} />
      {s.completed && <Journey />}
      {s.compass.some((f) => f.found) && <div style={{ marginBottom: 16 }}><FragmentCompass /></div>}

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, margin: "0 0 12px" }}>
        <div className="seg" role="group" aria-label="Filter">
          {(["all", "planet", "signal", "fragment"] as Filter[]).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "planet" ? "Planets" : f === "signal" ? "Signals" : "Fragments"}</button>
          ))}
        </div>
        <div className="bar gold" style={{ flex: "1 1 160px", maxWidth: 280 }}><i style={{ width: `${(found / s.codex.length) * 100}%` }} /></div>
      </div>

      {sel && (
        <Panel title={<span className="gold">{sel.title}</span>} meta={<button className="btn sm" onClick={() => setOpen(null)}>Close</button>} className="codex-open">
          <div className="codex-scene"><SceneArt kind={sel.art} id={sel.artId} title={sel.title} height={150} /></div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
            <PlanetArt kind={sel.art} id={sel.artId} size={72} />
            <div style={{ flex: "1 1 240px" }}>
              <div className="mono muted" style={{ fontSize: 12 }}>{sel.location} · {when(sel.at, g.now)}{sel.choice && sel.choice !== "auto" ? ` · ${CHOICE_TEXT[sel.choice]}` : ""}</div>
              <p className="lead" style={{ margin: "6px 0" }}>{sel.body}</p>
              {sel.decoded && <p className="gold mono" style={{ fontSize: 13, margin: 0 }}>{sel.decoded}</p>}
              {!sel.decoded && sel.fragment && <p className="muted mono" style={{ fontSize: 13, margin: 0 }}>Fragment {sel.fragment}. Xenolinguistics could decode it.</p>}
            </div>
          </div>
          {pending && <div style={{ marginTop: 12 }}><ChoiceButtons discoveryId={pending.id} kind={pending.kind} reward={pending.reward} /></div>}
        </Panel>
      )}

      <div className="codex-grid" style={{ marginTop: sel ? 16 : 0 }}>
        {items.map((c) => c.found ? (
          <button key={c.id} className={`codex-item found ${c.fragment ? "fragment" : ""}`} onClick={() => { setOpen(c.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            <PlanetArt kind={c.art} id={c.artId} size={64} />
            <span className="t" style={{ color: c.fragment ? "var(--gold)" : undefined }}>{c.title}</span>
            <span className="mono muted" style={{ fontSize: 11 }}>{c.location}</span>
            {c.choice && c.choice !== "auto" && <span className="chip" style={{ fontSize: 11 }}>{CHOICE_TEXT[c.choice]}</span>}
            {s.pendingChoices.some((p) => p.id === c.id) && <span className="chip gold" style={{ fontSize: 11 }}>decide</span>}
          </button>
        ) : (
          <div key={c.id} className="codex-item unknown">
            <PlanetArt kind={c.art} id={c.artId} size={64} hidden />
            <span className="t">???</span>
            <span className="mono muted" style={{ fontSize: 11 }}>{c.location || (c.kind === "signal" ? "an unknown signal" : "an unknown world")}</span>
            {c.fragment && <span className="chip gold" style={{ fontSize: 11 }}>fragment</span>}
          </div>
        ))}
      </div>
    </>
  );
}

function Journey() {
  const g = useGame();
  const j = g.v.journey;
  return (
    <Panel title="Journey report" meta={`day ${j.days}`} className="journey">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "center" }}>
        <PlanetArt kind="artificial" id="relay-journey" size={110} />
        <div style={{ flex: "1 1 260px" }}>
          <div className="mono muted" style={{ fontSize: 12 }}>{g.v.me.alias} of {g.v.planet.name}{g.v.me.origin ? ` · ${g.v.me.origin.name}` : ""}</div>
          <h2 className="gold" style={{ margin: "4px 0 4px", fontSize: 26 }}>{j.title}</h2>
          <p className="lead" style={{ margin: 0 }}>{j.line}</p>
        </div>
      </div>
      {j.ending && (
        <div style={{ marginTop: 14 }}>
          <div className="mono muted" style={{ fontSize: 12 }}>Your ending · {j.ending.title}</div>
          <p className="lead" style={{ margin: "4px 0 0" }}>{j.ending.text} {j.ending.line}</p>
        </div>
      )}
      {j.badges.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>{j.badges.map((b) => <span key={b} className="chip gold">{b}</span>)}</div>}
      <div style={{ marginTop: 14 }}><GrowthChart /></div>
      <dl className="kv" style={{ marginTop: 14, gridTemplateColumns: "auto 1fr auto 1fr" }}>
        <dt>Days</dt><dd>{j.days}</dd>
        <dt>Discoveries</dt><dd>{j.discoveries}/{j.total}</dd>
        <dt>Fragments</dt><dd>{j.fragments}/6</dd>
        <dt>Systems charted</dt><dd>{j.systems}</dd>
        <dt>Studied</dt><dd>{j.counts.study}</dd>
        <dt>Harvested</dt><dd>{j.counts.harvest}</dd>
        <dt>Left untouched</dt><dd>{j.counts.preserve}</dd>
        <dt>Probes lost</dt><dd>{j.probesLost}</dd>
        <dt>Traces found</dt><dd>{j.traces}</dd>
        <dt>Events answered</dt><dd>{j.events}</dd>
        <dt>Planet rank</dt><dd>{j.rank}</dd>
      </dl>
    </Panel>
  );
}
