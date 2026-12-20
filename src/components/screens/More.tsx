"use client";

import { useGame, type View } from "../state";
import { PageHead } from "../ui";
import * as I from "../icons";

export function MoreScreen() {
  const g = useGame();
  const items: { id: View; label: string; sub: string; icon: typeof I.IconCommand }[] = [
    { id: "research", label: "Research", sub: "Technology projects", icon: I.IconResearch },
    { id: "codex", label: "Codex", sub: "Every discovery, found or not", icon: I.IconCodex },
    { id: "archive", label: "Archive", sub: "Universe log and traces of others", icon: I.IconArchive },
    { id: "profile", label: "Profile", sub: "Progress, save code", icon: I.IconProfile },
  ];
  return (
    <>
      <PageHead path="more" title="More" />
      <div className="panel" style={{ padding: 6 }}>
        {items.map((i) => (
          <button key={i.id} className="nav-item" style={{ padding: "14px 12px" }} onClick={() => g.setView(i.id)}>
            <i.icon />
            <span style={{ display: "flex", flexDirection: "column" }}><span style={{ color: "var(--ink)" }}>{i.label}</span><span style={{ fontSize: 12 }}>{i.sub}</span></span>
          </button>
        ))}
      </div>
    </>
  );
}
