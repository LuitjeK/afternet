"use client";

import { useState, type ComponentType, type SVGProps } from "react";
import * as I from "../icons";
import { fmt, short } from "../ui";
import * as F from "@/game/frontier/engine";
import { type Clock, type FTransfer, badCodeMessage, fclockFor, importFrontierCode, loadFrontier, readClipboard } from "@/game/storage";
import { FactionsScreen } from "./factions";
import { ResearchScreen } from "./lab";
import { Briefing, RealmScreen } from "./realm";
import { FrontierProvider, useFrontier, type FView } from "./state";
import { SectorScreen } from "./map";
import { PlanetSheet } from "./planet";
import { Emblem, PEOPLE_COLOR } from "./ships";
import { ProjectsScreen } from "./war";
import { SeasonReport } from "./ending";
import { SeasonStart } from "./season";
import { JoinForm, SyncConflict } from "./sync";
import { loadLink, storeLink } from "@/game/sync";
import type { RaceId } from "@/game/frontier/races";
import { actAt, dayNumber } from "@/game/frontier/season";
import { specsOpen } from "@/game/frontier/specs";
import { BaseScreen, CommandScreen, FleetScreen, ProfileScreen, ReportsScreen, SpeedButtons } from "./screens";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const NAV: { id: FView; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "base", label: "Base", icon: I.IconPlanet },
  { id: "realm", label: "Realm", icon: I.IconOrg },
  { id: "projects", label: "Projects", icon: I.IconGate },
  { id: "sector", label: "Map", icon: I.IconGalaxy },
  { id: "fleet", label: "Fleet", icon: I.IconExplore },
  { id: "factions", label: "Factions", icon: I.IconSignal },
  { id: "reports", label: "Reports", icon: I.IconComms },
  { id: "research", label: "Research", icon: I.IconResearch },
  { id: "profile", label: "Profile", icon: I.IconProfile },
];
/** On a phone: five tabs. Two of them hold more than one screen, with a switch at the top (Plan 5, 7.2). */
const TABS: { label: string; icon: Icon; views: FView[] }[] = [
  { label: "Command", icon: I.IconCommand, views: ["command"] },
  { label: "Realm", icon: I.IconOrg, views: ["base", "realm", "projects"] },
  { label: "Map", icon: I.IconGalaxy, views: ["sector", "fleet"] },
  { label: "Research", icon: I.IconResearch, views: ["research"] },
  { label: "Factions", icon: I.IconSignal, views: ["factions"] },
];
const PAIR: Partial<Record<FView, string>> = { base: "Base", realm: "Colonies", projects: "Projects", sector: "Map", fleet: "Fleet" };
const SCREENS: Record<FView, ComponentType> = {
  command: CommandScreen, base: BaseScreen, realm: RealmScreen, projects: ProjectsScreen, factions: FactionsScreen, research: ResearchScreen, sector: SectorScreen, fleet: FleetScreen, reports: ReportsScreen, profile: ProfileScreen,
};

const gameNow = (c: Clock) => c.gameAnchor + (Date.now() - c.realAnchor) * c.speed;

export function FrontierRoot() {
  const [state, setState] = useState(() => loadFrontier());
  if (!state.save) return <Start ended={state.ended} onStart={(alias, home, race) => {
    // On a linked device the new season takes over everywhere.
    const l = loadLink();
    if (l) storeLink({ ...l, dirty: true });
    setState({ save: F.newFrontier(alias, home, gameNow(state.clock), undefined, race), clock: state.clock });
  }} onImport={(t) => setState({ save: t.save, clock: fclockFor(t) })} />;
  return (
    <FrontierProvider save={F.advance(state.save, Math.max(state.save.stockAt, gameNow(state.clock)))} clock={state.clock}>
      <Frame />
    </FrontierProvider>
  );
}

function Start({ ended, onStart, onImport }: { ended?: { alias: string; home: string }; onStart: (alias: string, home: string, race: RaceId) => void; onImport: (t: FTransfer) => void }) {
  const [importing, setImporting] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="auth">
      <div className={`auth-card ${importing ? "" : "wide"}`}>
        <div className="brand" style={{ padding: "0 0 22px" }}><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>frontier</span></div>
        <section className="panel" style={{ padding: 22 }}>
          {!importing ? <>
            <SeasonStart alias={ended?.alias} home={ended?.home} ended={!!ended} onStart={onStart} />
            <h2 style={{ fontSize: 14, margin: "24px 0 8px" }}>Already playing on another device?</h2>
            <JoinForm note="Get the code there, in Profile." onJoin={(l, t) => { storeLink(l); onImport(t); }} />
            <p className="muted" style={{ fontSize: 13, margin: "14px 0 0" }}><button type="button" className="teal linkish" onClick={() => setImporting(true)}>Load a save code</button></p>
          </> : (
            <form onSubmit={async (e) => { e.preventDefault(); const t = await importFrontierCode(code); if (t) onImport(t); else setError(badCodeMessage(code)); }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Load a save code</h1>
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
  const decisions = s.fleets.filter((f) => f.phase === "landed" || (f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer)).length + (s.lab.offer ? 1 : 0) + (s.world?.event ? 1 : 0);
  const specs = specsOpen({ specs: s.specs, levels: g.levels }).length;
  const badge = (id: FView) => (id === "command" ? decisions + (s.incoming ? 1 : 0) : id === "reports" ? s.unread.length : id === "base" ? specs : id === "factions" ? s.world?.unread ?? 0 : 0);
  // A tab with two screens reopens the one you used last.
  const [last, setLast] = useState<Record<string, FView>>({});
  const tab = TABS.find((t) => t.views.includes(g.view));
  if (tab && last[tab.label] !== g.view) setLast({ ...last, [tab.label]: g.view });
  return (
    <div className="shell frontier" data-act={actAt(s, g.now).id} style={{ ["--race" as string]: PEOPLE_COLOR[s.race] }}>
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
          <div className="mono" style={{ display: "flex", alignItems: "center", gap: 8 }}><Emblem people={s.race} size={20} />{s.alias}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>Day {dayNumber(s, g.now)}, {actAt(s, g.now).name} · heat {F.heatNow(s, g.now).toFixed(1)}</div>
        </div>
      </nav>
      <div className="main">
        <TopBar />
        <main className="content">
          {tab && tab.views.length > 1 && (
            <div className="seg pair" role="group" aria-label={tab.label}>
              {tab.views.map((v) => <button key={v} aria-pressed={g.view === v} onClick={() => g.setView(v)}>{PAIR[v]}</button>)}
            </div>
          )}
          <Briefing /><Screen />
        </main>
      </div>
      <PlanetSheet />
      {s.ending && !s.ending.seen && <SeasonReport onClose={() => {}} />}
      <SyncConflict />
      {g.toast && <div role="status" className={`toast ${g.toast.tone}`} onClick={() => g.setToast(null)}>{g.toast.text}</div>}
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => {
          const n = badge(t.views[0]);
          return (
            <button key={t.label} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => g.setView(t === tab ? g.view : last[t.label] ?? t.views[0])}>
              <t.icon />{t.label}
              {n > 0 && <span className={`badge tab-badge ${s.incoming && t.label === "Command" ? "danger" : ""}`}>{n}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function TopBar() {
  const g = useFrontier();
  const e = g.rates.energy;
  const net = e.produced - e.consumed;
  const items = [
    { l: "Metals", n: g.stock.metals, r: g.rates.metals, c: "#b9c3cf" },
    { l: "Minerals", n: g.stock.minerals, r: g.rates.minerals, c: "var(--blue)" },
    { l: "Energy", c: "var(--teal)", warn: e.efficiency < 1 },
    { l: "Data", n: g.stock.data, r: g.rates.data, c: "var(--gold)" },
  ];
  const energy = `${net >= 0 ? "+" : ""}${net}`;
  return (
    <header className="topbar">
      <div className="res-strip">
        {items.map((i) => (
          <div className="res" key={i.l} title={i.l}>
            <span className="l"><span className="dot" style={{ color: i.c }} /><span className="res-name">{i.l}</span></span>
            <span className="v"><span className="long">{i.n === undefined ? energy : fmt(i.n)}</span><span className="brief-n" aria-label={i.l}>{i.n === undefined ? energy : short(i.n)}</span></span>
            <span className={`r ${i.warn ? "warn" : ""}`}><span className="long">{i.r === undefined ? `${e.produced}/${e.consumed}` : `+${fmt(i.r)}/h`}</span><span className="brief-n">{i.r === undefined ? "energy" : `+${short(i.r)}/h`}</span></span>
          </div>
        ))}
      </div>
      <div className="speed" role="group" aria-label="Test speed. The game is balanced for 1×." title="1× is the real pace. 10× and 60× are for testing.">
        <span className="muted mono speed-label">{g.speed === 1 ? "speed" : "test speed"}</span>
        <SpeedButtons />
      </div>
      <div className="top-icons">
        {g.speed !== 1 && <button className="chip gold" onClick={() => g.setView("profile")} aria-label={`Test speed ${g.speed}×. Change it in Profile.`}>{g.speed}×</button>}
        <button className="icon-btn" aria-label={`Reports${g.save.unread.length ? `, ${g.save.unread.length} new` : ""}`} aria-current={g.view === "reports" ? "page" : undefined} onClick={() => g.setView("reports")}><I.IconComms />{g.save.unread.length > 0 && <span className="badge">{g.save.unread.length > 99 ? "99+" : g.save.unread.length}</span>}</button>
        <button className="icon-btn" aria-label="Profile" aria-current={g.view === "profile" ? "page" : undefined} onClick={() => g.setView("profile")}><I.IconProfile /></button>
      </div>
    </header>
  );
}
