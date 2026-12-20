# AFTERNET — First Contact

A persistent, asynchronous browser strategy universe. This repo holds the First Contact prototype.

- Product & design docs: [`docs/`](docs/) (start with `00_PROPOSAL.md`)
- Status: **Phase 2, visual prototype** with sample data (`src/game/mock.ts`). No backend yet.

## Run locally

```bash
npm install
npm run dev   # http://localhost:3000
```

## Layout

- `src/game/` pure game rules and sample data (no I/O)
- `src/components/` UI: `Shell.tsx` (navigation, top bar, comms dock), `screens/*`
- `docs/` spec, architecture, schema, roadmap
