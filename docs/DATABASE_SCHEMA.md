# AFTERNET — First Contact · Database Schema

Status: **proposal**. PostgreSQL (Supabase). Final source of truth will be `src/server/db/schema.ts` (Drizzle). All tables have RLS enabled; "Client access" says what a logged-in browser may **read**. Clients never write directly; all writes go through server actions.

Conventions: `uuid` primary keys (except static content, which uses readable text keys), `timestamptz` everywhere, numeric game amounts as `double precision` for stockpiles (rounded down in UI), integers for levels.

## Identity

### `profiles`
| column | type | notes |
|---|---|---|
| id | uuid PK | = `auth.users.id` |
| alias | citext UNIQUE | 3–16 chars, `^[A-Za-z0-9_-]+$` |
| bio | text | ≤ 280 chars |
| reputation | int default 0 | denormalized, recomputed on discovery |
| org_id | uuid FK → organizations null | one org per player |
| is_admin | bool default false | |
| created_at, last_seen_at | timestamptz | |

Client access: all logged-in users can read (public profile).

### `invites`
`code text PK, created_by uuid, used_by uuid null, used_at timestamptz null, expires_at timestamptz`. Client access: none.

## Universe (static content, seeded)

### `systems`
| column | type | notes |
|---|---|---|
| id | text PK | e.g. `vey` |
| name | text | "Vey" |
| x, y | int | map position 0–1000 |
| star_class | text | cosmetic |
| region | text | `settled` / `frontier` / `hidden` |
| hidden_until_event | text null | e.g. Null Meridian |

### `lanes`
`system_a text, system_b text, PK(system_a, system_b)` — undirected jump graph.

### `planets`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| system_id | text FK | |
| slot | int | orbit position |
| name | text | |
| kind | text | `home`, `barren`, `oceanic`, `glass`… |
| owner_id | uuid FK → profiles null | set for home planets |
| discovery_id | text FK → discoveries null | what a survey reveals |
| metals, minerals, data | double precision | **home planets only** |
| resources_at | timestamptz | timestamp the amounts are valid at |
| renamed | bool default false | |
UNIQUE(system_id, slot). Client access: owner reads full row; others read via a `planets_public` view (no resources).

### `signals`
`id text PK, system_id text FK, strength int (1–3), discovery_id text FK, active_from timestamptz, active_until timestamptz null`.

### `discoveries` (content)
`id text PK, kind text (planet|signal|hazard|fragment), title text, body text, reward jsonb ({metals, minerals, data}), first_bonus jsonb, unlocks jsonb null`. Client access: only via `player_discoveries` join (no spoilers).

## Economy

### `buildings`
`planet_id uuid FK, type text, level int, PK(planet_id, type)`.

### `research`
`player_id uuid FK, tech text, level int, PK(player_id, tech)`.

### `queue_items` (builds, research, probe construction)
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| player_id | uuid FK | |
| planet_id | uuid FK | |
| kind | text | `building` / `research` / `probe` |
| target | text | building type / tech id |
| target_level | int | |
| cost | jsonb | what was paid (for cancel refunds) |
| started_at, finishes_at | timestamptz | |
| status | text | `active` / `done` / `cancelled` |
Partial unique index: one `active` item per (player_id, kind) → enforces single build/research queue at DB level.

### `probes`
`id uuid PK, player_id uuid FK, status text (docked|in_flight|lost), created_at`.

## Exploration

### `player_knowledge`
| column | type | notes |
|---|---|---|
| player_id | uuid FK | |
| subject_type | text | `system` / `planet` / `signal` |
| subject_id | text | |
| state | text | `detected` / `scanned` / `surveyed` |
| updated_at | timestamptz | |
PK(player_id, subject_type, subject_id). Absence = unknown. Client access: own rows (+ org members' rows).

### `missions`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| player_id | uuid FK | |
| probe_id | uuid FK | |
| kind | text | `scan` / `survey` / `investigate` |
| target_type, target_id | text | |
| seed | int | roll fixed at launch |
| launched_at, arrives_at | timestamptz | |
| status | text | `in_flight` / `resolved` / `failed` |
| result | jsonb null | report shown to player |
| resolved_at | timestamptz null | |
Index on (status, arrives_at) for the sweep. Resolution guarded by `UPDATE … WHERE status='in_flight' RETURNING`.

### `player_discoveries`
`player_id, discovery_id, mission_id UNIQUE, is_first bool, discovered_at, PK(player_id, discovery_id)`. `mission_id UNIQUE` makes double rewards impossible.

### `first_discoveries`
`discovery_id text PK, player_id uuid, at timestamptz` — PK guarantees exactly one first discoverer, race-free.

## World

### `world_events`
`id uuid PK, kind text, payload jsonb, fires_at timestamptz null, trigger text null, fired_at timestamptz null`. Fired by the cron sweep (`fired_at IS NULL AND fires_at ≤ now()`), or by a trigger condition (e.g. fragments ≥ 5).

### `archive_entries` (universe log)
`id bigserial PK, kind text, actor_id uuid null, subject jsonb, text text, created_at`. Client access: all logged-in users read. Realtime-enabled.

### `notifications` (in-app only)
`id bigserial, player_id, kind, payload jsonb, read_at null, created_at`. Client access: own rows. Realtime-enabled.

## Communication

### `channels`
`id uuid PK, kind text (public|org|dm), name text, org_id uuid null, dm_key text UNIQUE null` (`dm_key` = sorted pair of player ids, prevents duplicate DM channels).

### `channel_members`
`channel_id, player_id, last_read_at, PK(channel_id, player_id)`. Public channel: implicit (no rows needed).

### `messages`
`id bigserial PK, channel_id uuid FK, author_id uuid FK null (null = system), body text (≤ 500), attachment jsonb null (discovery card), created_at`. Index (channel_id, id desc). Client access: public channel, or channels you're a member of. Realtime-enabled.

## Organizations

### `organizations`
`id uuid PK, name citext UNIQUE, tag citext UNIQUE (3–4 chars), description text, founder_id uuid, channel_id uuid, created_at`.
Membership is `profiles.org_id` (one org per player) — no separate members table needed in v1.

## Ops (Phase 4)

- `rate_limits (key text PK, window_start timestamptz, count int)`
- `feedback (id, player_id, page text, body text, created_at)`
- `analytics_events (id bigserial, player_id, event text, props jsonb, at)`
- `admin_audit (id, admin_id, action, payload, at)` — every admin change is logged.

## Entity overview

```
auth.users 1─1 profiles ─┬─1 planets(home) ─┬─* buildings
                         │                  └─* queue_items
                         ├─* research
                         ├─* probes ─* missions ─0..1 player_discoveries
                         ├─* player_knowledge
                         ├─0..1 organizations ─1 channels(org)
                         └─* messages *─1 channels ─* channel_members
systems ─* planets / signals ── discoveries (content)
world_events → archive_entries
```

~20 tables, 6 of them static content or ops. Small enough to understand in one sitting.
