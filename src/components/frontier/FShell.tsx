"use client";

import { useState, type ComponentType, type SVGProps } from "react";
import * as I from "../icons";
import { badgeCount, duration, fmt, short, usePhone, useSide } from "../ui";
import type { Stock } from "@/game/config";
import { hoursToFull } from "@/game/economy";
import { economyExtra } from "@/game/frontier/colonies";
import * as F from "@/game/frontier/engine";
import { type Clock, type Ended, type FTransfer, badCodeMessage, fclockFor, importFrontierCode, loadFrontier, readClipboard } from "@/game/storage";
import { FactionsScreen } from "./factions";
import { ResearchScreen } from "./lab";
import { RealmScreen } from "./realm";
import { FrontierProvider, useFrontier, type FView } from "./state";
import { SectorScreen, useWaiting } from "./mapscreen";
import { Recap } from "./recap";
import { Moments } from "./moments";
import { PlanetSheet } from "./planet";
import { PEOPLE_COLOR } from "./ships";
import { ProjectsScreen } from "./war";
import { Rail } from "./rail";
import { Side, SideButton } from "./side";
import { SeasonReport } from "./ending";
import { SeasonStart } from "./season";
import { JoinForm, SyncConflict } from "./sync";
import { loadLink, storeLink } from "@/game/sync";
import type { RaceId } from "@/game/frontier/races";
import { actAt } from "@/game/frontier/season";
import { specsOpen } from "@/game/frontier/specs";
import { BaseScreen, CommandScreen, FleetScreen, ProfileScreen, ReportsScreen, SpeedButtons } from "./screens";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
/** On a phone: four places (Plan 6, 5.1). A desktop has room for every screen in its menu (rail.tsx). Each holds a few screens, with a switch at the top; the first one opens by default. */
const NAV: { label: string; icon: Icon; views: [FView, string][] }[] = [
  { label: "Map", icon: I.IconGalaxy, views: [["sector", "Map"], ["command", "Overview"]] },
  { label: "Base", icon: I.IconPlanet, views: [["base", "Base"], ["realm", "Colonies"], ["research", "Research"], ["projects", "Projects"]] },
  { label: "Fleet", icon: I.IconExplore, views: [["fleet", "Fleet"], ["reports", "Reports"]] },
  { label: "People", icon: I.IconOrg, views: [["factions", "Factions"], ["profile", "You"]] },
];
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
    setState({ save: F.newFrontier(alias, home, gameNow(state.clock), undefined, race, state.ended && { n: state.ended.n, honours: state.ended.honours }), clock: state.clock });
  }} onImport={(t) => setState({ save: t.save, clock: fclockFor(t) })} />;
  return (
    <FrontierProvider save={F.advance(state.save, Math.max(state.save.stockAt, gameNow(state.clock)))} clock={state.clock}>
      <Frame />
    </FrontierProvider>
  );
}

function Start({ ended, onStart, onImport }: { ended?: Ended; onStart: (alias: string, home: string, race: RaceId) => void; onImport: (t: FTransfer) => void }) {
  const [importing, setImporting] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="auth">
      <div className={`auth-card ${importing ? "" : "wide"}`}>
        <div className="brand" style={{ padding: "0 0 22px" }}><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>frontier</span></div>
        <section className="panel" style={{ padding: 22 }}>
          {!importing ? <>
            <SeasonStart alias={ended?.alias} home={ended?.home} ended={!!ended} n={ended?.n} onStart={onStart} />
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
  const g = useFrontier(), side = useSide(), phone = usePhone();
  const Screen = SCREENS[g.view];
  const s = g.save;
  const waiting = useWaiting(), specs = specsOpen({ specs: s.specs, levels: g.levels }).length;
  const badge = (id: FView) => (id === "sector" ? waiting : id === "reports" ? s.unread.length : id === "base" ? specs : id === "research" ? (s.lab.offer ? 1 : 0) : id === "factions" ? (s.world?.unread ?? 0) + (s.world?.channel?.topic && s.world.channel.unread ? 1 : 0) : 0);
  // A place with several screens reopens the one you used last, except the map: that is home.
  const [last, setLast] = useState<Record<string, FView>>({});
  const tab = NAV.find((t) => t.views.some(([v]) => v === g.view))!;
  if (last[tab.label] !== g.view) setLast({ ...last, [tab.label]: g.view });
  const open = (t: (typeof NAV)[number]) => g.setView(t === tab || t.label === "Map" ? t.views[0][0] : last[t.label] ?? t.views[0][0]);
  const onMap = g.view === "sector";
  const nav = NAV.map((t) => {
    const n = t.views.reduce((a, [v]) => a + badge(v), 0);
    return (
      <button key={t.label} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => open(t)}>
        <t.icon />{t.label}
        {n > 0 && <span className={`badge tab-badge ${s.incoming && t.label === "Map" ? "danger" : ""}`}>{badgeCount(n)}</span>}
      </button>
    );
  });
  return (
    <div className={`shell frontier ${g.calm ? "calm" : ""}`} data-act={actAt(s, g.now).id} style={{ ["--race" as string]: PEOPLE_COLOR[s.race] }}>
      <div className="sky" aria-hidden><div className="sky-stars" /><div className="sky-stars far" /><div className="sky-glow" /></div>
      <Rail badge={badge} />
      <div className="main">
        <TopBar />
        {phone && <div className="seg pair" role="group" aria-label={tab.label}>
          {tab.views.map(([v, label]) => <button key={v} aria-pressed={g.view === v} onClick={() => g.setView(v)}>{label}{badge(v) > 0 && v !== "sector" && <span className="badge">{badgeCount(badge(v))}</span>}</button>)}
        </div>}
        <main className={`content ${onMap ? "on-map" : ""}`}>
          <Screen />
        </main>
      </div>
      {side && <Side />}
      <PlanetSheet />
      <Moments key={s.createdAt} />
      {g.briefing && !(s.ending && !s.ending.seen) && <Recap key={g.briefing.at} />}
      {s.ending && !s.ending.seen && <SeasonReport onClose={() => {}} />}
      <SyncConflict />
      {g.toast && <div role="status" className={`toast ${g.toast.tone}`} onClick={() => g.setToast(null)}>{g.toast.text}</div>}
      <nav className="tabbar" aria-label="Main">{nav}</nav>
    </div>
  );
}

function TopBar() {
  const g = useFrontier(), phone = usePhone(), side = useSide();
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
          <div className="res" key={i.l} title={phone ? i.l : undefined} tabIndex={phone ? undefined : 0}>
            <span className="l"><span className="dot" style={{ color: i.c }} /><span className="res-name">{i.l}</span></span>
            <span className="v"><span className="long">{i.n === undefined ? energy : fmt(i.n)}</span><span className="brief-n" aria-label={i.l}>{i.n === undefined ? energy : short(i.n)}</span></span>
            <span className={`r ${i.warn ? "warn" : ""}`}><span className="long">{i.r === undefined ? `${e.produced}/${e.consumed}` : `+${fmt(i.r)}/h`}</span><span className="brief-n">{i.r === undefined ? "energy" : `+${short(i.r)}/h`}</span></span>
            {!phone && <ResInfo name={i.l} stock={i.n} rate={i.r} />}
          </div>
        ))}
      </div>
      <div className="speed" role="group" aria-label="Test speed. The game is balanced for 1×." title="1× is the real pace. 10× and 60× are for testing.">
        <span className="muted mono speed-label">{g.speed === 1 ? "speed" : "test speed"}</span>
        <SpeedButtons />
      </div>
      {!phone && !side && <SideButton />}
      <div className="top-icons">
        {g.speed !== 1 && <button className="chip gold" onClick={() => g.setView("profile")} aria-label={`Test speed ${g.speed}×. Change it in Profile.`}>{g.speed}×</button>}
        <button className="icon-btn" aria-label={`Reports${g.save.unread.length ? `, ${g.save.unread.length} new` : ""}`} aria-current={g.view === "reports" ? "page" : undefined} onClick={() => g.setView("reports")}><I.IconComms />{g.save.unread.length > 0 && <span className="badge">{g.save.unread.length > 99 ? "99+" : g.save.unread.length}</span>}</button>
        <button className="icon-btn" aria-label="Profile" aria-current={g.view === "profile" ? "page" : undefined} onClick={() => g.setView("profile")}><I.IconProfile /></button>
      </div>
    </header>
  );
}

/** Under a resource on a desktop: how full its storage is, and more when you point at it. */
function ResInfo({ name, stock, rate }: { name: string; stock?: number; rate?: number }) {
  const g = useFrontier(), e = g.rates.energy;
  if (stock === undefined || rate === undefined) return (
    <div className="hud res-tip" role="tooltip"><b>{name}</b>
      <dl className="kv"><dt>Made</dt><dd>{e.produced}</dd><dt>Used</dt><dd>{e.consumed}</dd></dl>
      <span className={e.efficiency < 1 ? "gold" : "muted"}>{e.efficiency < 1 ? `Too little: your base works at ${Math.round(e.efficiency * 100)}%. Raise the Solar Array.` : "Enough for everything you have. Below zero, your base slows down."}</span>
    </div>
  );
  const flat = economyExtra(g.save).flat[name.toLowerCase() as Stock], left = hoursToFull(stock, rate, g.cap), share = Math.min(1, stock / g.cap);
  const time = left === null ? null : left > 48 ? `${Math.floor(left / 24)} days` : duration(Math.ceil(left * 60) * 60_000);
  const tone = left === 0 ? "danger-text" : left !== null && left < 8 ? "gold" : "muted";
  return (
    <>
      <span className={`res-room ${tone}`}><i><i style={{ width: `${share * 100}%` }} /></i>{left === 0 ? "full" : time && `full in ${time}`}</span>
      <div className="hud res-tip" role="tooltip"><b>{name}</b>
        <dl className="kv"><dt>In storage</dt><dd>{fmt(stock)}</dd><dt>Room for</dt><dd>{fmt(g.cap)}</dd><dt>Your base</dt><dd>+{fmt(rate - flat)}/h</dd><dt>Your colonies</dt><dd>+{fmt(flat)}/h</dd></dl>
        <span className={tone}>{left === 0 ? "Full. Whatever you make now is lost. Spend some, or raise the Storage Depot." : time ? `Full in ${time}. After that, whatever you make is lost.` : "You make none of this."}</span>
      </div>
    </>
  );
}
