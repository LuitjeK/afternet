"use client";

import { useSyncExternalStore } from "react";
import { forgetFirstContact } from "@/game/storage";
import { FrontierRoot } from "./frontier/FShell";

const never = () => () => {};
let cleaned = false;

/** Renders after mount: the save lives in this browser. */
export function Shell() {
  const ready = useSyncExternalStore(never, () => {
    if (!cleaned) { cleaned = true; forgetFirstContact(); }
    return true;
  }, () => false);
  if (ready) return <FrontierRoot />;
  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <div className="mono muted" style={{ fontSize: 13 }}>establishing link to afternet<span className="teal">_</span></div>
    </div>
  );
}
