import "server-only";
// Server-side game state transitions. Every function here runs inside a DB transaction.

import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { db, schema as t, type Tx } from "../db";
import { BUILDINGS, type Levels } from "@/game/config";
import { settle, type Amounts, type Job } from "@/game/economy";
import { kkey, neighbours, resolve, signalActive, type Knowledge, type KnowledgeMap } from "@/game/missions";
import { DISCOVERIES, FRAGMENTS_TO_REVEAL, PLANETS, SIGNALS, WORLD_EVENTS, discoveryById, systemById } from "@/game/content";

export class GameError extends Error {}

const RANK: Record<Knowledge, number> = { detected: 1, scanned: 2, surveyed: 3 };
const DAY = 86_400_000;

export async function universeInfo(tx: Tx) {
  const [u] = await tx.select().from(t.universe).where(eq(t.universe.id, 1));
  if (!u) throw new GameError("Universe not initialised");
  return { start: u.startedAt.getTime(), meridian: !!u.meridianRevealedAt };
}

export async function loadKnowledge(tx: Tx, playerId: string): Promise<KnowledgeMap> {
  const rows = await tx.select().from(t.knowledge).where(eq(t.knowledge.playerId, playerId));
  return Object.fromEntries(rows.map((r) => [kkey(r.subjectType as "system", r.subjectId), r.state as Knowledge]));
}

/** Insert or upgrade knowledge (never downgrades). Mutates `k` to match. */
export async function learn(tx: Tx, playerId: string, k: KnowledgeMap, type: "system" | "planet" | "signal", id: string, state: Knowledge, at: Date) {
  const cur = k[kkey(type, id)];
  if (cur && RANK[cur] >= RANK[state]) return;
  k[kkey(type, id)] = state;
  await tx.insert(t.knowledge).values({ playerId, subjectType: type, subjectId: id, state, updatedAt: at })
    .onConflictDoUpdate({ target: [t.knowledge.playerId, t.knowledge.subjectType, t.knowledge.subjectId], set: { state, updatedAt: at } });
}

async function archiveEntry(tx: Tx, kind: string, text: string, at: Date, actorId?: string) {
  await tx.insert(t.archive).values({ kind, text, at, actorId: actorId ?? null });
}

async function notify(tx: Tx, playerId: string, text: string, at: Date) {
  await tx.insert(t.notifications).values({ playerId, text, at });
}

export interface PlayerCtx {
  playerId: string;
  alias: string;
  planetId: string;
  systemId: string;
  stock: Amounts;
  at: number;
  levels: Levels;
  tech: Record<string, number>;
  knowledge: KnowledgeMap;
  universeStart: number;
  meridian: boolean;
}

/**
 * Bring one player fully up to date: production, finished queues, returned probes.
 * Locks the player's planet row, so concurrent requests for the same player serialise here.
 */
export async function settlePlayer(tx: Tx, playerId: string, nowMs = Date.now()): Promise<PlayerCtx> {
  const [planet] = await tx.select().from(t.planets).where(eq(t.planets.ownerId, playerId)).for("update");
  if (!planet) throw new GameError("You don't have a planet yet.");
  const [profile] = await tx.select().from(t.profiles).where(eq(t.profiles.id, playerId));
  const u = await universeInfo(tx);

  const bl = await tx.select().from(t.buildings).where(eq(t.buildings.planetId, planet.id));
  const rs = await tx.select().from(t.research).where(eq(t.research.playerId, playerId));
  const active = await tx.select().from(t.queueItems).where(and(eq(t.queueItems.playerId, playerId), eq(t.queueItems.status, "active")));

  const levels = Object.fromEntries(BUILDINGS.map((b) => [b.id, bl.find((x) => x.type === b.id)?.level ?? 0])) as Levels;
  const tech = Object.fromEntries(rs.map((r) => [r.tech, r.level]));
  const jobs: Job[] = active.map((q) => ({ id: q.id, kind: q.kind as Job["kind"], target: q.target, targetLevel: q.targetLevel, finishesAt: q.finishesAt.getTime() }));

  const { state, completed } = settle({ stock: { metals: planet.metals, minerals: planet.minerals, data: planet.data }, at: planet.resourcesAt.getTime(), levels, tech }, jobs, nowMs);

  for (const job of completed) {
    const at = new Date(job.finishesAt);
    await tx.update(t.queueItems).set({ status: "done" }).where(and(eq(t.queueItems.id, job.id), eq(t.queueItems.status, "active")));
    if (job.kind === "building") {
      await tx.insert(t.buildings).values({ planetId: planet.id, type: job.target, level: job.targetLevel })
        .onConflictDoUpdate({ target: [t.buildings.planetId, t.buildings.type], set: { level: job.targetLevel } });
      await notify(tx, playerId, `${BUILDINGS.find((b) => b.id === job.target)?.name} reached level ${job.targetLevel}.`, at);
    } else if (job.kind === "research") {
      await tx.insert(t.research).values({ playerId, tech: job.target, level: job.targetLevel })
        .onConflictDoUpdate({ target: [t.research.playerId, t.research.tech], set: { level: job.targetLevel } });
      await notify(tx, playerId, `Research complete: ${job.target.replace(/_/g, " ")} ${job.targetLevel}.`, at);
    } else if (job.kind === "probe") {
      await tx.insert(t.probes).values({ playerId, name: job.target, createdAt: at });
      await notify(tx, playerId, `${job.target} is ready in the probe bay.`, at);
    }
  }

  const ctx: PlayerCtx = {
    playerId, alias: profile.alias, planetId: planet.id, systemId: planet.systemId,
    stock: state.stock, at: state.at, levels: state.levels, tech: state.tech,
    knowledge: await loadKnowledge(tx, playerId), universeStart: u.start, meridian: u.meridian,
  };

  let rep = 0;
  const due = await tx.select().from(t.missions)
    .where(and(eq(t.missions.playerId, playerId), eq(t.missions.status, "in_flight"), lte(t.missions.arrivesAt, new Date(nowMs))))
    .orderBy(asc(t.missions.arrivesAt));

  for (const m of due) {
    const at = m.arrivesAt;
    // Claim the mission atomically: only one request can ever resolve it.
    const claimed = await tx.update(t.missions).set({ status: "resolved", resolvedAt: new Date(nowMs) })
      .where(and(eq(t.missions.id, m.id), eq(t.missions.status, "in_flight"))).returning({ id: t.missions.id });
    if (claimed.length === 0) continue;

    const out = resolve({ kind: m.kind as "scan", targetId: m.targetId, systemId: m.systemId, seed: m.seed, arrivesAt: at.getTime() },
      { tech: ctx.tech, knowledge: ctx.knowledge, universeStart: ctx.universeStart, meridianRevealed: ctx.meridian });

    for (const k of out.knowledge) await learn(tx, playerId, ctx.knowledge, k.type, k.id, k.state, at);
    ctx.stock = {
      metals: ctx.stock.metals + (out.reward.metals ?? 0),
      minerals: ctx.stock.minerals + (out.reward.minerals ?? 0),
      data: ctx.stock.data + (out.reward.data ?? 0),
    };
    await tx.update(t.probes).set({ status: out.probeLost ? "lost" : "docked" }).where(eq(t.probes.id, m.probeId));

    let isFirst = false;
    if (m.kind === "scan") {
      const first = await tx.insert(t.firstScans).values({ systemId: m.targetId, playerId, at }).onConflictDoNothing().returning();
      if (first.length) {
        isFirst = true;
        rep += 1;
        await archiveEntry(tx, "first", `${ctx.alias} was first to scan ${systemById(m.targetId)?.name}.`, at, playerId);
      }
    }
    if (out.discoveryId) {
      const d = discoveryById(out.discoveryId)!;
      const first = await tx.insert(t.firstDiscoveries).values({ discoveryId: d.id, playerId, at }).onConflictDoNothing().returning();
      isFirst = first.length > 0;
      const mine = await tx.insert(t.playerDiscoveries).values({ playerId, discoveryId: d.id, missionId: m.id, isFirst, discoveredAt: at }).onConflictDoNothing().returning();
      if (mine.length) {
        rep += isFirst ? 10 : 2;
        if (d.fragment) rep += 5;
      }
      if (isFirst) await archiveEntry(tx, "first", `${ctx.alias} was first to discover ${d.title}.`, at, playerId);
      if (out.probeLost) await archiveEntry(tx, "event", `A probe belonging to ${ctx.alias} was lost: ${d.title}.`, at, playerId);
    }

    await tx.update(t.missions).set({ result: { ...out.report, isFirst } }).where(eq(t.missions.id, m.id));
    await notify(tx, playerId, out.probeLost ? `Probe lost: ${out.report.title}.` : `Probe returned: ${out.report.title}.`, at);
  }

  await tx.update(t.planets).set({ ...ctx.stock, resourcesAt: new Date(ctx.at) }).where(eq(t.planets.id, planet.id));
  if (rep) await tx.update(t.profiles).set({ reputation: sql`${t.profiles.reputation} + ${rep}` }).where(eq(t.profiles.id, playerId));
  if (due.length) await checkMeridian(tx, nowMs);
  return ctx;
}

/** The Relay arc: when the community has found enough fragments, the hidden system appears for everyone. */
async function checkMeridian(tx: Tx, nowMs: number) {
  const u = await universeInfo(tx);
  if (u.meridian) return;
  const fragmentIds = DISCOVERIES.filter((d) => d.fragment).map((d) => d.id);
  const [{ n }] = await tx.select({ n: sql<number>`count(distinct ${t.playerDiscoveries.discoveryId})::int` })
    .from(t.playerDiscoveries).where(inArray(t.playerDiscoveries.discoveryId, fragmentIds));
  if (n < FRAGMENTS_TO_REVEAL) return;
  const at = new Date(nowMs);
  const updated = await tx.update(t.universe).set({ meridianRevealedAt: at }).where(and(eq(t.universe.id, 1), sql`meridian_revealed_at is null`)).returning();
  if (!updated.length) return;
  await archiveEntry(tx, "event", "The fragments fit together. A new lane opens beyond Corva and the Sorrow: Null Meridian.", at);
  const players = await tx.select({ id: t.profiles.id }).from(t.profiles);
  for (const p of players) {
    await tx.insert(t.knowledge).values({ playerId: p.id, subjectType: "system", subjectId: "meridian", state: "detected", updatedAt: at }).onConflictDoNothing();
  }
}

/** Fire scheduled world events exactly once each. */
async function fireEvents(tx: Tx, nowMs: number) {
  const u = await universeInfo(tx);
  for (const e of WORLD_EVENTS) {
    const at = u.start + e.day * DAY;
    if (at > nowMs) continue;
    const fired = await tx.insert(t.worldEvents).values({ id: e.id, firedAt: new Date(at) }).onConflictDoNothing().returning();
    if (!fired.length) continue;
    await archiveEntry(tx, "event", e.text, new Date(at));
    if (e.revealsSignal) {
      const sig = SIGNALS.find((s) => s.id === e.revealsSignal)!;
      const scanners = await tx.select({ id: t.knowledge.playerId }).from(t.knowledge)
        .where(and(eq(t.knowledge.subjectType, "system"), eq(t.knowledge.subjectId, sig.systemId), inArray(t.knowledge.state, ["scanned", "surveyed"])));
      for (const s of scanners) {
        await tx.insert(t.knowledge).values({ playerId: s.id, subjectType: "signal", subjectId: sig.id, state: "detected", updatedAt: new Date(at) }).onConflictDoNothing();
      }
    }
  }
}

let lastSweep = 0;

/**
 * Advance the whole universe to now: world events, and every player with something due.
 * Called on page loads and refreshes, so the universe moves even while a player is offline:
 * whoever looks next sees it already happened, with the right timestamps.
 */
export async function sweep(force = false) {
  const nowMs = Date.now();
  if (!force && nowMs - lastSweep < 5_000) return;
  lastSweep = nowMs;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4242)`);
    await fireEvents(tx, nowMs);
  });
  const now = new Date(nowMs);
  const dueMissions = await db.selectDistinct({ id: t.missions.playerId }).from(t.missions)
    .where(and(eq(t.missions.status, "in_flight"), lte(t.missions.arrivesAt, now)));
  const dueJobs = await db.selectDistinct({ id: t.queueItems.playerId }).from(t.queueItems)
    .where(and(eq(t.queueItems.status, "active"), lte(t.queueItems.finishesAt, now)));
  const ids = [...new Set([...dueMissions, ...dueJobs].map((r) => r.id))];
  for (const id of ids) await db.transaction((tx) => settlePlayer(tx, id, nowMs));
}

/** Knowledge a new player starts with: home system scanned, its neighbours detected. */
export async function seedKnowledge(tx: Tx, playerId: string, homeSystem: string, universeStart: number, at: Date) {
  const k: KnowledgeMap = {};
  await learn(tx, playerId, k, "system", homeSystem, "scanned", at);
  for (const p of PLANETS.filter((p) => p.systemId === homeSystem)) await learn(tx, playerId, k, "planet", p.id, "scanned", at);
  for (const s of SIGNALS.filter((s) => s.systemId === homeSystem && signalActive(s, universeStart, at.getTime()))) await learn(tx, playerId, k, "signal", s.id, "detected", at);
  for (const n of neighbours(homeSystem)) if (systemById(n)?.region !== "hidden") await learn(tx, playerId, k, "system", n, "detected", at);
  const [u] = await tx.select().from(t.universe).where(eq(t.universe.id, 1));
  if (u?.meridianRevealedAt) await learn(tx, playerId, k, "system", "meridian", "detected", at);
}


