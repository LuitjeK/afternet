"use client";

// The season on screen: the calendar with its four acts, and the start of a new one (Plan 5, 2.1 and 4.1 to 4.3).

import { useState } from "react";
import { SEASON_DAYS, ACTS, actAt, actStart, dayNumber, dayOf, seasonEnd } from "@/game/frontier/season";
import { RACES, raceDef, type RaceId } from "@/game/frontier/races";
import { ARM, armName } from "@/game/frontier/sector";
import { factionDef, type FactionId } from "@/game/frontier/factions";
import { duration, Panel } from "../ui";
import { Emblem, ShipArt } from "./ships";
import { useFrontier } from "./state";

const plural = (id: FactionId, verb: string) => `The ${factionDef(id).name.replace(/^The /, "")} ${verb}${id === "clans" ? "" : "s"}`;
/** Days and hours, for things that are far away. */
const longTime = (ms: number) => { const h = Math.max(0, Math.ceil(ms / 3_600_000)); return h >= 48 ? `${Math.floor(h / 24)} days` : ms < 3_600_000 ? duration(ms) : `${h} h`; };

export function SeasonPanel() {
  const { save: s, now } = useFrontier();
  const act = actAt(s, now), next = ACTS[act.id], day = dayOf(s, now), over = now >= seasonEnd(s);
  if (s.ending) return null;
  return (
    <Panel fold="season" open className="season" title={<>Act {act.id}: {act.name}</>} meta={`day ${dayNumber(s, now)} of ${SEASON_DAYS}`}
      brief={<Acts day={day} />}>
      <Acts day={day} />
      <p style={{ margin: "12px 0 4px", fontSize: 14 }}>{act.you}</p>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{act.they}</p>
      <p className="muted" style={{ margin: "8px 0 0", fontSize: 12 }}>{over ? "The 28 days are over." : next ? `${next.name} begins in ${longTime(actStart(s, next.id) - now)}.` : `The season ends in ${longTime(seasonEnd(s) - now)}.`}</p>
    </Panel>
  );
}

function Acts({ day }: { day: number }) {
  return (
    <div className="acts" aria-hidden>
      {ACTS.map((a, i) => {
        const to = ACTS[i + 1]?.from ?? SEASON_DAYS, done = Math.max(0, Math.min(1, (day - a.from) / (to - a.from)));
        return <span key={a.id} style={{ flex: to - a.from }} className={done > 0 && done < 1 ? "now" : ""}><i><b style={{ width: `${done * 100}%` }} /></i><em>{a.name}</em></span>;
      })}
    </div>
  );
}

export function RacePicker({ value, onChange }: { value: RaceId | null; onChange: (r: RaceId) => void }) {
  return (
    <div className="races" role="radiogroup" aria-label="Your people">
      {RACES.map((r) => (
        <button key={r.id} type="button" role="radio" aria-checked={value === r.id} className={`role-opt ${value === r.id ? "on" : ""}`} style={{ ["--race" as string]: r.color }} onClick={() => onChange(r.id)}>
          <b className="race-h" style={{ color: r.color }}><Emblem people={r.id} size={30} /><span>{r.name}</span><ShipArt unit="escort" people={r.id} size={34} /><ShipArt unit="striker" people={r.id} size={40} /></b>
          <span className="muted">{r.who}</span>
          <span><span className="teal">Gift: </span>{r.gift}</span>
          <span><span className="gold">Price: </span>{r.price}</span>
          <span className="muted">{plural(r.friend, "trust")} you from the start, {plural(r.foe, "distrust").replace(/^The/, "the")} you.</span>
        </button>
      ))}
    </div>
  );
}

/** One line about your people, on Profile. */
export function RaceCard() {
  const r = raceDef(useFrontier().save.race);
  return (
    <Panel title={<span className="race-h" style={{ color: r.color }}><Emblem people={r.id} />{r.name}</span>}>
      <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>{r.who}</p>
      <p style={{ margin: "0 0 4px", fontSize: 13 }}><span className="teal">Gift: </span>{r.gift}</p>
      <p style={{ margin: 0, fontSize: 13 }}><span className="gold">Price: </span>{r.price}</p>
    </Panel>
  );
}

/** Start of a season. */
export function SeasonStart({ alias: was = "", home: base = "", ended, n = 1, onStart }: { alias?: string; home?: string; ended?: boolean; /** which season this will be */ n?: number; onStart: (alias: string, home: string, race: RaceId) => void }) {
  const [alias, setAlias] = useState(was);
  const [home, setHome] = useState(base);
  const [race, setRace] = useState<RaceId | null>(null);
  const valid = /^[A-Za-z0-9_-]{3,16}$/.test(alias);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (valid && race) onStart(alias, home.trim(), race); }}>
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{n > 1 ? `Season ${n}` : "A new season"}</h1>
      {ended && <p className="gold" style={{ margin: "8px 0 0", fontSize: 14 }}>Your earlier season has ended: the rules of the Remnant changed too much. It now has three plans at once, a front that moves, and raids you can catch on their way.</p>}
      <p className="muted" style={{ margin: "8px 0 6px" }}>{SEASON_DAYS} days in {armName((n - 1) * ARM)}, in four acts. It belongs to the Remnant: the explorers who came before you, and stayed. A few visits a day is enough, and the calendar runs on while you are away.</p>
      <div className="start-names">
        <span><label htmlFor="falias">Commander alias</label><input id="falias" className="field mono" value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={16} placeholder="3–16 letters or digits" /></span>
        <span><label htmlFor="fhome">Name your base (optional)</label><input id="fhome" className="field" value={home} onChange={(e) => setHome(e.target.value)} maxLength={24} placeholder="Hearth I" /></span>
      </div>
      <h2 style={{ fontSize: 14, margin: "18px 0 8px" }}>Who are your people?</h2>
      <RacePicker value={race} onChange={setRace} />
      <button className="btn primary" style={{ width: "100%", marginTop: 14 }} disabled={!valid || !race}>{!race ? "Choose your people" : !valid ? "Enter an alias" : `Lead the ${raceDef(race).name}`}</button>
    </form>
  );
}
