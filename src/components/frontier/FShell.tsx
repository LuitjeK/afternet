"use client";

import { useState, type ComponentType, type SVGProps } from "react";
import * as I from "../icons";
import { fmt } from "../ui";
import * as F from "@/game/frontier/engine";
import { setMode, type Clock, type FTransfer, badCodeMessage, fclockFor, importFrontierCode, loadFrontier, readClipboard } from "@/game/storage";
import { FactionsScreen } from "./factions";
import { ResearchScreen } from "./lab";
import { Briefing, RealmScreen } from "./realm";
import { FrontierProvider, useFrontier, type FView } from "./state";
import { BaseScreen, CommandScreen, FleetScreen, MoreScreen, ProfileScreen, ReportsScreen, SectorScreen } from "./screens";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const NAV: { id: FView; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "base", label: "Base", icon: I.IconPlanet },
  { id: "realm", label: "Realm", icon: I.IconOrg },
  { id: "sector", label: "Sector", icon: I.IconGalaxy },
  { id: "fleet", label: "Fleet", icon: I.IconExplore },
  { id: "factions", label: "Factions", icon: I.IconSignal },
  { id: "reports", label: "Reports", icon: I.IconComms },
  { id: "research", label: "Research", icon: I.IconResearch },
  { id: "profile", label: "Profile", icon: I.IconProfile },
];
const TABS: { id: FView; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "base", label: "Base", icon: I.IconPlanet },
  { id: "realm", label: "Realm", icon: I.IconOrg },
  { id: "sector", label: "Sector", icon: I.IconGalaxy },
  { id: "fleet", label: "Fleet", icon: I.IconExplore },
  { id: "more", label: "More", icon: I.IconMore },
];
const MORE: FView[] = ["more", "factions", "reports", "research", "profile"];
const SCREENS: Record<FView, ComponentType> = {
  command: CommandScreen, base: BaseScreen, realm: RealmScreen, factions: FactionsScreen, research: ResearchScreen, sector: SectorScreen, fleet: FleetScreen, reports: ReportsScreen, profile: ProfileScreen, more: MoreScreen,
};

const gameNow = (c: Clock) => c.gameAnchor + (Date.now() - c.realAnchor) * c.speed;

export function switchRun(to: "first" | "frontier") {
  setMode(to);
  location.hash = "";
  location.reload();
}

export function FrontierRoot() {
  const [state, setState] = useState(() => loadFrontier());
  if (!state.save) return <NewFrontier clock={state.clock} onStart={(save) => setState({ save, clock: state.clock })} onImport={(t) => setState({ save: t.save, clock: fclockFor(t) })} />;
  return (
    <FrontierProvider save={F.advance(state.save, Math.max(state.save.stockAt, gameNow(state.clock)))} clock={state.clock}>
      <Frame />
    </FrontierProvider>
  );
}

function NewFrontier({ clock, onStart, onImport }: { clock: Clock; onStart: (s: F.FSave) => void; onImport: (t: FTransfer) => void }) {
  const [alias, setAlias] = useState("");
  const [home, setHome] = useState("");
  const [importing, setImporting] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const valid = /^[A-Za-z0-9_-]{3,16}$/.test(alias);
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="brand" style={{ padding: "0 0 22px" }}><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>frontier</span></div>
        <section className="panel" style={{ padding: 22 }}>
          {!importing ? (
            <form onSubmit={(e) => { e.preventDefault(); if (valid) onStart(F.newFrontier(alias, home.trim(), gameNow(clock))); }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Frontier</h1>
              <p className="muted" style={{ margin: "6px 0 6px" }}>Sector 7 belongs to the Remnant: the explorers who came before you, and stayed. Scan their worlds, land where you dare, and be ready when they come for you.</p>
              <label htmlFor="falias">Commander alias</label>
              <input id="falias" className="field mono" value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={16} placeholder="3–16 letters or digits" />
              <label htmlFor="fhome">Name your base <span style={{ fontSize: 12 }}>(optional)</span></label>
              <input id="fhome" className="field" value={home} onChange={(e) => setHome(e.target.value)} maxLength={24} placeholder="Hearth I" />
              <button className="btn primary" style={{ width: "100%", marginTop: 18 }} disabled={!valid}>Take command</button>
              <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>
                <button type="button" className="teal linkish" onClick={() => setImporting(true)}>Load a Frontier save code</button>
                {" · "}
                <button type="button" className="teal linkish" onClick={() => switchRun("first")}>Back to First Contact</button>
              </p>
            </form>
          ) : (
            <form onSubmit={async (e) => { e.preventDefault(); const t = await importFrontierCode(code); if (t) onImport(t); else setError(badCodeMessage(code)); }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Load a Frontier save</h1>
              <label htmlFor="fcode">Save code</label>
              <textarea id="fcode" className="field mono" rows={5} value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} style={{ fontSize: 12 }} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              <button type="button" className="btn" style={{ width: "100%", marginTop: 8 }} onClick={async () => { const c = await readClipboard(); if (c) setCode(c); else setError("Couldn't read the clipboard. Long-press the box and choose Paste."); }}>Paste from clipboard</button>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="btn primary" style={{ width: "100%", marginTop: 14 }} disabled={!code.trim()}>Load game</button>
              <button type="button" className="btn" style={{ width: "100%", marginTop: 8 }} onClick={() => setImporting(false)}>Back</button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

function Frame() {
  const g = useFrontier();
  const Screen = SCREENS[g.view];
  const s = g.save;
  const decisions = s.fleets.filter((f) => f.phase === "landed" || (f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer)).length + (s.lab.offer ? 1 : 0);
  const badge = (id: FView) => (id === "command" ? decisions + (s.incoming ? 1 : 0) : id === "reports" || id === "more" ? s.unread.length : 0);
  return (
    <div className="shell frontier" data-chapter={4}>
      <div className="sky" aria-hidden><div className="sky-stars" /><div className="sky-stars far" /><div className="sky-glow" /></div>
      <nav className="rail" aria-label="Main">
        <div className="brand"><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>frontier</span></div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-item" aria-current={g.view === n.id ? "page" : undefined} onClick={() => g.setView(n.id)}>
            <n.icon />{n.label}
            {badge(n.id) > 0 && <span className={`badge ${n.id === "command" && s.incoming ? "danger" : ""}`} style={{ marginLeft: "auto" }}>{badge(n.id)}</span>}
          </button>
        ))}
        <div className="rail-foot">
          <div className="mono" style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="dot teal" />{s.alias}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>Sector 7 · heat {F.heatNow(s, g.now).toFixed(1)}</div>
        </div>
      </nav>
      <div className="main">
        <TopBar />
        <main className="content"><Briefing /><Screen /></main>
      </div>
      {g.toast && <div role="status" className={`toast ${g.toast.tone}`} onClick={() => g.setToast(null)}>{g.toast.text}</div>}
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => {
          const active = t.id === "more" ? MORE.includes(g.view) : g.view === t.id;
          return (
            <button key={t.id} className="tab" aria-current={active ? "page" : undefined} onClick={() => g.setView(t.id)}>
              <t.icon />{t.label}
              {badge(t.id) > 0 && <span className={`badge tab-badge ${t.id === "command" && s.incoming ? "danger" : ""}`}>{badge(t.id) > 99 ? "99+" : badge(t.id)}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

const SPEEDS = [1, 10, 60];

function TopBar() {
  const g = useFrontier();
  const e = g.rates.energy;
  const items = [
    { l: "Metals", v: fmt(g.stock.metals), r: `+${fmt(g.rates.metals)}/h`, c: "#b9c3cf" },
    { l: "Minerals", v: fmt(g.stock.minerals), r: `+${fmt(g.rates.minerals)}/h`, c: "var(--blue)" },
    { l: "Energy", v: `${e.produced - e.consumed >= 0 ? "+" : ""}${e.produced - e.consumed}`, r: `${e.produced}/${e.consumed}`, c: "var(--teal)", warn: e.efficiency < 1 },
    { l: "Data", v: fmt(g.stock.data), r: `+${fmt(g.rates.data)}/h`, c: "var(--gold)" },
  ];
  return (
    <header className="topbar">
      <div className="res-strip">
        {items.map((i) => (
          <div className="res" key={i.l} title={i.l}>
            <span className="l"><span className="dot" style={{ color: i.c }} />{i.l}</span>
            <span className="v">{i.v}</span>
            <span className={`r ${i.warn ? "warn" : ""}`}>{i.r}</span>
          </div>
        ))}
      </div>
      <div className="speed" role="group" aria-label="Test speed. The game is balanced for 1×." title="1× is the real pace. 10× and 60× are for testing.">
        <span className="muted mono speed-label">{g.speed === 1 ? "speed" : "test speed"}</span>
        {SPEEDS.map((sp) => (
          <button key={sp} className={`btn sm ${g.speed === sp ? "primary" : ""}`} aria-pressed={g.speed === sp} onClick={() => g.setSpeed(sp)}>{sp}×</button>
        ))}
      </div>
    </header>
  );
}
