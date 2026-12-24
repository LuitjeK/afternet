"use client";

// The main screen (Plan 6, 5.1): the map fills it, and around it lies what you need: your mission, what waits for an
// answer, the system you picked, and what is coming.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ownsSystem, nameOfSystem } from "@/game/frontier/colonies";
import { SYSTEM_BONUS } from "@/game/frontier/config";
import * as F from "@/game/frontier/engine";
import { voiceName } from "@/game/frontier/channel";
import { eventDef } from "@/game/frontier/events";
import { siegeBlocked } from "@/game/frontier/finale";
import { viewSystems, type SystemView } from "@/game/frontier/map";
import { missionNow } from "@/game/frontier/missions";
import { SEASON_DAYS, dayNumber } from "@/game/frontier/season";
import { armName, planetAt } from "@/game/frontier/sector";
import { specsOpen } from "@/game/frontier/specs";
import { coming, type Coming } from "@/game/frontier/timeline";
import { IconChevron, IconClose } from "../icons";
import { Explore, FindCard } from "./command";
import { FIND_TITLE, HINT, findHere, findOf, signals } from "@/game/frontier/finds";
import { duration, usePhone, useSide } from "../ui";
import { OfferCard } from "./lab";
import { Key, PlanetRows, SectorMap, layoutFor } from "./map";
import { Newspaper } from "./paper";
import { newsUnread } from "@/game/frontier/news";
import { MissionCard, StorySoFar } from "./mission";
import { PathCard } from "./path";
import { Sheet } from "./planet";
import { openOffer } from "./lesson";
import { Incoming, LandingCard, PleaCard, ReinforceCard, pleading } from "./screens";
import { useFrontier } from "./state";
import { SiegePanel } from "./war";
import { EventCard, NewMessage, PlanCard } from "./world";
import { LeviathanCard, OmenCard } from "./sky";
import { rivalDef } from "@/game/frontier/rivals";
import { leviathanOf } from "@/game/frontier/leviathan";
import { SECRETS, secretsOf } from "@/game/frontier/secrets";

export interface Item { key: string; text: string; tone: "danger" | "gold" | "calm"; /** opens over the map */ card?: ReactNode; go?: () => void }

/** Everything that waits for you, the most urgent first. */
export function useItems(): Item[] {
  const g = useFrontier(), s = g.save, now = g.now, out: Item[] = [];
  if (s.ending) out.push({ key: "ending", text: "The season is over", tone: "gold", go: () => g.setView("command") });
  if (s.incoming) out.push({ key: "raid", text: `${s.incoming.rival ? `${rivalDef(s.incoming.rival).short} comes for` : "Raid on"} ${s.incoming.target ? planetAt(s.seed, s.incoming.target)?.name : s.homeName} in ${duration(s.incoming.arrivesAt - now)}`, tone: "danger", card: <Incoming /> });
  for (const f of s.fleets) {
    if (pleading(f)) out.push({ key: `${f.id}p`, text: `${f.coord} asks for time`, tone: "gold", card: <PleaCard f={f} /> });
    if (f.phase === "out" && f.reinforce?.seen && !f.reinforce.answer) out.push({ key: f.id, text: `Reinforcements at ${f.coord}`, tone: "danger", card: <ReinforceCard f={f} /> });
    if (f.phase === "landed") out.push({ key: f.id, text: `Fleet on ${planetAt(s.seed, f.coord)?.name} ${f.waitClaim ? (F.claimWaitsFor(s) === "slot" ? "waits for a free colony slot" : "waits until you can pay for the claim") : "waits for orders"}`, tone: "gold", card: <LandingCard f={f} /> });
    if (f.phase === "exploring") out.push({ key: f.id, text: FIND_TITLE[findOf(s, f)], tone: "gold", card: <FindCard f={f} /> });
  }
  if (!siegeBlocked({ ...s, levels: g.levels }, now)) out.push({ key: "siege", text: "The Bastion can be attacked", tone: "gold", card: <SiegePanel /> });
  if (s.world?.event) out.push({ key: "event", text: eventDef(s.world.event.key).title, tone: "gold", card: <EventCard /> });
  if (s.lab.offer) out.push({ key: "offer", text: "Choose a breakthrough", tone: "gold", card: <OfferCard /> });
  if (F.pathOpen(s)) out.push({ key: "path", text: "Choose your commander path", tone: "gold", card: <PathCard /> });
  if (specsOpen({ specs: s.specs, levels: g.levels }).length) out.push({ key: "spec", text: "A level 5 building can specialise", tone: "gold", go: () => g.setView("base") });
  const plans = s.world?.plans ?? [], block = s.world?.blockade;
  if (plans.length || block) out.push({ key: "plan", text: [block && `${nameOfSystem(s, block.system)} is cut off`, plans.length > 0 && `${plans.length} ${plans.length === 1 ? "threat" : "threats"}, the first in ${duration(Math.min(...plans.map((p) => p.until)) - now)}`].filter(Boolean).join(". "), tone: "danger", card: <PlanCard /> });
  if (s.world?.unread) out.push({ key: "message", text: s.world.unread === 1 ? "A message for you" : `${s.world.unread} messages for you`, tone: "calm", card: s.world.unread === 1 ? <NewMessage /> : undefined, go: s.world.unread > 1 ? () => g.setView("factions") : undefined });
  const omen = secretsOf(s).filter((x) => x.stage > 0 && x.stage < 4).at(-1), beast = leviathanOf(s);
  if (omen) out.push({ key: "omen", text: omen.stage === 1 ? "An omen" : SECRETS[omen.id].name, tone: "calm", card: <OmenCard /> });
  if (beast && !s.ending) out.push({ key: "leviathan", text: beast.here ? "The Leviathan is resting" : "The Leviathan is moving", tone: "calm", card: <LeviathanCard /> });
  if (s.world?.channel?.unread && s.world.channel.topic) out.push({ key: "channel", text: `${voiceName(s, s.world.channel.topic.who)} on the open channel`, tone: "calm", go: () => g.setView("factions") });
  const open = s.reports.filter((r) => openOffer(r, now));
  if (open.length) out.push({ key: "lesson", text: open.length === 1 ? `Something to take along: ${open[0].title}` : `${open.length} fights with something to take along`, tone: "calm", go: () => g.setView("reports") });
  if (newsUnread(s, now)) out.push({ key: "news", text: "The morning paper", tone: "calm", card: <Newspaper fold /> });
  return out;
}
/** For the badge on the menu. */
export const useWaiting = () => useItems().filter((i) => i.tone !== "calm").length;

export function Threat() {
  const g = useFrontier(), limit = F.heatLimit(g.save), heat = F.heatNow(g.save, g.now), n = Math.min(limit, Math.floor(heat));
  return (
    <button className="hud threat-chip" onClick={() => g.setView("command")} aria-label={`Day ${dayNumber(g.save, g.now)} of ${SEASON_DAYS}. Threat ${n} of ${limit}. At ${limit} they send a raid.`}>
      <span>Day {dayNumber(g.save, g.now)}<span className="muted"> of {SEASON_DAYS}</span></span>
      <span className="pips"><span className="muted">Threat</span>{Array.from({ length: limit }, (_, i) => <i key={i} className={i < n ? "on" : ""} />)}</span>
    </button>
  );
}

const TONE: Record<Coming["kind"], string> = { threat: "#ff8e7a", fleet: "#ffcb85", scan: "#9cc0ff", work: "#8fd9c8", season: "#c9b8ff" };
export function Timeline({ max, list: tall }: { max: number; /** under each other, for the side column */ list?: boolean }) {
  const g = useFrontier(), list = coming(g.save, g.now).slice(0, max);
  return (
    <div className={tall ? "agenda" : "hud timeline"} role="group" aria-label="What is coming">
      {list.map((x) => (
        <button key={x.id} onClick={() => (x.coord ? g.setTarget(x.coord) : x.view && g.setView(x.view))} style={{ ["--tone" as string]: TONE[x.kind] }}>
          <i aria-hidden /><span>{x.text}</span><b className="mono">{x.at - g.now > 72 * 3_600_000 ? `${Math.floor((x.at - g.now) / 86_400_000)} days` : duration(x.at - g.now)}</b>
        </button>
      ))}
    </div>
  );
}

const systemTitle = (s: F.FSave, v: SystemView) => (v.sight === "open" ? nameOfSystem(s, v.n) : "Unknown signal");
function SystemCard({ v, onClose, onSignal }: { v: SystemView; onClose: () => void; onSignal: () => void }) {
  const s = useFrontier().save, owned = ownsSystem(s, v.n), signal = signals(s).includes(v.n), going = s.fleets.some((f) => f.find === v.n && f.phase === "out");
  return (
    <section className="hud system-card" aria-label={systemTitle(s, v)}>
      <header><h2>{systemTitle(s, v)} <span className="muted mono">7:{v.n}</span></h2><button className="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button></header>
      <div className="system-body">
        {signal && <div className="signal"><b>{findHere(s, v.n) === "rogue" ? "A dark world" : "A strange signal"}</b><span>{HINT[findHere(s, v.n)]}</span>{going ? <span className="teal">Your fleet is on its way.</span> : <button className="btn sm" onClick={onSignal}>Send somebody to look</button>}</div>}
        <PlanetRows v={v} />
        <p className={owned ? "teal" : "muted"} style={{ fontSize: 12, margin: "10px 0 0" }}>{v.sight !== "open" ? "Scan one of these signals and you see the whole system. A fleet can also just go and look." : <>{owned ? "Yours: " : "Hold every planet here: "}{SYSTEM_BONUS[v.n].replace(/^\w/, (c) => c.toLowerCase())}.</>}</p>
      </div>
    </section>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current!;
    const o = new ResizeObserver(() => set({ w: el.clientWidth, h: el.clientHeight }));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

/** How far an open panel reaches past the side column, over the map. */
const SHEET_OVER_MAP = 114;
export function SectorScreen() {
  const g = useFrontier(), s = g.save, phone = usePhone(), side = useSide();
  const [box, { w, h }] = useSize();
  const { system: picked, setSystem: setPicked } = g;
  const [open, setOpen] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const items = useItems(), systems = viewSystems(s), v = picked && systems[picked - 1].sight !== "dark" ? systems[picked - 1] : null;
  const card = items.find((i) => i.key === open)?.card, mission = missionNow(s);
  const m = useMemo(() => layoutFor(w, h, phone, phone ? { l: 74, r: 74, t: 150, b: 196 } : side ? { l: 100, r: 100, t: 110, b: 100 } : { l: w > 780 ? 400 : 110, r: 120, t: 120, b: 190 }), [w, h, phone, side]);
  // Whatever lies under an open panel slides into view.
  const cover = phone ? 0 : g.target ? (side ? SHEET_OVER_MAP : 430) : v ? 340 : 0;
  const slide = cover && picked ? Math.min(0, w - cover - 130 * m.k - m.at[picked][0]) : 0;
  const pick = useCallback((n: number) => { setPicked(n); setOpen(null); }, [setPicked]);
  const show = (i: Item) => (i.card ? setOpen(i.key) : i.go?.());
  const event = () => (s.world?.event ? setOpen("event") : undefined);
  const full = <MissionCard onEvent={event} onPick={pick} onStory={() => setOpen("story")} />;
  return (
    <div ref={box} className={`mapfull ${phone ? "small" : ""} ${side && g.target ? "sheet-open" : ""}`}>
      <h1 className="sr-only">Map of {armName(s.seed)}</h1>
      {w > 0 && <div className="map-slide" style={{ transform: `translateX(${slide}px)` }}><SectorMap m={m} systems={systems} picked={v ? picked : null} onPick={pick} onScout={event} onBeast={() => { setPicked(null); g.setTarget(null); setOpen("leviathan"); }} /></div>}
      {!side && <div className="map-left">
        {phone ? (
          <div className="hud mission-pill">
            <button aria-expanded={wide} onClick={() => setWide(!wide)}><span className="grow"><span className="eyebrow">Your mission</span><b>{mission?.title ?? "The story is told"}</b>{!wide && mission && <span className="muted next">{mission.steps.find((x) => !x.done(s))?.text}</span>}</span><IconChevron className={wide ? "up" : ""} /></button>
            {wide && full}
          </div>
        ) : <div className="hud">{full}</div>}
        {items.length > 0 && !wide && <div className="waiting">{items.slice(0, phone ? 12 : 6).map((i) => <button key={i.key} className={`hud wait-${i.tone}`} onClick={() => show(i)}><span className="grow">{i.text}</span><span aria-hidden>›</span></button>)}{!phone && items.length > 6 && <button className="hud wait-calm" onClick={() => g.setView("command")}><span className="grow">{items.length - 6} more</span><span aria-hidden>›</span></button>}</div>}
      </div>}
      {!(phone && wide) && <div className="map-right">{!side && <Threat />}<button className="hud list-btn" onClick={() => setOpen("list")}>List</button></div>}
      {v ? <SystemCard v={v} onClose={() => setPicked(null)} onSignal={() => { g.setTarget(null); setOpen("signal"); }} /> : null}
      {!side && !(phone && v) && <Timeline max={phone ? 6 : 8} />}
      {card && <Sheet title={items.find((i) => i.key === open)!.text} onClose={() => setOpen(null)}><div className="sheet-cards">{card}</div></Sheet>}
      {open === "signal" && v && <Sheet title={`A strange signal near ${systemTitle(s, v)}`} onClose={() => setOpen(null)}><Explore system={v.n} onDone={() => setOpen(null)} /></Sheet>}
      {open === "story" && <Sheet title="The story so far" onClose={() => setOpen(null)}><StorySoFar /></Sheet>}
      {open === "list" && !g.target && <Sheet title={armName(s.seed)} onClose={() => setOpen(null)}><Key systems={systems} />{systems.filter((x) => x.sight !== "dark").map((x) => <div key={x.n}><h3 className="sub-h">{systemTitle(s, x)} <span className="mono">7:{x.n}</span></h3><PlanetRows v={x} /></div>)}</Sheet>}
    </div>
  );
}
