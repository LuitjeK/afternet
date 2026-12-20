# AFTERNET — First Contact · Development Proposal (summary)

Read this first. Details: PRODUCT_SPEC.md, GAME_DESIGN.md, TECHNICAL_ARCHITECTURE.md, DATABASE_SCHEMA.md, ROADMAP.md.

## In one paragraph
A 14-day, invite-only test universe for 5–15 players: one galaxy of 12 hand-placed systems, one home planet each, four resources, 6 buildings, 8 research projects, probes with three mission types, ~30 handwritten discoveries with a small shared story arc, IRC-style chat with DMs, and minimal organizations. No combat. Built as one Next.js + TypeScript app on Supabase (Postgres, Auth, Realtime), hosted on Vercel. About 20–28 build days to a testable universe.

## Where I'm challenging the brief
1. **No combat in this test.** It's the biggest source of complexity and of "must be online" pressure. Test whether discovery alone brings people back.
2. **Content is the product.** ~30 discoveries + a story arc + scheduled world events are what make "something new to discover" true. They get their own milestone.
3. **SVG instead of PixiJS** for 12 systems.
4. **No tick loop.** State is settled from timestamps when touched, plus a per-minute safety sweep. Fewer moving parts, offline production for free.
5. **DMs are in scope** because chat is channel-based; a DM is a two-person channel.
6. **Phase 2 builds the real app** with mock data, not a throwaway mockup.
7. **Energy is a balance, not a stockpile**, which creates a planning decision instead of a fourth number.

## Decisions I need from you
1. Combat-free First Contact: agree?
2. Test length and speed: 14 days with short timers (minutes to hours)?
3. UI language: English?
4. Hosting accounts: you create Supabase + Vercel accounts (owned by you), I prepare everything; nothing is created without your go.
5. Code: a new private GitHub repo `afternet` under your account?
6. ~~Backups/email~~ **Decided 2026-12-20: everything stays free.** Supabase Free + Vercel Hobby, nightly pg_dump via GitHub Actions, Supabase's built-in email. Kevin tests solo first; inviting 5–15 testers comes later.

## Next step after approval
Create the repo and app skeleton, commit these docs, then start Phase 2.1 (design system + app shell) and show you the look before anything else.
