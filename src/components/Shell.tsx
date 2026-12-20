"use client";

import { useSyncExternalStore, type ComponentType, type SVGProps } from "react";
import { GameProvider, useGame, type View } from "./state";
import * as I from "./icons";
import { fmt } from "./ui";
import { PLAYER } from "@/game/mock";
import { CommandScreen } from "./screens/Command";
import { PlanetScreen } from "./screens/Planet";
import { ResearchScreen } from "./screens/Research";
import { GalaxyScreen } from "./screens/Galaxy";
import { ExploreScreen } from "./screens/Explore";
import { CommsScreen, ChatPanel } from "./screens/Comms";
import { ArchiveScreen } from "./screens/Archive";
import { ProfileScreen } from "./screens/Profile";
import { OrgScreen } from "./screens/Org";
import { MoreScreen } from "./screens/More";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const NAV: { id: View; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "planet", label: "Planet", icon: I.IconPlanet },
  { id: "research", label: "Research", icon: I.IconResearch },
  { id: "galaxy", label: "Galaxy", icon: I.IconGalaxy },
  { id: "explore", label: "Exploration", icon: I.IconExplore },
  { id: "comms", label: "Comms", icon: I.IconComms },
  { id: "archive", label: "Archive", icon: I.IconArchive },
  { id: "org", label: "Organization", icon: I.IconOrg },
  { id: "profile", label: "Profile", icon: I.IconProfile },
];
const TABS: { id: View; label: string; icon: Icon }[] = [
  { id: "command", label: "Command", icon: I.IconCommand },
  { id: "planet", label: "Planet", icon: I.IconPlanet },
  { id: "galaxy", label: "Map", icon: I.IconGalaxy },
  { id: "comms", label: "Comms", icon: I.IconComms },
  { id: "more", label: "More", icon: I.IconMore },
];
const MORE: View[] = ["more", "research", "explore", "archive", "org", "profile"];

const SCREENS: Record<View, ComponentType> = {
  command: CommandScreen, planet: PlanetScreen, research: ResearchScreen, galaxy: GalaxyScreen, explore: ExploreScreen,
  comms: CommsScreen, archive: ArchiveScreen, profile: ProfileScreen, org: OrgScreen, more: MoreScreen,
};

export function Shell() {
  // Render after mount: all timers are relative to the viewer's clock.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  if (!ready) return <Boot />;
  return (
    <GameProvider>
      <Frame />
    </GameProvider>
  );
}

const noop = () => () => {};

function Boot() {
  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <div className="mono muted" style={{ fontSize: 13 }}>establishing link to afternet<span className="teal">_</span></div>
    </div>
  );
}

function Frame() {
  const g = useGame();
  const Screen = SCREENS[g.view];
  const dock = g.view !== "comms";
  const unread = 2;
  const missionsDue = g.missions.filter((m) => m.endsAt > g.now).length;

  return (
    <div className={`shell ${dock ? "with-dock" : ""}`}>
      <nav className="rail" aria-label="Main">
        <div className="brand"><b>AFTERNET</b><span>first contact</span></div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-item" aria-current={g.view === n.id ? "page" : undefined} onClick={() => g.setView(n.id)}>
            <n.icon />{n.label}
            {n.id === "comms" && <span className="badge">{unread}</span>}
            {n.id === "explore" && missionsDue > 0 && <span className="chip teal" style={{ marginLeft: "auto", padding: "0 6px" }}>{missionsDue}</span>}
          </button>
        ))}
        <div className="rail-foot">
          <div className="mono" style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="dot teal" />{PLAYER.alias}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>[{PLAYER.org.tag}] · {PLAYER.title} · rep {PLAYER.reputation}</div>
        </div>
      </nav>

      <div className="main">
        <TopBar />
        <main className="content"><Screen /></main>
      </div>

      {dock && (
        <aside className="dock" aria-label="Comms">
          <ChatPanel compact />
        </aside>
      )}

      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => {
          const active = t.id === "more" ? MORE.includes(g.view) : g.view === t.id;
          return (
            <button key={t.id} className="tab" aria-current={active ? "page" : undefined} onClick={() => g.setView(t.id)}>
              <t.icon />{t.label}
              {t.id === "comms" && <span className="badge">{unread}</span>}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function TopBar() {
  const g = useGame();
  const e = g.rates.energy;
  const balance = e.produced - e.consumed;
  const items = [
    { l: "Metals", v: fmt(g.stock.metals), r: `+${fmt(g.rates.metals)}/h`, c: "#b9c3cf" },
    { l: "Minerals", v: fmt(g.stock.minerals), r: `+${fmt(g.rates.minerals)}/h`, c: "var(--blue)" },
    { l: "Energy", v: `${balance >= 0 ? "+" : ""}${balance}`, r: `${e.produced}/${e.consumed}`, c: "var(--teal)", warn: balance < 0 },
    { l: "Data", v: fmt(g.stock.data), r: `+${fmt(g.rates.data)}/h`, c: "var(--gold)" },
  ];
  const t = new Date(g.now);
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
      <div className="top-meta">
        cap {fmt(g.cap)} · uct {t.toISOString().slice(11, 19)}
      </div>
    </header>
  );
}
