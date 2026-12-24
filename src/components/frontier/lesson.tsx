"use client";

// After a big fight you take one thing along, and you decide about those who gave up (Plan 7, 1.3 and 1.4).

import type { Report } from "@/game/frontier/engine";
import { answerOffer, type Lesson, type Verdict } from "@/game/frontier/fights";
import { generalDef } from "@/game/frontier/generals";
import { duration } from "../ui";
import { useFrontier } from "./state";

export const openOffer = (r: Report, now: number) => !!r.offer && !r.offer.picked && now < r.offer.until;

/** The report as it is in the save now: the film keeps showing the one it began with. */
export function LessonPicker({ report }: { report: Report }) {
  const g = useFrontier(), r = g.save.reports.find((x) => x.id === report.id), o = r?.offer;
  if (!r || !o) return null;
  if (o.picked) return <p className="lesson-done">{o.result}</p>;
  if (g.now >= o.until) return null;
  const who = o.general ? generalDef(o.general).name : "them";
  const list: [Lesson | Verdict, string, string][] = o.kind === "mercy"
    ? [["release", "Let them go", "Heat −1. Others give up sooner."], ["strip", "Take their ships apart", "Metals from every ship. Heat +1, and others fight to the end."]]
    : [["wrecks", "Study the wrecks", `+${o.data} Data for the lab.`], ["follow", "Follow the ones who fled", "See where they gather, or what stands on the world they fled to."], ["study", "Study their moves", `Your next fight against ${who}: you hit 10% harder.`]];
  return (
    <section className="lesson" aria-label={o.kind === "mercy" ? "They gave up" : "What do you take along?"}>
      <h3>{o.kind === "mercy" ? "They gave up. What happens to them?" : "One thing to take along"} <span className="muted">{duration(o.until - g.now)} left</span></h3>
      <div className="tactics">
        {list.map(([id, name, text]) => <button key={id} type="button" onClick={() => g.run((s, t) => answerOffer(s, r.id, id, t), "Done.")}><b>{name}</b><span className="muted">{text}</span></button>)}
      </div>
    </section>
  );
}
