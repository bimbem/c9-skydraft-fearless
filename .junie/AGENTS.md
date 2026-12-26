# SkyDraft Fearless (`c9-skydraft-fearless`) — Junie & WebStorm Agent Guidelines

## Architecture & Runtime Constraints
- **Zero-Dependency Native TypeScript (Node v24+ & Cloudflare Workers):**
  - Never add npm runtime or build dependencies (`package.json` must remain zero-dependency so judges can run `npm start` and `npm test` in `< 2s`).
  - Use `import type { ... } from './types.ts'` for all type-only imports (`verbatimModuleSyntax` / Node v24 type-stripping safe).
  - Never use TypeScript `enum`, `namespace`, or constructor parameter properties (`constructor(public x: number)`).
  - Always include explicit `.ts` file extensions on relative imports in `src/` and `test/`.

## Domain Invariants
1. **Riot 20-Step Tournament Draft Sequence (`src/fearless-engine.ts`):**
   - `BAN_1` (0..5): `BB1, RB1, BB2, RB2, BB3, RB3`
   - `PICK_1` (6..11): `B1, R1, R2, B2, B3, R3`
   - `BAN_2` (12..15): `RB4, BB4, RB5, BB5`
   - `PICK_2` (16..19): `R4, B4, B5, R5`
2. **Fearless Draft Modes:**
   - `hard_fearless`: Any champion picked by either side in prior games (`G1..G{N-1}`) is locked for both sides.
   - `soft_fearless`: Prior Blue picks lock for Blue; prior Red picks lock for Red.
   - `standard`: No prior-game locks.
3. **60-Champion Pool Invariant (`src/data/pro-telemetry.ts`):**
   - At least 12 champions per primary role (`TOP`, `JNG`, `MID`, `BOT`, `SUP`) so Game 5 Hard Fearless (40 prior locks + 10 bans + 10 picks = 60 total slots) can always complete all 20 draft steps cleanly.
4. **GRID API & Secret Hygiene (`src/grid-client.ts`):**
   - `GRID_API_KEY` is optional and server-only (`x-api-key` header in Worker). Never expose it in `public/` client JS or commit `.env`.
   - Always fall back gracefully to the curated pro-match telemetry snapshot when `GRID_API_KEY` is unset.

## Verification
- Run `npm test` (`node --test test/*.test.ts`) and `npm run cf:dry-run` before every commit.
