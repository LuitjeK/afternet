import "server-only";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { schema as t, type Tx } from "../db";
import type { PlayerCtx } from "./engine";
import type { Snapshot, KnowledgeState } from "@/game/snapshot";
import { DISCOVERIES, LANES, PLANETS, SIGNALS, SYSTEMS, discoveryById, planetById, signalById, systemById } from "@/game/content";
import { kkey, signalActive, stormActive } from "@/game/missions";

const TIERS: [string, number][] = [["Archivist", 150], ["Cartographer", 75], ["Surveyor", 25], ["Drifter", 0]];
export const titleFor = (rep: number) => TIERS.find(([, at]) => rep >= at)![0];

function locationOf(kind: string, targetId: string) {
  if (kind === "scan") return systemById(targetId)?.name ?? targetId;
  if (kind === "survey") { const p = planetById(targetId); return p ? `${systemById(p.systemId)?.name} · ${p.name}` : targetId; }
  const s = signalById(targetId); return s ? `${systemById(s.systemId)?.name} · signal` : targetId;
}

export async function buildSnapshot(tx: Tx, ctx: PlayerCtx, lastVisit: number): Promise<Snapshot> {
  const now = Date.now();
  const [me] = await tx.select().from(t.profiles).where(eq(t.profiles.id, ctx.playerId));
  const [planet] = await tx.select().from(t.planets).where(eq(t.planets.id, ctx.planetId));
  const queues = await tx.select().from(t.queueItems).where(and(eq(t.queueItems.playerId, ctx.playerId), eq(t.queueItems.status, "active")));
  const probes = await tx.select().from(t.probes).where(eq(t.probes.playerId, ctx.playerId));
  const missions = await tx.select().from(t.missions).where(eq(t.missions.playerId, ctx.playerId)).orderBy(desc(t.missions.launchedAt)).limit(40);
  const scans = await tx.select().from(t.firstScans);
  const journal = await tx.select().from(t.playerDiscoveries).where(eq(t.playerDiscoveries.playerId, ctx.playerId)).orderBy(desc(t.playerDiscoveries.discoveredAt));
  const archive = await tx.select().from(t.archive).orderBy(desc(t.archive.at), desc(t.archive.id)).limit(40);
  const notes = await tx.select().from(t.notifications).where(eq(t.notifications.playerId, ctx.playerId)).orderBy(desc(t.notifications.at)).limit(20);
  const players = await tx.select().from(t.profiles);
  const owned = await tx.select({ ownerId: t.planets.ownerId, systemId: t.planets.systemId, slot: t.planets.slot, name: t.planets.name }).from(t.planets);
  const orgs = await tx.select().from(t.organizations);
  const [{ n: fragmentsFound }] = await tx.select({ n: sql<number>`count(distinct ${t.playerDiscoveries.discoveryId})::int` }).from(t.playerDiscoveries)
    .where(inArray(t.playerDiscoveries.discoveryId, DISCOVERIES.filter((d) => d.fragment).map((d) => d.id)));

  // channels: public + my memberships
  const memberships = await tx.select().from(t.channelMembers).where(eq(t.channelMembers.playerId, ctx.playerId));
  const chans = await tx.select().from(t.channels).where(or(eq(t.channels.kind, "public"), inArray(t.channels.id, memberships.length ? memberships.map((m) => m.channelId) : ["00000000-0000-0000-0000-000000000000"])));
  const dmPartners = await tx.select().from(t.channelMembers).where(inArray(t.channelMembers.channelId, chans.filter((c) => c.kind === "dm").map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")));
  const messages: Snapshot["messages"] = {};
  const channels: Snapshot["channels"] = [];
  for (const c of chans) {
    const rows = await tx.select().from(t.messages).where(eq(t.messages.channelId, c.id)).orderBy(desc(t.messages.id)).limit(80);
    messages[c.id] = rows.reverse().map((m) => ({ id: m.id, at: m.createdAt.getTime(), from: m.authorAlias ?? undefined, text: m.body, card: (m.card as { title: string; location: string } | null) ?? undefined }));
    const lastRead = memberships.find((m) => m.channelId === c.id)?.lastReadAt.getTime() ?? lastVisit;
    const unread = rows.filter((m) => m.createdAt.getTime() > lastRead && m.authorId !== ctx.playerId).length;
    let label = c.name;
    if (c.kind === "dm") {
      const other = dmPartners.find((m) => m.channelId === c.id && m.playerId !== ctx.playerId);
      label = players.find((p) => p.id === other?.playerId)?.alias ?? "direct";
    }
    channels.push({ id: c.id, kind: c.kind as "public", label, unread });
  }
  channels.sort((a, b) => ["public", "org", "dm"].indexOf(a.kind) - ["public", "org", "dm"].indexOf(b.kind));

  const k = ctx.knowledge;
  const st = (type: "system" | "planet" | "signal", id: string) => k[kkey(type, id)] as KnowledgeState | undefined;
  const aliasOf = (id: string) => players.find((p) => p.id === id)?.alias ?? "unknown";
  const org = me.orgId ? orgs.find((o) => o.id === me.orgId) : null;

  // Home planets of players in systems I've scanned are visible on the map.
  const homePlanets = owned.filter((p) => st("system", p.systemId) === "scanned" || st("system", p.systemId) === "surveyed")
    .map((p) => ({ id: `home-${p.ownerId}`, systemId: p.systemId, name: p.name, kind: "Inhabited", state: "surveyed" as KnowledgeState, owner: aliasOf(p.ownerId) }));

  return {
    serverNow: now,
    me: { id: me.id, alias: me.alias, bio: me.bio, reputation: me.reputation, title: titleFor(me.reputation), joined: me.createdAt.toISOString().slice(0, 10), org: org ? { id: org.id, tag: org.tag, name: org.name } : null },
    planet: { id: planet.id, name: planet.name, systemId: planet.systemId, systemName: systemById(planet.systemId)?.name ?? "", slot: planet.slot, renamed: planet.renamed },
    stock: ctx.stock,
    stockAt: ctx.at,
    levels: ctx.levels,
    tech: ctx.tech,
    queues: queues.map((q) => ({ id: q.id, kind: q.kind as "building", target: q.target, targetLevel: q.targetLevel, startedAt: q.startedAt.getTime(), finishesAt: q.finishesAt.getTime() })),
    probes: probes.filter((p) => p.status !== "lost").map((p) => ({ id: p.id, name: p.name, status: p.status as "docked" })),
    probesLost: probes.filter((p) => p.status === "lost").length,
    missions: missions.filter((m) => m.status === "in_flight").map((m) => ({
      id: m.id, kind: m.kind as "scan", targetId: m.targetId, label: locationOf(m.kind, m.targetId), systemId: m.systemId,
      probe: probes.find((p) => p.id === m.probeId)?.name ?? "probe", launchedAt: m.launchedAt.getTime(), arrivesAt: m.arrivesAt.getTime(),
    })),
    reports: missions.filter((m) => m.status === "resolved" && m.result).map((m) => {
      const r = m.result as { title: string; body: string; decoded?: string; reward: Record<string, number>; probeLost: boolean; isFirst: boolean };
      const discoveryId = m.kind === "survey" ? planetById(m.targetId)?.discovery : m.kind === "investigate" ? signalById(m.targetId)?.discovery : undefined;
      return { id: m.id, kind: m.kind, ...r, at: m.arrivesAt.getTime(), location: locationOf(m.kind, m.targetId), discoveryId };
    }),
    map: {
      systems: SYSTEMS.filter((s) => s.region !== "hidden" || st("system", s.id)).map((s) => ({
        id: s.id, name: s.name, x: s.x, y: s.y, star: s.star, region: s.region, state: st("system", s.id) ?? "unknown",
        charted: scans.some((x) => x.systemId === s.id), storm: stormActive(s.id, ctx.universeStart, now),
      })),
      lanes: LANES.filter(([a, b]) => (systemById(a)?.region !== "hidden" || st("system", a)) && (systemById(b)?.region !== "hidden" || st("system", b))),
      planets: [
        ...PLANETS.filter((p) => st("planet", p.id)).map((p) => ({ id: p.id, systemId: p.systemId, name: p.name, kind: p.kind, state: st("planet", p.id)! })),
        ...homePlanets,
      ],
      signals: SIGNALS.filter((s) => st("signal", s.id) && (st("signal", s.id) === "surveyed" || signalActive(s, ctx.universeStart, now))).map((s) => ({
        id: s.id, systemId: s.systemId, label: s.label, strength: s.strength, state: st("signal", s.id)!,
        fading: s.untilDay !== undefined && (now - ctx.universeStart) / 86_400_000 > s.untilDay - 2,
      })),
    },
    homeSystem: planet.systemId,
    universeDay: Math.floor((now - ctx.universeStart) / 86_400_000) + 1,
    archive: archive.map((a) => ({ id: a.id, kind: a.kind, text: a.text, at: a.at.getTime() })),
    notifications: notes.map((n) => ({ id: n.id, text: n.text, at: n.at.getTime(), read: !!n.readAt })),
    journal: journal.map((j) => {
      const d = discoveryById(j.discoveryId);
      const where = PLANETS.find((p) => p.discovery === j.discoveryId) ?? SIGNALS.find((s) => s.discovery === j.discoveryId);
      return { discoveryId: j.discoveryId, title: d?.title ?? j.discoveryId, isFirst: j.isFirst, at: j.discoveredAt.getTime(), location: where ? systemById(where.systemId)?.name ?? "" : "" };
    }),
    players: players.map((p) => ({ id: p.id, alias: p.alias, reputation: p.reputation, org: orgs.find((o) => o.id === p.orgId)?.tag, lastSeen: p.lastSeenAt.getTime() })).sort((a, b) => b.reputation - a.reputation),
    channels,
    messages,
    orgs: orgs.map((o) => ({ id: o.id, tag: o.tag, name: o.name, description: o.description, founder: aliasOf(o.founderId), members: players.filter((p) => p.orgId === o.id).map((p) => p.alias), createdAt: o.createdAt.getTime() })),
    fragmentsFound,
    lastVisit,
  };
}


