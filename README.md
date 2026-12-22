# AFTERNET

A space strategy game that runs entirely in your browser: build a realm in Sector 7 while the Remnant tries to take it back.

**Current version: singleplayer.** Your universe saves in the browser (localStorage), time keeps running while the page is closed, and a speed control (1×, 10×, 60×) makes testing quick. A save code moves a game to another device. The earlier multiplayer build (Supabase, chat, organizations) lives on the [`multiplayer`](../../tree/multiplayer) branch.

## Run

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # game rules
./scripts/build-page.sh  # static, relocatable build in ./page
```

## Layout

- `src/game/` game rules, all pure functions: `config.ts` and `economy.ts` (production), `storage.ts` (browser save and game clock), `frontier/` (everything in the sector)
- `src/components/` UI: `Shell.tsx`, shared pieces, `frontier/` (the screens)
- `docs/` [the rules](docs/FRONTIER.md) and [why they are what they are](docs/DECISIONS.md); `docs/archive/` holds older plans
