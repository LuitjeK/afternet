# Deploying First Contact (free tier)

Everything runs on free plans: Supabase Free (database, auth, realtime), Vercel Hobby (app), GitHub Actions (migrations).
Secrets live only in Vercel and GitHub settings. Never in git, never in chat.

## 1. Supabase (once)
1. Create project `afternet` (any EU region).
2. Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
   Accounts are created by the server after checking the invite code, so public sign-up is not needed.
3. Note from **Connect** (top bar): the *Session pooler* string (for GitHub) and the *Transaction pooler* string (for Vercel), with your DB password filled in.
4. Note from Project Settings → API Keys: Project URL, publishable key, secret key.

## 2. GitHub (once)
Repo → Settings → Secrets and variables → Actions → New repository secret:
- `SUPABASE_DB_URL` = Session pooler connection string.

Then Actions → "Database migrations" → Run workflow. This creates all tables. Future schema changes apply automatically on push.

## 3. Vercel (once)
1. Sign up with GitHub, Add New → Project → import `afternet`.
2. Environment variables:
   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Transaction pooler string (port 6543) |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key |
   | `SUPABASE_SECRET_KEY` | secret key (server-only) |
   | `SIGNUP_CODE` | an invite code you choose |
3. Deploy. Every push to `main` redeploys.

## Notes
- The universe clock (day 1) starts when the first migration runs.
- Supabase Free pauses a project after 7 days without activity; playing counts as activity.
- Local development: `npx supabase start`, copy `.env.example` to `.env.local` with the local values, `npm run dev`. End-to-end test: `node tests/e2e/loop.mjs` (local only; it edits timestamps).
