"use client";

import { useGame } from "../state";
import { Countdown, Panel, PageHead, Progress, RewardLine, fmt, when, duration } from "../ui";
import { ALL_TECHS as TECHS, BUILDINGS } from "@/game/config";
import { ChoiceButtons, EventCard, Objectives } from "../story";
import { PlanetArt } from "../art";

export function CommandScreen() {
  const g = useGame();
  const s = g.v;
  const build = g.activeQueue("building");
  const research = g.activeQueue("research");
  const b = build && BUILDINGS.find((x) => x.id === build.target);
  const r = research && TECHS.find((x) => x.id === research.target);
  const since = s.log.filter((a) => a.at > s.lastVisit);
  const feed = (since.length ? since : s.log).slice(0, 6);
  const latest = s.reports.find((x) => x.kind !== "scan" && !x.pending) ?? s.reports.find((x) => !x.pending);
  const away = g.now - s.lastVisit;
  const signals = s.map.signals.filter((x) => x.state === "detected");
  const firstSession = s.reports.length === 0 && s.missions.length === 0;

  return (
    <>
      <PageHead
        path="command"
        title={<>{firstSession ? "Welcome to AFTERNET, " : "Welcome back, "}<span className="teal">{s.me.alias}</span></>}
        sub={firstSession
          ? `Your home is ${s.planet.name}, in the ${s.planet.systemName} system.${s.me.origin ? ` ${s.me.origin.intro}` : ""} Follow the objectives below to get started. In a hurry? The 10× and 60× buttons speed up time.`
          : away > 15 * 60_000
            ? `You were away for ${duration(away)}. ${s.planet.name} kept working while you were gone.${since.length ? ` ${since.length} thing${since.length === 1 ? "" : "s"} happened in the universe.` : ""}`
            : `Day ${s.universeDay} of First Contact. ${s.journal.length} of ${s.totalDiscoveries} discoveries in your Codex.`}
      />

      <div className="grid g3">
        <EventCard />

        {s.pendingChoices.map((p) => (
          <Panel key={p.id} title={<span className="gold">{p.title}</span>} meta="awaiting your decision" className="span2">
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start", marginBottom: 12 }}>
              <PlanetArt kind={p.art} id={p.artId} size={64} />
              <div>
                <div className="mono muted" style={{ fontSize: 12 }}>{p.location}</div>
                <p className="lead" style={{ margin: "4px 0 0" }}>{p.body}</p>
              </div>
            </div>
            <ChoiceButtons discoveryId={p.id} kind={p.kind} reward={p.reward} />
          </Panel>
        ))}

        <Objectives />

        <Panel title={since.length ? "While you were away" : "Latest in the log"} meta={`${feed.length} entries`} className="span2">
          {feed.length === 0 && <div className="empty">Nothing has happened yet.</div>}
          <div className="rows">
            {feed.map((a) => (
              <div className="row" key={a.id}>
                <span className="mono muted" style={{ fontSize: 12, width: 72, flex: "none" }}>{when(a.at, g.now)}</span>
                <span className="grow" style={{ color: a.kind === "event" ? "var(--gold)" : a.kind === "system" ? "var(--muted)" : undefined }}>{a.text}</span>
              </div>
            ))}
          </div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => g.setView("archive")}>Open the Archive</button>
        </Panel>

        <Panel title={s.planet.name} meta={`${s.planet.systemName} · ${s.planet.slot}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <PlanetArt kind={s.me.origin?.planetKind ?? "ark"} id={`home-${s.planet.name}`} size={92} />
            <dl className="kv" style={{ flex: 1 }}>
              <dt>Metals</dt><dd>+{fmt(g.rates.metals)}/h</dd>
              <dt>Minerals</dt><dd>+{fmt(g.rates.minerals)}/h</dd>
              <dt>Data</dt><dd>+{fmt(g.rates.data)}/h</dd>
              <dt>Storage</dt><dd>{fmt(g.cap)}</dd>
              {s.spec && <><dt>Focus</dt><dd>{s.spec.name}</dd></>}
            </dl>
          </div>
          <button className="btn sm" style={{ marginTop: 12, width: "100%" }} onClick={() => g.setView("planet")}>Manage planet</button>
        </Panel>

        <Panel title="Construction" meta="1 slot">
          {build && b ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span>{b.name} <span className="muted">→ {build.targetLevel}</span></span>
                <Countdown endsAt={build.finishesAt} now={g.now} />
              </div>
              <Progress startedAt={build.startedAt} endsAt={build.finishesAt} now={g.now} />
            </>
          ) : (
            <div className="empty">Idle. <button className="btn sm" onClick={() => g.setView("planet")}>Queue a building</button></div>
          )}
        </Panel>

        <Panel title="Research" meta="1 slot">
          {research && r ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span>{r.name} <span className="muted">→ {research.targetLevel}</span></span>
                <Countdown endsAt={research.finishesAt} now={g.now} />
              </div>
              <Progress startedAt={research.startedAt} endsAt={research.finishesAt} now={g.now} tone="blue" />
            </>
          ) : (
            <div className="empty">No active project. <button className="btn sm" onClick={() => g.setView("research")}>Start research</button></div>
          )}
        </Panel>

        <Panel title="Probes in flight" meta={`${g.probesDocked}/${s.probes.length} docked`}>
          {g.missions.length === 0 && <div className="empty">All probes docked.</div>}
          {g.missions.map((m) => (
            <div key={m.id} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                <span style={{ textTransform: "capitalize" }}>{m.kind} <span className="muted" style={{ textTransform: "none" }}>· {m.label}</span></span>
                <Countdown endsAt={m.arrivesAt} now={g.now} />
              </div>
              <Progress startedAt={m.launchedAt} endsAt={m.arrivesAt} now={g.now} tone="gold" />
            </div>
          ))}
          <button className="btn sm" onClick={() => g.setView("galaxy")}>Open the galaxy map</button>
        </Panel>

        {latest && (
          <Panel title="Latest report" meta={when(latest.at, g.now)} className="span2">
            <div className={latest.kind === "scan" ? "" : "disc-card"}>
              <div className={latest.kind === "scan" ? "" : "h"} style={{ fontWeight: 600 }}>{latest.title}</div>
              <div className="mono muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>{latest.location} · {when(latest.at, g.now)}</div>
              <p className="lead" style={{ margin: 0 }}>{latest.body}</p>
              {latest.decoded && <p className="gold mono" style={{ fontSize: 13, margin: "8px 0 0" }}>{latest.decoded}</p>}
              <div style={{ marginTop: 8 }}><RewardLine reward={latest.reward} /></div>
            </div>
          </Panel>
        )}

        {s.preserved.length > 0 && (
          <Panel title="Sites left untouched" meta={`${s.preserved.length}`}>
            <div className="rows">
              {s.preserved.map((p) => (
                <div className="row" key={p.discoveryId}>
                  <span className="grow">{p.title}<div className="muted" style={{ fontSize: 12 }}>may answer in <Countdown endsAt={p.returnsAt} now={g.now} /></div></span>
                </div>
              ))}
            </div>
          </Panel>
        )}

        <Panel title="Unresolved signals" meta={`${signals.length} known`}>
          {signals.length === 0 && <div className="empty">No signals on your charts yet. Scanning systems may reveal some.</div>}
          <div className="rows">
            {signals.map((x) => (
              <button key={x.id} className="row" style={{ background: "none", border: 0, borderTop: "1px solid var(--line)", textAlign: "left", width: "100%", color: "inherit" }}
                onClick={() => { g.setFocusSystem(x.systemId); g.setView("galaxy"); }}>
                <span className="dot gold" />
                <span className="grow">{x.label}<div className="muted" style={{ fontSize: 12 }}>{s.map.systems.find((y) => y.id === x.systemId)?.name} · strength {x.strength}</div></span>
                {x.endsAt && <span className={`chip ${x.fading ? "gold" : ""}`}>{x.fading ? "fading · " : "closes in "}<Countdown endsAt={x.endsAt} now={g.now} /></span>}
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
