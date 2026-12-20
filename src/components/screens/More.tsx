"use client";

import { useGame, type View } from "../state";
import { PageHead } from "../ui";
import * as I from "../icons";

const ITEMS: { id: View; label: string; sub: string; icon: typeof I.IconCommand }[] = [
  { id: "explore", label: "Exploration", sub: "Probes, missions, reports", icon: I.IconExplore },
  { id: "research", label: "Research", sub: "Technology projects", icon: I.IconResearch },
  { id: "archive", label: "Archive", sub: "Universe log and your journal", icon: I.IconArchive },
  { id: "org", label: "Organization", sub: "Verdant Relay [VRD]", icon: I.IconOrg },
  { id: "profile", label: "Profile", sub: "Reputation and discoveries", icon: I.IconProfile },
];

export function MoreScreen() {
  const g = useGame();
  return (
    <>
      <PageHead path="more" title="More" />
      <div className="panel" style={{ padding: 6 }}>
        {ITEMS.map((i) => (
          <button key={i.id} className="nav-item" style={{ padding: "14px 12px" }} onClick={() => g.setView(i.id)}>
            <i.icon />
            <span style={{ display: "flex", flexDirection: "column" }}><span style={{ color: "var(--ink)" }}>{i.label}</span><span style={{ fontSize: 12 }}>{i.sub}</span></span>
          </button>
        ))}
      </div>
    </>
  );
}
