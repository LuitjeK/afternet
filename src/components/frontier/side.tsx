"use client";

// The fixed column on the right of a desktop: your mission, what waits for an answer and what is coming, on every screen.
// Without room for it, a button in the top bar opens the same as a panel.

import { useState } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "./planet";
import { MissionCard, StorySoFar } from "./mission";
import { Threat, Timeline, useItems, useWaiting } from "./mapscreen";
import { useFrontier, type FView } from "./state";

type Open = { key: string; view: FView; seek: unknown } | null;

function useCards() {
  const g = useFrontier(), items = useItems();
  const [open, setOpen] = useState<Open>(null);
  // A panel belongs to the screen it was opened on, and makes way when a "Needs" label in it leads somewhere.
  const key = open?.view === g.view && open.seek === g.seek ? open.key : null, item = items.find((i) => i.key === key);
  const show = (k: string) => { g.setTarget(null); setOpen({ key: k, view: g.view, seek: g.seek }); };
  const close = () => setOpen(null);
  const sheet = item?.card ? <Sheet title={item.text} onClose={close}><div className="sheet-cards">{item.card}</div></Sheet>
    : key === "story" ? <Sheet title="The story so far" onClose={close}><StorySoFar /></Sheet> : null;
  return { items, show, sheet };
}

function Content({ items, show }: Pick<ReturnType<typeof useCards>, "items" | "show">) {
  const g = useFrontier();
  return (
    <>
      <Threat />
      <MissionCard onEvent={() => g.save.world?.event && show("event")} onPick={(n) => { g.setView("sector"); g.setSystem(n); }} onStory={() => show("story")} />
      {items.length > 0 && <section>
        <h2>Waiting for you <span>{items.length}</span></h2>
        <div className="waiting">{items.map((i) => <button key={i.key} className={`hud wait-${i.tone}`} onClick={() => (i.card ? show(i.key) : i.go?.())}><span className="grow">{i.text}</span><span aria-hidden>›</span></button>)}</div>
      </section>}
      <section>
        <h2>What is coming</h2>
        <Timeline max={10} list />
      </section>
    </>
  );
}

export function Side() {
  const { items, show, sheet } = useCards();
  return <>{sheet}<aside className="side" aria-label="Mission and what is coming"><Content items={items} show={show} /></aside></>;
}

export function SideButton() {
  const g = useFrontier(), waiting = useWaiting(), { items, show, sheet } = useCards();
  const [at, setAt] = useState<FView | null>(null);
  // The map still has all of this on it.
  if (g.view === "sector") return null;
  return (
    <>
      <button className="btn sm" aria-expanded={at === g.view} onClick={() => { g.setTarget(null); setAt(at === g.view ? null : g.view); }}>Mission{waiting > 0 && <span className="badge">{waiting}</span>}</button>
      {/* The top bar blurs what is behind it, so a panel inside it would stay inside it. */}
      {(sheet || at === g.view) && createPortal(sheet ?? (!g.target && <Sheet title="Mission and what is coming" onClose={() => setAt(null)}><div className="side-body"><Content items={items} show={show} /></div></Sheet>), document.querySelector(".shell")!)}
    </>
  );
}
