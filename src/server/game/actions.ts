"use server";
// Every player intent goes through here: authenticate, rate-limit, validate, then mutate inside
// a transaction that first settles the player's state. The client never sends amounts or times.

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as t, type Tx } from "../db";
import { GameError, settlePlayer, sweep, type PlayerCtx } from "./engine";
import { buildSnapshot } from "./snapshot";
import { rateLimit } from "../rateLimit";
import { currentUserId } from "../auth";
import { BUILDINGS, MAX_BUILDING_LEVEL, ORG_COST, PROBE_COST, PROBE_SECONDS, TECHS, buildingCost, buildingSeconds, techCost, techSeconds } from "@/game/config";
import { canPay, pay } from "@/game/economy";
import { checkLaunch, jumps, missionMinutes, stormActive } from "@/game/missions";
import { discoveryById } from "@/game/content";
import type { Snapshot } from "@/game/snapshot";

export type Result = { ok: true; snapshot: Snapshot } | { ok: false; error: string; snapshot?: Snapshot };

async function act(name: string, fn: (tx: Tx, ctx: PlayerCtx) => Promise<void>, limit = 60): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Your session has expired. Please log in again." };
  if (!(await rateLimit(`act:${userId}`, limit, 60))) return { ok: false, error: "Slow down a little. Too many actions in the last minute." };
  try {
    await sweep();
    const snapshot = await db.transaction(async (tx) => {
      const ctx = await settlePlayer(tx, userId);
      await fn(tx, ctx);
      const fresh = await settlePlayer(tx, userId);
      const [p] = await tx.select({ last: t.profiles.lastSeenAt }).from(t.profiles).where(eq(t.profiles.id, userId));
      return buildSnapshot(tx, fresh, p.last.getTime());
    });
    return { ok: true, snapshot };
  } catch (e) {
    if (e instanceof GameError) return { ok: false, error: e.message };
    console.error(`[action ${name}]`, e);
    return { ok: false, error: "Something went wrong on our side. Nothing was spent." };
  }
}

async function savePlanet(tx: Tx, ctx: PlayerCtx) {
  await tx.update(t.planets).set({ ...ctx.stock, resourcesAt: new Date(ctx.at) }).where(eq(t.planets.id, ctx.planetId));
}

async function queueBusy(tx: Tx, playerId: string, kind: string) {
  const rows = await tx.select({ id: t.queueItems.id }).from(t.queueItems).where(and(eq(t.queueItems.playerId, playerId), eq(t.queueItems.kind, kind), eq(t.queueItems.status, "active")));
  return rows.length > 0;
}

export async function refresh(): Promise<Result> {
  return act("refresh", async () => {}, 120);
}

export async function upgradeBuilding(buildingId: string): Promise<Result> {
  const id = z.enum(BUILDINGS.map((b) => b.id) as [string, ...string[]]).parse(buildingId);
  return act("upgrade", async (tx, ctx) => {
    const def = BUILDINGS.find((b) => b.id === id)!;
    const target = (ctx.levels[def.id] ?? 0) + 1;
    if (target > MAX_BUILDING_LEVEL) throw new GameError("Already at maximum level.");
    if (await queueBusy(tx, ctx.playerId, "building")) throw new GameError("Construction is busy. One building at a time.");
    const cost = buildingCost(def, target);
    if (!canPay(ctx.stock, cost)) throw new GameError("Not enough resources.");
    ctx.stock = pay(ctx.stock, cost);
    await savePlanet(tx, ctx);
    const now = Date.now();
    await tx.insert(t.queueItems).values({ playerId: ctx.playerId, kind: "building", target: def.id, targetLevel: target, cost, startedAt: new Date(now), finishesAt: new Date(now + buildingSeconds(def, target) * 1000) });
  });
}

export async function startResearch(techId: string): Promise<Result> {
  const id = z.enum(TECHS.map((x) => x.id) as [string, ...string[]]).parse(techId);
  return act("research", async (tx, ctx) => {
    const def = TECHS.find((x) => x.id === id)!;
    const target = (ctx.tech[id] ?? 0) + 1;
    if (target > def.max) throw new GameError("Already fully researched.");
    if (await queueBusy(tx, ctx.playerId, "research")) throw new GameError("The lab is busy. One project at a time.");
    const cost = techCost(def, target);
    if (!canPay(ctx.stock, cost)) throw new GameError("Not enough resources.");
    ctx.stock = pay(ctx.stock, cost);
    await savePlanet(tx, ctx);
    const now = Date.now();
    await tx.insert(t.queueItems).values({ playerId: ctx.playerId, kind: "research", target: id, targetLevel: target, cost, startedAt: new Date(now), finishesAt: new Date(now + techSeconds(def, target) * 1000) });
  });
}

export async function buildProbe(): Promise<Result> {
  return act("probe", async (tx, ctx) => {
    const probes = await tx.select().from(t.probes).where(and(eq(t.probes.playerId, ctx.playerId), sql`status <> 'lost'`));
    if (probes.length >= (ctx.levels.probe_bay ?? 0)) throw new GameError("No free probe slot. Upgrade the Probe Bay.");
    if (await queueBusy(tx, ctx.playerId, "probe")) throw new GameError("A probe is already being built.");
    if (!canPay(ctx.stock, PROBE_COST)) throw new GameError("Not enough resources.");
    ctx.stock = pay(ctx.stock, PROBE_COST);
    await savePlanet(tx, ctx);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(t.probes).where(eq(t.probes.playerId, ctx.playerId));
    const now = Date.now();
    await tx.insert(t.queueItems).values({ playerId: ctx.playerId, kind: "probe", target: `Probe ${ctx.alias.slice(0, 2).toUpperCase()}-${n + 1}`, targetLevel: 1, cost: PROBE_COST, startedAt: new Date(now), finishesAt: new Date(now + PROBE_SECONDS * 1000) });
  });
}

export async function launchMission(kind: string, targetId: string): Promise<Result> {
  const k = z.enum(["scan", "survey", "investigate"]).parse(kind);
  const target = z.string().max(40).parse(targetId);
  return act("launch", async (tx, ctx) => {
    const now = Date.now();
    const check = checkLaunch(k, target, ctx.knowledge, ctx.tech, ctx.universeStart, now);
    if ("error" in check) throw new GameError(check.error);
    const already = await tx.select({ id: t.missions.id }).from(t.missions)
      .where(and(eq(t.missions.playerId, ctx.playerId), eq(t.missions.status, "in_flight"), eq(t.missions.targetId, target)));
    if (already.length) throw new GameError("You already have a probe on its way there.");
    const [probe] = await tx.select().from(t.probes).where(and(eq(t.probes.playerId, ctx.playerId), eq(t.probes.status, "docked"))).limit(1).for("update");
    if (!probe) throw new GameError("No probe is docked. Wait for one to return or build another.");
    const [scan] = await tx.select().from(t.firstScans).where(eq(t.firstScans.systemId, check.systemId));
    const minutes = missionMinutes(k, jumps(ctx.systemId, check.systemId), {
      optics: ctx.tech.survey_optics ?? 0, strength: check.strength,
      storm: stormActive(check.systemId, ctx.universeStart, now),
      charted: !!scan && scan.playerId !== ctx.playerId,
    });
    await tx.update(t.probes).set({ status: "in_flight" }).where(eq(t.probes.id, probe.id));
    await tx.insert(t.missions).values({
      playerId: ctx.playerId, probeId: probe.id, kind: k, targetType: check.targetType, targetId: target, systemId: check.systemId,
      seed: Math.floor(Math.random() * 2 ** 31), launchedAt: new Date(now), arrivesAt: new Date(now + minutes * 60_000),
    });
  });
}

const messageSchema = z.string().trim().min(1).max(500);

export async function sendMessage(channelId: string, text: string, discoveryId?: string): Promise<Result> {
  const ch = z.uuid().parse(channelId);
  const body = messageSchema.parse(text);
  const userId = await currentUserId();
  if (userId && !(await rateLimit(`chat:${userId}`, 10, 20))) return { ok: false, error: "You're sending messages too quickly." };
  return act("chat", async (tx, ctx) => {
    const [c] = await tx.select().from(t.channels).where(eq(t.channels.id, ch));
    if (!c) throw new GameError("Unknown channel.");
    if (c.kind !== "public") {
      const m = await tx.select().from(t.channelMembers).where(and(eq(t.channelMembers.channelId, ch), eq(t.channelMembers.playerId, ctx.playerId)));
      if (!m.length) throw new GameError("You're not in that channel.");
    }
    let card: { title: string; location: string } | null = null;
    if (discoveryId) {
      const mine = await tx.select().from(t.playerDiscoveries).where(and(eq(t.playerDiscoveries.playerId, ctx.playerId), eq(t.playerDiscoveries.discoveryId, discoveryId)));
      const d = discoveryById(discoveryId);
      if (!mine.length || !d) throw new GameError("You can only share your own discoveries.");
      card = { title: d.title, location: d.kind === "signal" ? "Signal" : "Planet survey" };
    }
    await tx.insert(t.messages).values({ channelId: ch, authorId: ctx.playerId, authorAlias: ctx.alias, body, card });
    await tx.insert(t.channelMembers).values({ channelId: ch, playerId: ctx.playerId, lastReadAt: new Date() })
      .onConflictDoUpdate({ target: [t.channelMembers.channelId, t.channelMembers.playerId], set: { lastReadAt: new Date() } });
  }, 120);
}

export async function markRead(channelId: string): Promise<void> {
  const ch = z.uuid().parse(channelId);
  const userId = await currentUserId();
  if (!userId) return;
  const [c] = await db.select().from(t.channels).where(eq(t.channels.id, ch));
  if (!c) return;
  if (c.kind === "public") {
    await db.insert(t.channelMembers).values({ channelId: ch, playerId: userId, lastReadAt: new Date() })
      .onConflictDoUpdate({ target: [t.channelMembers.channelId, t.channelMembers.playerId], set: { lastReadAt: new Date() } });
  } else {
    await db.update(t.channelMembers).set({ lastReadAt: new Date() }).where(and(eq(t.channelMembers.channelId, ch), eq(t.channelMembers.playerId, userId)));
  }
}

export async function openDm(alias: string): Promise<Result> {
  const a = z.string().min(1).max(16).parse(alias);
  return act("dm", async (tx, ctx) => {
    const [other] = await tx.select().from(t.profiles).where(sql`lower(${t.profiles.alias}) = lower(${a})`);
    if (!other || other.id === ctx.playerId) throw new GameError("No such player.");
    const key = [ctx.playerId, other.id].sort().join(":");
    const [existing] = await tx.select().from(t.channels).where(eq(t.channels.dmKey, key));
    if (existing) return;
    const [c] = await tx.insert(t.channels).values({ kind: "dm", name: "dm", dmKey: key }).returning();
    await tx.insert(t.channelMembers).values([{ channelId: c.id, playerId: ctx.playerId }, { channelId: c.id, playerId: other.id }]);
  });
}

const orgSchema = z.object({
  name: z.string().trim().min(3).max(32).regex(/^[\p{L}\p{N} '\-]+$/u, "Letters, numbers, spaces and dashes only."),
  tag: z.string().trim().regex(/^[A-Za-z0-9]{3,4}$/, "Tag must be 3–4 letters or digits."),
  description: z.string().trim().max(280),
});

export async function createOrg(input: { name: string; tag: string; description: string }): Promise<Result> {
  const parsed = orgSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid organization." };
  const o = parsed.data;
  return act("org-create", async (tx, ctx) => {
    const [me] = await tx.select().from(t.profiles).where(eq(t.profiles.id, ctx.playerId));
    if (me.orgId) throw new GameError("Leave your current organization first.");
    const clash = await tx.select().from(t.organizations).where(sql`lower(${t.organizations.name}) = lower(${o.name}) or lower(${t.organizations.tag}) = lower(${o.tag})`);
    if (clash.length) throw new GameError("That name or tag is taken.");
    if (!canPay(ctx.stock, ORG_COST)) throw new GameError("Founding an organization costs 500 Metals.");
    ctx.stock = pay(ctx.stock, ORG_COST);
    await savePlanet(tx, ctx);
    const [c] = await tx.insert(t.channels).values({ kind: "org", name: `#${o.tag.toLowerCase()}` }).returning();
    const [org] = await tx.insert(t.organizations).values({ name: o.name, tag: o.tag.toUpperCase(), description: o.description, founderId: ctx.playerId, channelId: c.id }).returning();
    await tx.update(t.channels).set({ orgId: org.id }).where(eq(t.channels.id, c.id));
    await tx.update(t.profiles).set({ orgId: org.id }).where(eq(t.profiles.id, ctx.playerId));
    await tx.insert(t.channelMembers).values({ channelId: c.id, playerId: ctx.playerId });
    await tx.insert(t.archive).values({ kind: "org", text: `${ctx.alias} founded ${org.name} [${org.tag}].`, at: new Date(), actorId: ctx.playerId });
  });
}

export async function joinOrg(orgId: string): Promise<Result> {
  const id = z.uuid().parse(orgId);
  return act("org-join", async (tx, ctx) => {
    const [me] = await tx.select().from(t.profiles).where(eq(t.profiles.id, ctx.playerId));
    if (me.orgId) throw new GameError("Leave your current organization first.");
    const [org] = await tx.select().from(t.organizations).where(eq(t.organizations.id, id));
    if (!org) throw new GameError("No such organization.");
    await tx.update(t.profiles).set({ orgId: org.id }).where(eq(t.profiles.id, ctx.playerId));
    await tx.insert(t.channelMembers).values({ channelId: org.channelId, playerId: ctx.playerId }).onConflictDoNothing();
    await tx.insert(t.archive).values({ kind: "org", text: `${org.name} [${org.tag}] welcomed ${ctx.alias}.`, at: new Date(), actorId: ctx.playerId });
  });
}

export async function leaveOrg(): Promise<Result> {
  return act("org-leave", async (tx, ctx) => {
    const [me] = await tx.select().from(t.profiles).where(eq(t.profiles.id, ctx.playerId));
    if (!me.orgId) throw new GameError("You're not in an organization.");
    const [org] = await tx.select().from(t.organizations).where(eq(t.organizations.id, me.orgId));
    await tx.update(t.profiles).set({ orgId: null }).where(eq(t.profiles.id, ctx.playerId));
    if (org) await tx.delete(t.channelMembers).where(and(eq(t.channelMembers.channelId, org.channelId), eq(t.channelMembers.playerId, ctx.playerId)));
  });
}

export async function updateProfile(input: { bio?: string; planetName?: string }): Promise<Result> {
  const bio = input.bio === undefined ? undefined : z.string().trim().max(280).parse(input.bio);
  const planetName = input.planetName === undefined ? undefined : z.string().trim().min(2).max(24).regex(/^[\p{L}\p{N} '\-]+$/u).parse(input.planetName);
  return act("profile", async (tx, ctx) => {
    if (bio !== undefined) await tx.update(t.profiles).set({ bio }).where(eq(t.profiles.id, ctx.playerId));
    if (planetName !== undefined) {
      const [p] = await tx.select().from(t.planets).where(eq(t.planets.id, ctx.planetId));
      if (p.renamed) throw new GameError("You can rename your planet only once.");
      await tx.update(t.planets).set({ name: planetName, renamed: true }).where(eq(t.planets.id, ctx.planetId));
    }
  });
}

export async function markNotificationsRead(): Promise<void> {
  const userId = await currentUserId();
  if (!userId) return;
  await db.update(t.notifications).set({ readAt: new Date() }).where(and(eq(t.notifications.playerId, userId), sql`read_at is null`));
}


