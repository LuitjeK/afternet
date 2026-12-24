"use client";

// The open channel: an old green screen where the whole sector talks (Plan 7, 4.4). What is said comes from channel.ts.

import { useEffect, useRef } from "react";
import { answerChannel, readChannel, repliesTo, replyBlocked, voiceName, type Voice } from "@/game/frontier/channel";
import type { FSave } from "@/game/frontier/engine";
import { FACTIONS, type FactionId } from "@/game/frontier/factions";
import { RIVALS } from "@/game/frontier/rivals";
import { Panel, duration, when } from "../ui";
import { PEOPLE_COLOR } from "./ships";
import { useFrontier } from "./state";

const colorOf = (s: FSave, v: Voice) => (v === "you" ? PEOPLE_COLOR[s.race] : v === "curator" ? "#c9b8ff" : FACTIONS.some((f) => f.id === v) ? PEOPLE_COLOR[v as FactionId] : RIVALS.find((r) => r.id === v)?.color ?? "#ff8e7a");

export function OpenChannel() {
  const g = useFrontier(), s = g.save, c = s.world?.channel, box = useRef<HTMLDivElement>(null);
  const unread = !!c?.unread, count = c?.lines.length ?? 0, last = c?.lines.at(-1)?.at;
  useEffect(() => { if (unread) g.run((x) => readChannel(x)); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps
  // The newest line stands at the bottom, like on any channel.
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [count, last]);
  if (!c?.lines.length) return null;
  const replies = repliesTo(s);
  return (
    <Panel title="The open channel" meta="everybody is listening">
      <div className="crt irc">
        <div className="irc-lines" ref={box} role="log" tabIndex={0} aria-label="The open channel">
          {c.lines.map((l, i) => (
            <p key={`${l.at}.${i}`}>
              {(i === 0 || l.at - c.lines[i - 1].at > 3_600_000) && <span className="crt-dim irc-when">{when(l.at, g.now)}</span>}
              <b style={{ color: colorOf(s, l.who) }}>&lt;{voiceName(s, l.who)}&gt;</b> {l.text}
            </p>
          ))}
        </div>
        {c.topic && replies.length > 0 ? (
          <div className="irc-say">
            <span className="crt-dim">Say something, for another {duration(c.topic.until - g.now)}:</span>
            {replies.map((r, i) => {
              const why = replyBlocked(s, r), cost = [r.cost?.metals && `${r.cost.metals} Metals`, r.cost?.data && `${r.cost.data} Data`].filter(Boolean).join(" and ");
              return <button key={r.label} className="btn" disabled={!!why} onClick={() => g.run((x, t) => answerChannel(x, i, t))}><b>&gt; {r.label}</b><small>{cost && `Costs ${cost}. `}{r.text}{why && ` ${why}`}</small></button>;
            })}
          </div>
        ) : <p className="crt-dim irc-say">You are listening in. Speak up when somebody says something you can use.</p>}
      </div>
    </Panel>
  );
}
