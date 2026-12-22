# AFTERNET — First Contact · Technical Architecture

Status: **proposal, awaiting approval** before any infrastructure is created.

## 1. Recommended stack

| Layer | Choice | Verdict on your suggestion |
|---|---|---|
| App | **Next.js 16 (App Router) + React + TypeScript** | Keep. One codebase for UI + server actions; deploys anywhere. |
| Database | **PostgreSQL on Supabase** | Keep. Real Postgres, transactions, RLS, cron. |
| Auth | **Supabase Auth** (email + password, invite code) | Keep. Use password signup, not magic links (see risks: email limits). |
| Realtime | **Supabase Realtime** (chat, presence) | Keep. Saves us running a websocket server. |
| Galaxy map | **SVG in React** (+ CSS transitions) | **Change** from PixiJS. 12 systems don't need WebGL; SVG is sharper, accessible, simpler on mobile, zero dependencies. |
| Styling | Tailwind CSS v4 + CSS variables for the palette | Fast, consistent, no component library look. |
| DB access (server) | **Drizzle ORM** over a direct Postgres connection | Typed queries and real transactions with row locks (`SELECT … FOR UPDATE`), which the Supabase JS client can't do. |
| Validation | Zod | Every server action input. |
| Scheduler | **Supabase pg_cron** calling a DB function every minute | Built in, no extra service. |
| Tests | Vitest (game engine), Playwright (one loop smoke test) | |
| Hosting | **Vercel** (Hobby during test) + **Supabase** | Simplest way online; both have free tiers. |

Added dependencies are deliberately few: `drizzle-orm`, `postgres`, `zod`, `@supabase/ssr`, `@supabase/supabase-js`, `tailwindcss`. No state library, no UI kit, no PixiJS.

### Alternatives considered
- **All game logic as Postgres functions (RPC)**: very secure and atomic, but logic in PL/pgSQL is hard to test and iterate. Rejected; we use SQL only for the cron sweep.
- **Separate game server (Node/Go)**: cleaner long-term, but a second deployable and more ops for 15 testers. Revisit after First Contact.
- **Self-hosted Postgres + own auth**: more control, more work, no gain at this size.

## 2. Architecture overview

```
Browser (React)
  │  reads: server components (initial render)
  │  writes: server actions only  ──────────────┐
  │  realtime: Supabase channel (chat, presence,│
  │            "your mission finished" pings)   │
  ▼                                             ▼
Next.js server (Vercel)                    Game engine (pure TS)
  - auth check (Supabase session cookie)     src/game/*
  - zod validation                           no I/O, fully unit-tested
  - rate limit                               computes production, costs,
  - DB transaction:                          timers, mission outcomes
      lock planet row → settle → apply
  ▼
Postgres (Supabase)
  - game tables (RLS on, clients can't write)
  - pg_cron every minute: settle_due() + fire world events
```

Three clean layers, as requested: **UI** (`src/app`, `src/components`) → **game engine** (`src/game`, pure functions) → **data** (`src/server/db`, Drizzle schema + repositories).

## 3. How asynchronous gameplay works ("settle on touch")

No tick loop. Each planet stores its resource amounts **and the timestamp they were valid at** (`resources_at`). Anything with a finish time (build, research, mission) stores `finishes_at`.

`settle(planet, now)`:
1. Walk forward through every queue item with `finishes_at ≤ now` in time order.
2. For each segment, add production at the rates valid in that segment (rates change when a building completes).
3. Apply completions (building level up, research done, mission resolved).
4. Clamp to storage, write new amounts with `resources_at = now`.

This runs:
- at the start of every server action for that player (inside the transaction, with the planet row locked), and
- from the per-minute cron sweep for anything due, so the Archive, chat events and other players see results even if the owner is offline.

Because settle is a pure function of (state, now), it's identical in both paths and fully unit-testable, including "player offline for 3 days" cases.

The cron sweep calls a small authenticated endpoint (`/api/cron/settle`, secret header) **or** we implement the sweep as a Postgres function. Recommendation: endpoint, so there's one implementation of settle (TypeScript). Vercel Hobby cron runs only daily, so pg_cron + `pg_net` calls the endpoint every minute.

## 4. Security model

- **Never trust the client**: the client sends intents only (`upgradeBuilding(buildingType)`, `launchMission(probeId, target)`). Costs, times and outcomes are computed server-side.
- **RLS on every table.** Clients get **select-only** policies where realtime/read needs them (messages in channels you belong to, public profiles, Archive). No client insert/update/delete policies on game tables. All writes go through server actions with a server-only DB connection.
- **Service-role key and DB URL** only in server env vars, never `NEXT_PUBLIC_*`. A lint check fails the build if a server-only module is imported in a client component (`server-only` package).
- **Duplicate mission completion**: resolution is a single statement `UPDATE missions SET status='resolved' … WHERE id=$1 AND status='in_flight' RETURNING *`. Only the caller that gets a row applies rewards, inside the same transaction. Rewards also carry a unique `(mission_id)` constraint in the ledger.
- **Race conditions on spending**: `SELECT … FOR UPDATE` on the planet row per action, so two tabs can't double-spend.
- **Rate limiting**: a small `rate_limits` table (key, window_start, count) for chat (e.g. 10 msgs / 20 s) and actions (60 / min). No Redis needed at this scale.
- **Input validation**: Zod on every action; alias and org names checked against a regex + reserved word list; chat bodies length-limited and rendered as text (no HTML).
- **Invite-only signup**: invite code checked server-side before account creation.

## 5. Realtime

- Chat: insert via server action (validation + rate limit), clients subscribe to `messages` changes filtered by channel via Supabase Realtime (RLS-respecting).
- Presence: Supabase Realtime presence on a `universe` channel; `last_seen_at` updated on navigation for offline display.
- Personal events (mission resolved, build done): a `notifications` row (in-app only) streamed to the owner; shown as an unobtrusive line in the Command screen. No push, no email.

## 6. Project structure

```
afternet/
  docs/                    # these five documents + decisions log
  src/
    app/                   # Next.js routes
      (auth)/login, register
      (game)/command, planet, research, galaxy, explore, archive, comms, profile/[alias], org
      api/cron/settle/route.ts
      admin/               # Phase 4
    components/            # UI building blocks (Panel, Stat, Countdown, TerminalLine…)
    game/                  # PURE engine: config.ts, production.ts, settle.ts,
                           # costs.ts, missions.ts, discoveries/ (content as data)
    server/
      db/schema.ts         # Drizzle schema (source of truth)
      actions/             # server actions per domain
      queries/             # read models for screens
      auth.ts, rateLimit.ts
    lib/                   # small shared utils
  supabase/
    migrations/            # SQL generated by drizzle-kit + RLS policies + cron
    seed.sql               # universe: systems, planets, signals, world events
  tests/
    game/                  # Vitest unit tests
    e2e/loop.spec.ts       # Playwright: the 12-step loop
```

## 7. Environments

- **Local**: Supabase CLI (local Postgres + Auth in Docker) + `next dev`. Seed script creates the universe and 3 test accounts.
- **Preview/staging**: one Supabase project + Vercel preview deployments.
- **Test universe ("production" for testers)**: a second Supabase project + Vercel production. Created only with your approval.

## 8. Mobile

Responsive layouts from the start (Tailwind breakpoints). Galaxy map SVG supports pinch-zoom/pan via pointer events (~150 lines, no library). Comms becomes a full-screen tab on mobile.

## 9. Observability & ops (Phase 4)

- Errors: Vercel logs + a simple `error_log` table; optional Sentry free tier (ask first).
- Metrics: `analytics_events` table (player_id, event, props, at) — loop steps, sessions. Admin page shows a funnel and D1/D7 retention.
- Backups: Supabase Free has no downloadable backups. Options: (a) Supabase Pro ($25/mo, daily backups), or (b) nightly `pg_dump` via GitHub Actions to a private artifact. Decided: (b), everything stays on free tiers.
