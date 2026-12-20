# AFTERNET — First Contact

A slow, mysterious space-exploration strategy game that runs entirely in your browser.

**Current version: singleplayer.** Your universe saves in the browser (localStorage), time keeps running while the page is closed, and a speed control (1×, 10×, 60×) makes testing quick. A save code moves a game to another device. The earlier multiplayer build (Supabase, chat, organizations) lives on the [`multiplayer`](../../tree/multiplayer) branch.

## Run

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # game rules
./scripts/build-page.sh  # static, relocatable build in ./page
```

## Layout

- `src/game/` game rules, all pure functions: `config.ts` (balance), `economy.ts` (production, settle), `missions.ts`, `content.ts` (the universe and its discoveries), `local.ts` (singleplayer engine on a JSON save), `storage.ts` (browser save + game clock)
- `src/components/` UI: `Shell.tsx`, `state.tsx`, `screens/*`
- `docs/` spec, design, decisions
