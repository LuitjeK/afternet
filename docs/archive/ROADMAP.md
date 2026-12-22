# AFTERNET — First Contact · Roadmap

Status: **proposal**. Estimates are focused build days with me writing the code and you reviewing/playtesting. "Complexity": S < 1 day, M 1–3 days, L 3–5 days.

Every milestone ends with the 5-point report from the brief (built / works / tested / needs work / next) and a working deploy you can click through.

## Phase 1 — Product foundation (this proposal)
- [x] Concept review, missing decisions, architecture, schema, roadmap, risks
- [ ] **Your approval** of stack, scope and open decisions
- [ ] Create GitHub repo, Next.js skeleton, lint/test setup, docs committed (S)

## Phase 2 — Visual prototype (≈ 5–7 days)
Real Next.js app with a **mock data layer** (same shapes as the future DB), so nothing is thrown away.

| # | Milestone | Complexity |
|---|---|---|
| 2.1 | Design system: palette, type (Inter/IBM Plex Sans + JetBrains Mono), Panel, Stat, Countdown, TerminalLine, buttons; app shell (left rail desktop, bottom tabs mobile) | M |
| 2.2 | Command screen + Planet screen with sample data | M |
| 2.3 | Galaxy map (SVG, fog states, lanes, pan/zoom, system panel) | L |
| 2.4 | Exploration screen + mission report view | M |
| 2.5 | Comms (IRC-style channels, user list) + Profile + Archive | M |
| ✔ | **Checkpoint**: you click through every screen on desktop + phone; we adjust the look before building logic | |

## Phase 3 — Playable core (≈ 10–14 days)

| # | Milestone | Complexity |
|---|---|---|
| 3.1 | Supabase local setup, Drizzle schema, migrations, RLS, seed universe | M |
| 3.2 | Auth: invite code, register, alias, login, profile, home planet assignment | M |
| 3.3 | **Game engine** (pure TS): production, energy balance, costs, timers, `settle()` + unit tests incl. offline cases | L |
| 3.4 | Buildings & research: server actions, queues, cancel, UI wired to real data | M |
| 3.5 | Probes, missions, discoveries, knowledge/fog, Archive, first-discoverer logic + duplicate-resolution tests | L |
| 3.6 | Cron sweep (pg_cron → settle endpoint) + world events | M |
| 3.7 | Chat: channels, DMs, realtime, presence, share discovery card, rate limit | M |
| 3.8 | Organizations: create/join/leave, org channel, shared journals | S |
| 3.9 | **Content pass**: write ~30 discoveries + story arc + event schedule (you co-write; I draft) | M |
| ✔ | **Checkpoint**: Playwright test runs the full 12-step loop; you and 1–2 friends play on staging for 2–3 days | |

## Phase 3½ — Solo test by Kevin
Kevin plays alone on the free staging setup (a second test account can stand in for another player). Fix what he finds before investing in tester tooling.

## Phase 4 — Test readiness (≈ 4–6 days)

| # | Milestone | Complexity |
|---|---|---|
| 4.1 | Admin: players, invites, missions, world events editor, repair actions, audit log | M |
| 4.2 | Feedback button + analytics events + funnel/retention view | S |
| 4.3 | Error handling pass, empty states, loading states, onboarding hints ("first signal" tutorial) | M |
| 4.4 | Nightly pg_dump backup via GitHub Actions (free), env/secrets review, security checklist | S |
| 4.5 | Test accounts, invite codes, tester briefing page | S |
| ✔ | **Go-live** — only with your explicit approval | |

## Totals
Roughly **20–28 build days** from approval to inviting testers. Calendar time depends on your review rhythm; with reviews every 1–2 days, about 5–7 weeks.

## After First Contact (not now)
Decide based on test data: combat or not, trade, second planet, larger galaxy (PixiJS then), seasons/rounds, public signup.

## Biggest risks (and mitigations)

| Risk | Impact | Mitigation |
|---|---|---|
| **Discoveries feel thin** — the code works but nothing is surprising | Testers don't return; test fails for the wrong reason | Content is a milestone (3.9); story arc + scheduled world events; playtest with 1–2 friends before the real test |
| **Timer/settle bugs** (wrong production across offline gaps, double rewards) | Broken economy, distrust | Pure `settle()` with heavy unit tests; DB-level uniqueness on rewards; row locks |
| **Too few players online at once** → chat feels dead | Social layer never ignites | Async-friendly channels (history), Archive as shared feed, system messages for discoveries, invite testers who know each other |
| **Auth email limits**: Supabase's built-in email sender is limited to a few emails per hour | Testers can't register/reset password | Password signup with email confirmation off for invited users (no SMTP needed, stays free) |
| **Supabase Free**: pauses after 7 days of inactivity, no downloadable backups | Lost data or a paused universe | Decided: stay free. Nightly pg_dump; a scheduled ping keeps the project from pausing during the test |
| **Every-minute cron** on Vercel Hobby is not available (daily only) | Offline completions delayed | Use pg_cron + pg_net to call our endpoint; lazy settle covers gaps anyway |
| **Scope creep** (combat, market…) | Never ships | This doc is the contract; additions go to "After First Contact" |
| **Mobile galaxy map usability** | Half the testers struggle | List view fallback of systems next to the map |
