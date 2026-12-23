"use client";

// The menu on a desktop: every screen under each other, in four groups, with how things stand there. A phone has the tab bar (FShell.tsx).

import type { ReactNode } from "react";
import { MAX_COLONIES } from "@/game/frontier/config";
import { MAX_BREAKTHROUGHS } from "@/game/frontier/breakthroughs";
import * as F from "@/game/frontier/engine";
import { SEASON_DAYS, actAt, dayNumber } from "@/game/frontier/season";
import * as I from "../icons";
import { badgeCount, duration } from "../ui";
import { Emblem } from "./ships";
import { useFrontier, type FView } from "./state";

const GROUPS: { title: string; items: [FView, string, typeof I.IconGalaxy][] }[] = [
  { title: "Sector", items: [["sector", "Map", I.IconGalaxy], ["command", "Overview", I.IconCommand]] },
  { title: "Realm", items: [["base", "Base", I.IconPlanet], ["realm", "Colonies", I.IconOrg], ["research", "Research", I.IconResearch], ["projects", "Projects", I.IconGate]] },
  { title: "Fleet", items: [["fleet", "Fleets", I.IconExplore], ["reports", "Reports", I.IconComms]] },
  { title: "People", items: [["factions", "Factions", I.IconSignal], ["profile", "Profile", I.IconProfile]] },
];

/** One short line per screen: gold where something stands still or waits for you, red where you are losing. */
function useStatus(): Partial<Record<FView, ReactNode>> {
  const g = useFrontier(), s = g.save, left = (at: number) => duration(at - g.now);
  const building = g.queue("building")[0], study = s.lab.study;
  const held = Object.values(s.colonies), lost = held.filter((c) => c.occupier).length;
  const running = s.war?.projects.filter((p) => p.until).length ?? 0, out = s.fleets.filter((f) => f.phase !== "home").length;
  return {
    sector: s.incoming ? <span className="danger-text">Raid in {left(s.incoming.arrivesAt)}</span> : "No raid on its way",
    command: `Day ${dayNumber(s, g.now)} of ${SEASON_DAYS}`,
    base: building ? `Building, ${left(building.finishesAt)}` : <span className="gold">Nothing being built</span>,
    realm: <>{held.length} of {MAX_COLONIES}{lost > 0 && <span className="danger-text">, {lost} occupied</span>}</>,
    research: s.lab.offer ? <span className="gold">Choose a breakthrough</span> : study ? `Study, ${left(study.finishesAt)}` : s.lab.mine.length >= MAX_BREAKTHROUGHS ? "All studies done" : <span className="gold">The lab is idle</span>,
    projects: running ? `${running} running` : "None running",
    fleet: `${F.shipCount(s.ships)} ships home, ${out} out`,
    reports: s.unread.length ? `${s.unread.length} new` : "Nothing new",
    factions: s.world?.unread ? `${s.world.unread} new message${s.world.unread === 1 ? "" : "s"}` : "No new messages",
  };
}

export function Rail({ badge }: { badge: (v: FView) => number }) {
  const g = useFrontier(), s = g.save, status = useStatus();
  return (
    <nav className="rail" aria-label="Main">
      <div className="brand"><img className="brand-mark" src="./icon.svg" alt="" /><b>AFTERNET</b><span>frontier</span></div>
      {GROUPS.map(({ title, items }) => (
        <div key={title} className="rail-group" role="group" aria-label={title}>
          <h2>{title}</h2>
          {items.map(([id, label, Icon]) => (
            <button key={id} className="nav-item" aria-current={g.view === id ? "page" : undefined} onClick={() => g.setView(id)}>
              <Icon /><span className="nav-text">{label}{status[id] && <small>{status[id]}</small>}</span>
              {badge(id) > 0 && <span className={`badge ${id === "sector" && s.incoming ? "danger" : ""}`}>{badgeCount(badge(id))}</span>}
            </button>
          ))}
        </div>
      ))}
      <div className="rail-foot">
        <div className="mono rail-name"><Emblem people={s.race} size={20} />{s.alias}</div>
        <div className="muted">Act {actAt(s, g.now).id}: {actAt(s, g.now).name}</div>
      </div>
    </nav>
  );
}
