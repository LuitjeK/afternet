"use client";

// Story UI: the discovery moment (1.2), discovery choices (2.1), events with a choice (4.2)
// and the chapter objectives tracker (1.1, 3.2).

import { useEffect, useState } from "react";
import { useGame } from "./state";
import { HomePlanet, PlanetArt, SceneArt } from "./art";
import { chime, setSoundOn, soundOn } from "./sound";
import { Countdown, CostLine, Panel, RewardLine } from "./ui";
import * as L from "@/game/local";
import { CHOICE_LABELS, ENDINGS, PRESERVE_HOURS, type Choice, type Ending } from "@/game/story";
import { BUILDINGS, TECHS, buildingCost, maxLevel, techCost, type Cost } from "@/game/config";

const CHOICES: Choice[] = ["study", "harvest", "preserve"];

export function ChoiceButtons({ discoveryId, kind, reward, onDone }: { discoveryId: string; kind: string; reward: Cost; onDone?: () => void }) {
  const g = useGame();
  const labels = CHOICE_LABELS[kind === "signal" ? "signal" : "planet"];
  const hours = PRESERVE_HOURS * (g.tech.resonance ? 0.5 : 1);
  return (
    <div className="choices">
      {CHOICES.map((c) => (
        <button key={c} className={`choice ${c}`} onClick={() => { if (g.run((s, t) => L.chooseDiscovery(s, discoveryId, c, t), c === "preserve" ? `Left untouched. Check back in ${hours} hours.` : undefined)) onDone?.(); }}>
          <b>{labels[c].label}</b>
          <span className="muted">{c === "preserve" ? `Nothing now. In ${hours} hours, the site may answer.` : labels[c].help}</span>
          <RewardLine reward={L.choiceReward(reward, c, g.tech)} />
        </button>
      ))}
    </div>
  );
}

/** Full-screen moment when a probe comes back with a discovery or a loss. */
export function DiscoveryMoment() {
  const g = useGame();
  const r = g.v.reveal[0];
  const [sound, setSound] = useState(soundOn);
  useEffect(() => {
    if (r) chime(r.failed || (r.probeLost && !r.discovery) ? "loss" : "discovery");
  }, [r?.missionId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const d = r.discovery;
  const close = () => g.run((s, t) => L.ackReveal(s, r.missionId, t));
  const more = g.v.reveal.length - 1;

  return (
    <div className="moment" role="dialog" aria-modal="true" aria-labelledby="moment-title" key={r.missionId}>
      <div className="moment-card">
        <div className="moment-top">
          <span className="mono muted" style={{ fontSize: 12 }}>{r.failed ? "signal lost" : d?.fragment ? `relay fragment ${d.fragment}` : d?.kind === "signal" ? "signal traced" : d?.kind === "hazard" ? "hazard" : "new discovery"} · {r.location}</span>
          <button className="btn sm" aria-label={sound ? "Mute sound" : "Turn sound on"} onClick={() => { setSoundOn(!sound); setSound(!sound); }}>{sound ? "♪ on" : "♪ off"}</button>
        </div>
        {d ? <div className="moment-scene"><SceneArt kind={d.art} id={d.artId} title={d.title} height={170} /><div className="moment-badge"><PlanetArt kind={d.art} id={d.artId} size={64} /></div></div>
          : <div className="moment-art"><PlanetArt kind="signal" id={r.missionId} size={150} hidden /></div>}
        <h2 id="moment-title" className="moment-title">{r.title}</h2>
        <p className="lead moment-body">{r.body}</p>
        {r.decoded && <p className="gold mono moment-body" style={{ fontSize: 13 }}>{r.decoded}</p>}
        <div className="moment-actions">
          {r.pending ? (
            <>
              <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>What do you do with it?</p>
              <ChoiceButtons discoveryId={r.pending.discoveryId} kind={d?.kind ?? "planet"} reward={r.pending.reward} onDone={close} />
              <button className="btn sm" style={{ marginTop: 10 }} onClick={close}>Decide later</button>
            </>
          ) : (
            <>
              <RewardLine reward={r.reward} />
              <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={close}>{more > 0 ? `Next report (${more} more)` : "Continue"}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** A random event waiting for an answer. */
export function EventCard() {
  const g = useGame();
  const e = g.v.pendingEvent;
  if (!e) return null;
  const researching = !!g.activeQueue("research");
  return (
    <Panel title={<span className="gold">{e.title}</span>} meta={<>answer within <Countdown endsAt={e.expiresAt} now={g.now} /></>} className="span2 event-card">
      <p className="lead" style={{ margin: "0 0 12px" }}>{e.body}</p>
      <div className="choices two">
        {e.options.map((o, i) => {
          const needs = o.effects.some((x) => x.kind === "research") ? !researching : o.effects.some((x) => x.kind === "missions") ? g.missions.length === 0 : false;
          return (
            <button key={o.label} className="choice" disabled={(o.cost && !g.canAfford(o.cost)) || needs} onClick={() => g.run((s, t) => L.answerEvent(s, i, t))}>
              <b>{o.label}</b>
              <span className="muted">{o.help}</span>
              {o.cost && <CostLine cost={o.cost} have={g.stock} />}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>If you don&apos;t answer in time: {e.options[1].label.toLowerCase()}.</p>
    </Panel>
  );
}

/** The current chapter and its objectives. */
export function Objectives({ compact = false }: { compact?: boolean }) {
  const g = useGame();
  const c = g.v.chapter;
  if (!c) {
    return (
      <Panel title="Journey complete" meta={`${g.v.objectivesDone}/${g.v.objectivesTotal}`} className={compact ? "" : "span2"}>
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>The last voice has spoken and the story is yours. You can keep exploring: there may still be things you missed.</p>
        <button className="btn sm gold" onClick={() => g.setView("codex")}>Read your journey report</button>
      </Panel>
    );
  }
  const next = c.objectives.find((o) => !o.done);
  return (
    <Panel title={c.title} meta={`${c.objectives.filter((o) => o.done).length}/${c.objectives.length}`} className={compact ? "" : "span2"}>
      {!compact && <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{c.intro}</p>}
      <ul className="objectives">
        {c.objectives.map((o) => (
          <li key={o.id} className={o.done ? "done" : o === next ? "next" : ""}>
            <span className="tick" aria-hidden>{o.done ? "✓" : ""}</span>
            <span className="grow">
              {o.text}
              {o === next && <div className="muted" style={{ fontSize: 12 }}>{o.hint}</div>}
              {!o.done && o !== next && o.unlocks && <div className="muted" style={{ fontSize: 12 }}>Opens: {o.unlocks}</div>}
              {!o.done && Object.keys(o.reward).length > 0 && <div className="reward"><RewardLine reward={o.reward} /></div>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------- v3: story bar (C1), next step (C2), contracts (C5), fragment compass (C3), tuning (D4),
// the Relay finale (D2), the ending (D3) and full-screen moments (D1, A2) ----------

/** All chapters as points on one line, so you always know where you are and how far it is. */
export function StoryBar() {
  const g = useGame();
  const st = g.v.story;
  return (
    <nav className="storybar" aria-label="Story progress">
      {st.map((c, i) => (
        <div key={c.title} className={`sb-node ${c.state} ${c.epilogue ? "epi" : ""}`} title={c.title}>
          <span className="sb-dot">{c.state === "done" ? "✓" : c.epilogue ? "◇" : ["I", "II", "III", "IV"][i]}</span>
          <span className="sb-label">{c.short}</span>
          {c.state === "now" && <span className="sb-prog"><i style={{ width: `${(c.done / c.total) * 100}%` }} /></span>}
        </div>
      ))}
    </nav>
  );
}

/** The one thing to do next, with a button that does it (or takes you there). */
export function NextStep() {
  const g = useGame();
  const v = g.v;
  if (v.pendingEnding) return null;
  const c = v.chapter;
  if (!c) return null;
  const o = c.objectives.find((x) => !x.done);
  if (!o) return null;
  const st = o.step;
  let label = "Show me";
  let act = () => { if (st.focus) g.setFocusSystem(st.focus); g.setView(st.view); };
  if (st.build) {
    const def = BUILDINGS.find((b) => b.id === st.build)!;
    const target = (g.levels[def.id] ?? 0) + 1;
    const cost = buildingCost(def, target);
    if (!g.activeQueue("building") && g.canAfford(cost) && target <= maxLevel(def)) {
      label = `Build ${def.name} ${target}`;
      act = () => { g.run((s, t) => L.upgradeBuilding(s, def.id, t), `${def.name} upgrade started.`); };
    } else label = `Go to ${def.name}`;
  } else if (st.research) {
    const def = TECHS.find((x) => x.id === st.research)!;
    const target = (g.tech[def.id] ?? 0) + 1;
    if (!g.activeQueue("research") && g.canAfford(techCost(def, target)) && target <= def.max) {
      label = `Start ${def.name}`;
      act = () => { g.run((s, t) => L.startResearch(s, def.id, t), `${def.name} research started.`); };
    } else label = "Open Research";
  } else if (st.listen) {
    const r = v.relay;
    if (r.listening) { label = "Probes are listening"; act = () => g.setView("explore"); }
    else if (r.beacon < r.beaconNeeded) { label = "Raise the Beacon first"; act = () => g.setView("planet"); }
    else { label = `Send ${r.probesNeeded} probes`; act = () => { g.run((s, t) => L.listen(s, t), "Three probes are on their way to listen."); }; }
  } else if (st.view === "galaxy") label = st.focus ? `Open ${st.focus === "meridian" ? "Null Meridian" : "the map"}` : "Open the map";
  else if (st.view === "explore") label = "Open Exploration";
  else if (st.view === "planet") label = "Open Planet";
  else if (st.view === "command") label = "";

  return (
    <section className="panel next-step span2">
      <div className="mono muted" style={{ fontSize: 11, letterSpacing: ".08em" }}>NEXT STEP · {c.title.split(" · ")[1] ?? c.title}</div>
      <h2 className="ns-title">{o.text}</h2>
      <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>{o.why}</p>
      {o.unlocks && <p className="teal" style={{ margin: "4px 0 0", fontSize: 12 }}>Opens: {o.unlocks}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginTop: 10 }}>
        {label && <button className="btn primary" onClick={act}>{label}</button>}
        <span className="muted" style={{ fontSize: 12 }}>{o.hint}</span>
      </div>
    </section>
  );
}

/** Optional side contracts for this chapter and before (C5). */
export function Contracts() {
  const g = useGame();
  const ks = g.v.contracts;
  if (ks.length === 0) return null;
  const open = ks.filter((k) => !k.done);
  return (
    <Panel title="Side contracts" meta={`${ks.length - open.length}/${ks.length}`}>
      <ul className="objectives">
        {ks.map((k) => (
          <li key={k.id} className={k.done ? "done" : ""}>
            <span className="tick" aria-hidden>{k.done ? "✓" : ""}</span>
            <span className="grow">
              {k.text} <span className="chip" style={{ fontSize: 11 }}>badge: {k.badge}</span>
              {!k.done && <div className="muted" style={{ fontSize: 12 }}>{k.hint}</div>}
              {!k.done && <div className="reward"><RewardLine reward={k.reward} /></div>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Six slots for the Relay fragments: what you have, what's missing and where to look (C3). */
export function FragmentCompass({ className = "" }: { className?: string }) {
  const g = useGame();
  const [tuning, setTuning] = useState<number | null>(null);
  const fr = g.v.compass;
  const found = fr.filter((f) => f.found).length;
  return (
    <Panel title="Fragment compass" meta={`${found}/6 · 5 open the way`} className={`compass ${className}`}>
      <div className="frag-grid">
        {fr.map((f) => (
          <div key={f.n} className={`frag ${f.found ? "found" : ""} ${f.gone ? "gone" : ""}`}>
            <div className="frag-n mono">{f.n}</div>
            <div className="grow">
              {f.found ? (
                <>
                  <b style={{ fontWeight: 600 }}>{f.title}</b>
                  {f.decoded ? <div className="gold mono" style={{ fontSize: 12 }}>{f.decoded.replace(/^Fragment \d of the Relay: /, "")}</div>
                    : <div style={{ marginTop: 4 }}><button className="btn sm gold" onClick={() => setTuning(f.n)}>Tune it by hand</button> <span className="muted" style={{ fontSize: 11 }}>or research Xenolinguistics</span></div>}
                </>
              ) : (
                <>
                  <span className="muted" style={{ fontSize: 13 }}>{f.hint}</span>
                  <div style={{ fontSize: 12, marginTop: 2 }}>
                    {f.gone ? <span className="muted">This voice has gone silent.</span>
                      : f.detected ? <button className="teal linkish" onClick={() => { g.setFocusSystem(f.systemId!); g.setView("galaxy"); }}>Detected at {f.systemName}{f.needs ? ` · needs Signal Analysis ${f.needs}` : " · ready to investigate"}</button>
                        : f.systemName ? <span className="muted">Somewhere near {f.systemName}. Not broadcasting yet.</span>
                          : <span className="muted">Strength {f.strength} · not on your charts</span>}
                    {f.endsAt && !f.gone && !f.found && <span className="chip gold" style={{ marginLeft: 6 }}>fades in <Countdown endsAt={f.endsAt} now={g.now} /></span>}
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {tuning !== null && <Tuner fragment={tuning} onClose={() => setTuning(null)} />}
    </Panel>
  );
}

/** Find the frequency by ear and eye: the wave smooths out as you get close (D4). */
export function Tuner({ fragment, onClose }: { fragment: number; onClose: () => void }) {
  const g = useGame();
  const target = ((fragment * 37 + 13) % 70) + 15;
  const [f, setF] = useState(50);
  const off = Math.abs(f - target);
  const locked = off <= 2;
  const noise = Math.min(1, off / 30);
  const pts = Array.from({ length: 81 }, (_, i) => {
    const x = i * 4;
    const clean = Math.sin(i * 0.35) * 16;
    const jag = Math.sin(i * 2.7 + f) * 18 * noise + Math.sin(i * 5.3 + f * 0.7) * 10 * noise;
    return `${x},${40 + clean * (1 - noise * 0.6) + jag}`;
  }).join(" ");
  return (
    <div className="tuner">
      <div className="mono muted" style={{ fontSize: 12, marginBottom: 6 }}>Fragment {fragment} · drag until the wave is clean</div>
      <svg viewBox="0 0 320 80" width="100%" height="80" aria-hidden><polyline points={pts} fill="none" stroke={locked ? "var(--gold)" : "var(--teal)"} strokeWidth="2" /></svg>
      <input type="range" min={0} max={100} value={f} onChange={(e) => setF(+e.target.value)} aria-label="Frequency" style={{ width: "100%" }} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
        <button className="btn sm gold" disabled={!locked} onClick={() => { if (g.run((s, t) => L.tuneFragment(s, fragment, t), `Fragment ${fragment} decoded. +${L.TUNE_REWARD} Data.`)) { chime("discovery"); onClose(); } }}>{locked ? "Lock signal" : off < 8 ? "Close…" : "Searching"}</button>
        <button className="btn sm" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

/** Chapter IV status: Beacon, listening and the Relay's open window (D2). */
export function RelayPanel() {
  const g = useGame();
  const r = g.v.relay;
  if (!g.v.chapter || g.v.chapter.index !== 3 || r.found) return null;
  return (
    <Panel title={<span className="gold">The Relay</span>} meta={r.listened ? (r.open ? "open" : "closed") : "sealed"} className="relay-panel">
      <ol className="relay-steps">
        <li className={r.beacon >= r.beaconNeeded ? "done" : ""}>Relay Beacon stage {Math.min(r.beacon, r.beaconNeeded)}/{r.beaconNeeded}</li>
        <li className={r.listened ? "done" : ""}>{r.listening ? "Your probes are listening…" : `Listen with ${r.probesNeeded} probes at once`}</li>
        <li className={r.found ? "done" : ""}>
          Land while it is open
          {r.listened && <div style={{ fontSize: 12 }} className={r.open ? "teal" : "muted"}>{r.open && r.closesAt ? <>Open now · closes in <Countdown endsAt={r.closesAt} now={g.now} /></> : r.opensAt ? <>Closed · opens in <Countdown endsAt={r.opensAt} now={g.now} /></> : null}</div>}
        </li>
      </ol>
      {r.listened && r.open && <button className="btn gold" style={{ width: "100%" }} onClick={() => { g.setFocusSystem("meridian"); g.setView("galaxy"); }}>Go to the Relay</button>}
    </Panel>
  );
}

/** The final question (D3). */
export function EndingChoice() {
  const g = useGame();
  if (!g.v.pendingEnding) return null;
  return (
    <section className="panel ending-choice span2">
      <SceneArt kind="artificial" id="relay-ending" scene="meridian" height={150} />
      <h2 className="gold" style={{ margin: "12px 0 4px", fontSize: 22 }}>The Relay is waiting</h2>
      <p className="lead" style={{ margin: "0 0 12px" }}>It has heard your probe. It has heard every probe that ever came here. Now it is quiet, and the quiet is a question. What do you say?</p>
      <div className="choices">
        {(Object.keys(ENDINGS) as Ending[]).map((k) => (
          <button key={k} className="choice" onClick={() => g.run((s, t) => L.chooseEnding(s, k, t))}>
            <b>{ENDINGS[k].label}</b>
            <span className="muted">{ENDINGS[k].help}</span>
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "10px 0 0" }}>This choice is final. What happens also depends on how you treated what you found.</p>
    </section>
  );
}

const ENDING_TINT: Record<Ending, string> = { answer: "#ffe3a0", silence: "#9cc0ff", shutdown: "#e08f72" };

/** Full-screen moment for a new chapter, a new planet rank or the ending. */
export function StoryMoment() {
  const g = useGame();
  const m = g.v.moment;
  const busy = g.v.reveal.length > 0;
  const key = m ? `${m.kind}-${m.title}` : "";
  useEffect(() => {
    if (m && !busy) chime(m.kind === "chapter" ? "chapter" : m.kind === "rank" ? "rank" : "ending");
  }, [key, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m || busy) return null;
  const close = () => g.run((s, t) => L.ackMoment(s, t));
  return (
    <div className={`moment story-moment ${m.kind}`} role="dialog" aria-modal="true" aria-labelledby="sm-title" key={key}>
      <div className="moment-card">
        {m.kind === "rank" ? (
          <div className="moment-art"><HomePlanet kind={g.v.me.origin?.planetKind ?? "ark"} name={g.v.planet.name} levels={g.levels} rank={m.rank} spec={g.v.spec?.id} size={190} /></div>
        ) : (
          <div className="moment-scene"><SceneArt kind={m.kind === "ending" ? "artificial" : "signal"} id={key} scene={m.kind === "ending" ? "meridian" : m.scene} tint={m.kind === "ending" ? ENDING_TINT[m.ending] : undefined} height={180} /></div>
        )}
        <div className="mono muted" style={{ fontSize: 12, marginTop: 12 }}>{m.kind === "chapter" ? "a new chapter" : m.kind === "rank" ? `${g.v.planet.name} has grown` : "the ending"}</div>
        <h2 id="sm-title" className="moment-title">{m.title}</h2>
        <p className="lead moment-body">{m.line}</p>
        {m.kind === "chapter" && m.news.length > 0 && (
          <ul className="news">{m.news.map((n) => <li key={n}>{n}</li>)}</ul>
        )}
        {m.kind === "rank" && <p className="teal mono" style={{ fontSize: 12 }}>+5% production{m.next ? ` · next: ${m.next.name} at ${m.next.at} building levels` : " · the highest rank"}</p>}
        <div className="moment-actions">
          <button className="btn primary" style={{ width: "100%" }} onClick={close}>{m.kind === "ending" ? "See what happens next" : "Continue"}</button>
        </div>
      </div>
    </div>
  );
}
