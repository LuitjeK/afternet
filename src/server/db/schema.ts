// Database schema (source of truth). Static universe content lives in src/game/content.ts;
// the database stores only what changes: players, their planets, queues, missions, knowledge, chat.

import { sql } from "drizzle-orm";
import {
  bigserial, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const universe = pgTable("universe", {
  id: integer("id").primaryKey().default(1),
  startedAt: ts("started_at").notNull().defaultNow(),
  meridianRevealedAt: ts("meridian_revealed_at"),
});

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(), // = auth.users.id
  alias: text("alias").notNull(),
  bio: text("bio").notNull().default(""),
  reputation: integer("reputation").notNull().default(0),
  orgId: uuid("org_id"),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("profiles_alias_lower").on(sql`lower(${t.alias})`)]);

export const planets = pgTable("planets", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  systemId: text("system_id").notNull(),
  slot: integer("slot").notNull(),
  name: text("name").notNull(),
  metals: doublePrecision("metals").notNull(),
  minerals: doublePrecision("minerals").notNull(),
  data: doublePrecision("data").notNull(),
  resourcesAt: ts("resources_at").notNull(),
  renamed: boolean("renamed").notNull().default(false),
}, (t) => [uniqueIndex("planets_slot").on(t.systemId, t.slot), uniqueIndex("planets_owner").on(t.ownerId)]);

export const buildings = pgTable("buildings", {
  planetId: uuid("planet_id").notNull().references(() => planets.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  level: integer("level").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.planetId, t.type] })]);

export const research = pgTable("research", {
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  tech: text("tech").notNull(),
  level: integer("level").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.playerId, t.tech] })]);

export const queueItems = pgTable("queue_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // building | research | probe
  target: text("target").notNull(),
  targetLevel: integer("target_level").notNull(),
  cost: jsonb("cost").notNull(),
  startedAt: ts("started_at").notNull(),
  finishesAt: ts("finishes_at").notNull(),
  status: text("status").notNull().default("active"), // active | done | cancelled
}, (t) => [
  uniqueIndex("queue_one_active").on(t.playerId, t.kind).where(sql`status = 'active'`),
  index("queue_due").on(t.status, t.finishesAt),
]);

export const probes = pgTable("probes", {
  id: uuid("id").primaryKey().defaultRandom(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("docked"), // docked | in_flight | lost
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const missions = pgTable("missions", {
  id: uuid("id").primaryKey().defaultRandom(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  probeId: uuid("probe_id").notNull().references(() => probes.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // scan | survey | investigate
  targetType: text("target_type").notNull(), // system | planet | signal
  targetId: text("target_id").notNull(),
  systemId: text("system_id").notNull(),
  seed: integer("seed").notNull(),
  launchedAt: ts("launched_at").notNull(),
  arrivesAt: ts("arrives_at").notNull(),
  status: text("status").notNull().default("in_flight"), // in_flight | resolved
  result: jsonb("result"),
  resolvedAt: ts("resolved_at"),
}, (t) => [index("missions_due").on(t.status, t.arrivesAt), index("missions_player").on(t.playerId, t.launchedAt)]);

export const knowledge = pgTable("knowledge", {
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  subjectType: text("subject_type").notNull(), // system | planet | signal
  subjectId: text("subject_id").notNull(),
  state: text("state").notNull(), // detected | scanned | surveyed
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.playerId, t.subjectType, t.subjectId] })]);

export const playerDiscoveries = pgTable("player_discoveries", {
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  discoveryId: text("discovery_id").notNull(),
  missionId: uuid("mission_id").notNull(),
  isFirst: boolean("is_first").notNull(),
  discoveredAt: ts("discovered_at").notNull(),
}, (t) => [primaryKey({ columns: [t.playerId, t.discoveryId] }), uniqueIndex("player_discoveries_mission").on(t.missionId)]);

export const firstDiscoveries = pgTable("first_discoveries", {
  discoveryId: text("discovery_id").primaryKey(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  at: ts("at").notNull(),
});

export const firstScans = pgTable("first_scans", {
  systemId: text("system_id").primaryKey(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  at: ts("at").notNull(),
});

export const worldEvents = pgTable("world_events", {
  id: text("id").primaryKey(), // from WORLD_EVENTS, fired once
  firedAt: ts("fired_at").notNull(),
});

export const archive = pgTable("archive", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  kind: text("kind").notNull(), // first | event | org | system | join
  actorId: uuid("actor_id"),
  text: text("text").notNull(),
  at: ts("at").notNull(),
}, (t) => [index("archive_at").on(t.at)]);

export const notifications = pgTable("notifications", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  at: ts("at").notNull(),
  readAt: ts("read_at"),
});

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  tag: text("tag").notNull(),
  description: text("description").notNull().default(""),
  founderId: uuid("founder_id").notNull(),
  channelId: uuid("channel_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("org_name").on(sql`lower(${t.name})`), uniqueIndex("org_tag").on(sql`lower(${t.tag})`)]);

export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(), // public | org | dm
  name: text("name").notNull(),
  orgId: uuid("org_id"),
  dmKey: text("dm_key").unique(),
});

export const channelMembers = pgTable("channel_members", {
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  playerId: uuid("player_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  lastReadAt: ts("last_read_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.channelId, t.playerId] })]);

export const messages = pgTable("messages", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  channelId: uuid("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  authorId: uuid("author_id"),
  authorAlias: text("author_alias"),
  body: text("body").notNull(),
  card: jsonb("card"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("messages_channel").on(t.channelId, t.id)]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull(),
});
