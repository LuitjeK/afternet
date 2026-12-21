"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type SVGProps } from "react";
import { GameProvider, useGame, type View } from "./state";
import * as I from "./icons";
import { fmt } from "./ui";
import { PlanetArt } from "./art";
import * as L from "@/game/local";
import { badCodeMessage, clockFor, getMode, importCode, loadAll, readClipboard, type Clock, type Transfer } from "@/game/storage";
import { FrontierRoot, switchRun } from "./frontier/FShell";
import { CommandScreen } from "./screens/Command";
import { PlanetScreen } from "./screens/Planet";
import { ResearchScreen } from "./screens/Research";
import { GalaxyScreen } from "./screens/Galaxy";
import { ExploreScreen } from "./screens/Explore";
import { ArchiveScreen } from "./screens/Archive";
import { ProfileScreen } from "./screens/Profile";
import { MoreScreen } from "./screens/More";
import { CodexScreen } from "./screens/Codex";
import { DiscoveryMoment, StoryMoment } from "./story";
import { chime } from "./sound";
import { BUILDINGS, ORIGINS, type OriginId } from "@/game/config";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const NAV: { id: View; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "planet", label: "Planet", icon: I.IconPlanet },
  { id: "research", label: "Research", icon: I.IconResearch },
  { id: "galaxy", label: "Galaxy", icon: I.IconGalaxy },
  { id: "explore", label: "Exploration", icon: I.IconExplore },
  { id: "codex", label: "Codex", icon: I.IconCodex },
  { id: "archive", label: "Archive", icon: I.IconArchive },
  { id: "profile", label: "Profile", icon: I.IconProfile },
];
const TABS: { id: View; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "planet", label: "Planet", icon: I.IconPlanet },
  { id: "galaxy", label: "Map", icon: I.IconGalaxy },
  { id: "explore", label: "Explore", icon: I.IconExplore },
  { id: "more", label: "More", icon: I.IconMore },
];
const MORE: View[] = ["more", "research", "codex", "archive", "profile"];

const SCREENS: Record<View, ComponentType> = {
  command: CommandScreen, planet: PlanetScreen, research: ResearchScreen, galaxy: GalaxyScreen, explore: ExploreScreen, codex: CodexScreen,
  archive: ArchiveScreen, profile: ProfileScreen, more: MoreScreen,
};

const noop = () => () => {};

export function Shell() {
  // Render after mount: the save lives in this browser.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  if (!ready) return <Boot />;
  return getMode() === "frontier" ? <FrontierRoot /> : <Loader />;
}

function Loader() {
  const [state, setState] = useState(() => loadAll());
  if (!state.save) return <NewGame onStart={(save) => setState({ save, clock: state.clock })} onImport={(t) => setState({ save: t.save, clock: clockFor(t) })} clock={state.clock} />;
  return (
    <GameProvider save={L.advance(state.save, Math.max(state.save.stockAt, gameNow(state.clock)))} clock={state.clock}>
      <Frame />
    </GameProvider>
  );
}

const gameNow = (c: Clock) => c.gameAnchor + (Date.now() - c.realAnchor) * c.speed;

function Boot() {
  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <div className="mono muted" style={{ fontSize: 13 }}>establishing link to afternet<span className="teal">_</span></div>
    </div>
  );
}

function NewGame({ onStart, onImport, clock }: { onStart: (s: L.Save) => void; onImport: (t: Transfer) => void; clock: Clock }) {
  const [alias, setAlias] = useState("");
  const [planet, setPlanet] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [origin, setOrigin] = useState<OriginId>("colony");
  const valid = /^[A-Za-z0-9_-]{3,16}$/.test(alias);

  return (
    <main className="auth">
      <div className="auth-card">
        <div className="brand" style={{ padding: "0 0 22px" }}><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>first contact</span></div>
        <section className="panel" style={{ padding: 22 }}>
          {!importing ? (
            <form onSubmit={(e) => { e.preventDefault(); if (valid) onStart(L.newGame(alias, planet.trim(), gameNow(clock), origin)); }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Choose your alias</h1>
              <p className="muted" style={{ margin: "6px 0 6px" }}>A quiet universe of thirteen stars. One planet is yours. The rest is waiting to be found.</p>
              <label htmlFor="alias">Alias</label>
              <input id="alias" className="field mono" value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={16} autoComplete="nickname" placeholder="3–16 letters or digits" />
              <label htmlFor="planet">Name your home planet <span style={{ fontSize: 12 }}>(optional)</span></label>
              <input id="planet" className="field" value={planet} onChange={(e) => setPlanet(e.target.value)} maxLength={24} placeholder="Halcyon 3" />
              <fieldset className="origins">
                <legend>Where do you start?</legend>
                {ORIGINS.map((o) => (
                  <label key={o.id} className={`origin ${origin === o.id ? "on" : ""}`}>
                    <input type="radio" name="origin" value={o.id} checked={origin === o.id} onChange={() => setOrigin(o.id)} />
                    <PlanetArt kind={o.planetKind} id={o.id} size={44} />
                    <span><b>{o.name}</b><span className="muted">{o.blurb}</span></span>
                  </label>
                ))}
              </fieldset>
              <button className="btn primary" style={{ width: "100%", marginTop: 18 }} disabled={!valid}>Enter the universe</button>
              <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>Your game is saved in this browser. <button type="button" className="teal" style={{ background: "none", border: 0, padding: 0, textDecoration: "underline" }} onClick={() => setImporting(true)}>Load a save code</button></p>
              <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Looking for a fight? <button type="button" className="teal" style={{ background: "none", border: 0, padding: 0, textDecoration: "underline" }} onClick={() => switchRun("frontier")}>Play Frontier</button>: scan, land and defend against the Remnant.</p>
            </form>
          ) : (
            <form onSubmit={async (e) => { e.preventDefault(); const t = await importCode(code); if (t) onImport(t); else setError(badCodeMessage(code)); }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Load a save</h1>
              <p className="muted" style={{ margin: "6px 0 6px" }}>Paste the save code you copied from Profile on another device.</p>
              <label htmlFor="code">Save code</label>
              <textarea id="code" className="field mono" rows={5} value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} style={{ fontSize: 12 }} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              <button type="button" className="btn" style={{ width: "100%", marginTop: 8 }} onClick={async () => { const c = await readClipboard(); if (c) { setCode(c); setError(""); } else setError("Couldn't read the clipboard. Long-press the box and choose Paste."); }}>Paste from clipboard</button>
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
  const g = useGame();
  const Screen = SCREENS[g.view];
  const me = g.v.me;
  const inFlight = g.missions.length;

  useBuildAlerts();
  return (
    <div className="shell" data-chapter={g.v.chapter?.index ?? 5}>
      <div className="sky" aria-hidden><div className="sky-stars" /><div className="sky-stars far" /><div className="sky-glow" /></div>
      <nav className="rail" aria-label="Main">
        <div className="brand"><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>first contact</span></div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-item" aria-current={g.view === n.id ? "page" : undefined} onClick={() => g.setView(n.id)}>
            <n.icon />{n.label}
            {n.id === "explore" && inFlight > 0 && <span className="chip teal" style={{ marginLeft: "auto", padding: "0 6px" }}>{inFlight}</span>}
            {n.id === "command" && (g.v.pendingChoices.length > 0 || g.v.pendingEvent) && <span className="badge" style={{ marginLeft: "auto" }}>{g.v.pendingChoices.length + (g.v.pendingEvent ? 1 : 0)}</span>}
          </button>
        ))}
        <div className="rail-foot">
          <div className="mono" style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="dot teal" />{me.alias}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{me.title} · codex {Math.round(g.v.codexShare * 100)}%</div>
        </div>
      </nav>

      <div className="main">
        <TopBar />
        <main className="content"><Screen /></main>
      </div>

      <DiscoveryMoment />
      <StoryMoment />
      {g.toast && <div role="status" className={`toast ${g.toast.tone}`} onClick={() => g.setToast(null)}>{g.toast.text}</div>}

      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => {
          const active = t.id === "more" ? MORE.includes(g.view) : g.view === t.id;
          return (
            <button key={t.id} className="tab" aria-current={active ? "page" : undefined} onClick={() => g.setView(t.id)}>
              <t.icon />{t.label}
              {t.id === "command" && (g.v.pendingChoices.length > 0 || !!g.v.pendingEvent) && <span className="badge tab-badge">{g.v.pendingChoices.length + (g.v.pendingEvent ? 1 : 0)}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** A building that finishes lights up with a sound and a note (A3). */
function useBuildAlerts() {
  const g = useGame();
  const prev = useRef(g.levels);
  useEffect(() => {
    const before = prev.current;
    prev.current = g.levels;
    const up = BUILDINGS.filter((b) => (g.levels[b.id] ?? 0) > (before[b.id] ?? 0));
    if (up.length === 0) return;
    chime("build");
    const b = up[0];
    queueMicrotask(() => g.setToast({ text: `${b.name} reached ${b.id === "relay_beacon" ? "stage" : "level"} ${g.levels[b.id]}.`, tone: "ok" }));
  }, [g.levels]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A number that counts up smoothly, and throws a "+123" when it jumps (A3). */
function LiveNumber({ value, rate }: { value: number; rate: number }) {
  const [shown, setShown] = useState(value);
  const [pops, setPops] = useState<{ id: number; n: number }[]>([]);
  const last = useRef(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const jump = value - last.current;
    last.current = value;
    // A gain much bigger than a few seconds of production is a reward: show it.
    if (jump > Math.max(20, rate / 600)) {
      const id = Date.now() + Math.random();
      setPops((p) => [...p.slice(-2), { id, n: jump }]);
      setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1600);
    }
    const from = shownRef.current, to = value, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      shownRef.current = from + (to - from) * (1 - (1 - k) ** 3);
      setShown(shownRef.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="v live">
      {fmt(shown)}
      {pops.map((p) => <span key={p.id} className="pop">+{fmt(p.n)}</span>)}
    </span>
  );
}

const SPEEDS = [1, 10, 60];

function TopBar() {
  const g = useGame();
  const e = g.rates.energy;
  const balance = e.produced - e.consumed;
  const items = [
    { l: "Metals", n: g.stock.metals, rate: g.rates.metals, r: `+${fmt(g.rates.metals)}/h`, c: "#b9c3cf" },
    { l: "Minerals", n: g.stock.minerals, rate: g.rates.minerals, r: `+${fmt(g.rates.minerals)}/h`, c: "var(--blue)" },
    { l: "Energy", v: `${balance >= 0 ? "+" : ""}${balance}`, r: `${e.produced}/${e.consumed}`, c: "var(--teal)", warn: balance < 0 },
    { l: "Data", n: g.stock.data, rate: g.rates.data, r: `+${fmt(g.rates.data)}/h`, c: "var(--gold)" },
  ];
  return (
    <header className="topbar">
      <div className="res-strip">
        {items.map((i) => (
          <div className="res" key={i.l} title={i.l}>
            <span className="l"><span className="dot" style={{ color: i.c }} />{i.l}</span>
            {i.n !== undefined ? <LiveNumber value={i.n} rate={(i.rate ?? 0) * g.speed} /> : <span className="v">{i.v}</span>}
            <span className={`r ${i.warn ? "warn" : ""}`}>{i.r}</span>
          </div>
        ))}
      </div>
      <div className="speed" role="group" aria-label="Game speed">
        {SPEEDS.map((s) => (
          <button key={s} className={`btn sm ${g.speed === s ? "primary" : ""}`} aria-pressed={g.speed === s} onClick={() => g.setSpeed(s)}>{s}×</button>
        ))}
      </div>
    </header>
  );
}
