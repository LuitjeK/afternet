# Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | No combat in First Contact; English UI; short timers | Approved defaults (Kevin) |
| 2026-12-20 | Everything on free tiers; Kevin tests solo first | Kevin |
| 2026-12-20 | SVG galaxy map instead of PixiJS | 13 systems don't need WebGL; simpler on mobile |
| 2026-12-20 | Game client is one hash-routed shell (`/#galaxy`) | Chat dock and realtime subscriptions survive navigation |
| 2026-12-20 | **No scheduler/cron.** Each request runs a cheap "sweep" (world events + every player with something due), then settles the player | The universe still advances while you're offline (results carry their real timestamps); removes pg_cron/pg_net and a whole class of job failures. Revisit if player count grows past ~100 |
| 2026-12-20 | Universe content (systems, discoveries, events) lives in code (`src/game/content.ts`), server-only | Versioned with the game, no spoilers sent to browsers, no seed step. DB stores only what changes |
| 2026-12-20 | Accounts created server-side with the secret key after checking the invite code; public sign-up disabled | Invite code can't be bypassed; no confirmation emails (avoids Supabase's email limits) |
| 2026-12-20 | New players start with Solar Array 1 and Probe Bay 1 + one probe | A first mine works immediately and the first mission can launch within minutes |
| 2026-12-20 | Next.js Cache Components disabled | Every game page is per-player and dynamic |
| 2026-12-20 | **Pivot: singleplayer first.** Runs fully in the browser, saves to localStorage, no Supabase/Vercel/accounts. Speed control 1×/10×/60× (time while closed counts at 1×). Save codes move a game between devices | Kevin found multiplayer + live timers too much for the first version. The multiplayer build is kept on the `multiplayer` branch |
