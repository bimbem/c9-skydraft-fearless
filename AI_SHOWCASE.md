# Best AI-Powered Workflow Story — Building SkyDraft Fearless with JetBrains WebStorm & Junie

> **Hackathon:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 (`Category 2` + `Best AI-Powered Workflow Story` Bonus)  
> **IDE & AI Tooling:** JetBrains WebStorm (`2026.3.2`) + JetBrains Air (`air-plugin` & standalone app) + JetBrains Junie CLI (`26.12.2 / 4327.12`) + WebStorm Built-in HTTP Client + `.idea/` Run Configurations

---

## 1. The Engineering Challenge: Bo5 Fearless Draft & Node v24 Edge Parity
Professional League of Legends Fearless Draft (Best-of-5) breaks traditional spreadsheet prep: by Game 5 (*Silver Scrapes*), **40 champions** from Games 1–4 are permanently locked out, plus **10 live bans** = **50 champions removed** from the board. Any AI draft assistant must:
1. Enforce the exact 20-step Riot Tournament Draft sequence (`BB1..BB3 → B1..R3 → RB4..BB5 → R4..R5`).
2. Guarantee **zero role-starvation deadlocks** even when 50+ champions are unavailable.
3. Run identically in **Node v24+ local dev** (`<1s` judge boot, zero `npm install`) AND on **Cloudflare Workers** global edge.

---

## 2. Context Engineering with `.junie/AGENTS.md` & `.junie/guidelines.md`
Instead of repeating architectural rules in every prompt, we anchored the repository with persistent JetBrains Junie guidelines:
- **[`.junie/AGENTS.md`](.junie/AGENTS.md):** Codified strict **Node v24 type-stripping invariants** (no `enum`, no `namespace`, mandatory `import type`, explicit `.ts` extensions) alongside the 20-step draft state machine and the **60-champion pool invariant** (`>= 12` primary champions per role so Game 5 Hard Fearless always completes all 20 steps).
- **[`.junie/guidelines.md`](.junie/guidelines.md):** Enforced pure deterministic functions in `src/fearless-engine.ts` (`mulberry32` seeded Monte-Carlo rollouts with `< 50ms` latency) and server-side-only `GRID_API_KEY` handling.

---

## 3. Orchestrating Parallel Tracks with JetBrains WebStorm, JetBrains Air & Junie
1. **Agentic Workspace (`JetBrains Air`):**
   - Using WebStorm `2026.3.2`'s bundled **JetBrains Air** (`air-plugin`) alongside the standalone **JetBrains Air** app, we orchestrated parallel agentic workstreams across the repository while keeping every edit bounded by `.junie/AGENTS.md`:
     - **Track A (Deterministic Engine & Tests):** `src/fearless-engine.ts` + `test/skydraft.test.ts` (`12/12` passing in `~176ms`).
     - **Track B (GRID API & Macro Scouting):** `src/grid-client.ts` + `src/macro-scouting.ts` (`seriesState` normalization & Stage Brief export).
     - **Track C (War-Room UI):** `public/index.html`, `public/styles.css`, `public/app.js` (interactive Summoner's Rift SVG map + 20-step draft board).
   - Using WebStorm's tracked **Run Configurations** ([`.idea/runConfigurations/Run_Test_Suite.xml`](.idea/runConfigurations/Run_Test_Suite.xml)), every refactor ran `node --test test/*.test.ts` (`12/12` passing in `~180ms`).
2. **Type-Safety & Inspection Guardrails:**
   - WebStorm's TypeScript inspection profile ([`.idea/inspectionProfiles/Project_Default.xml`](.idea/inspectionProfiles/Project_Default.xml)) flagged unused imports and type-only import mismatches before runtime, keeping `node src/dev-server.ts` and `wrangler deploy --dry-run` 100% aligned.
3. **API Contract Verification via JetBrains HTTP Client:**
   - Instead of ad-hoc `curl` commands, we authored [`docs/jetbrains/skydraft-api.http`](docs/jetbrains/skydraft-api.http) inside WebStorm to test `/api/health`, `/api/bootstrap`, `/api/scouting/apex-horizon`, `/api/draft/evaluate`, `/api/grid/ingest`, and `/api/series/brief` directly against `http://127.0.0.1:4210`.

---

## 4. Spotlight Moments: Prompts, Caught Bugs & Rejected Changes
- **The Prompt That Worked:** Anchoring [`.junie/AGENTS.md`](.junie/AGENTS.md) with Node v24 native type-stripping constraints (`import type`, no `enum`, explicit `.ts` imports) and the 60-champion pool invariant (`>= 12` primary champions per role), then instructing **JetBrains Air** to scaffold `src/fearless-engine.ts` (`mulberry32` seeded rollouts) in parallel with `src/grid-client.ts` and `test/skydraft.test.ts` — yielding `12/12` passing tests on the first integration pass.
- **The Bug an Agent Caught:** Running `test/skydraft.test.ts` (`Test 6: Game 5 Hard Fearless completes full 20-step draft with 40 prior locks` & `Test 7: Role Pinch detection flags CRITICAL_PINCH on Apex Horizon JNG in Game 5`) exposed that an initial 45-champion pool could deadlock Game 5 when 40 prior picks + 10 live bans targeted a single lane. Expanding `src/data/pro-telemetry.ts` to 60 pro-meta champions (12 per primary role) eliminated the deadlock permanently.
- **The Change We Rejected & Why:** We rejected `Math.random()` Monte-Carlo rollouts and client-side GRID API proxying. Unseeded rollouts made WebStorm `.http` contract checks (`docs/jetbrains/skydraft-api.http`) non-reproducible across runs (`Test 8: Monte-Carlo evaluation is deterministic and executes in <100ms`), and client-side GRID calls would leak `GRID_API_KEY` — so both were replaced with `mulberry32` seeded rollouts and server-isolated GraphQL ingestion.
- **Zero-Secret GRID Fallback:** `src/grid-client.ts` supports live `x-api-key` GraphQL queries to `seriesState` when configured on the server, while seamlessly ingesting `SAMPLE_GRID_SERIES_PAYLOAD` or custom pasted JSON with zero client-side key exposure.

---

## 5. Key Takeaways
- **Persistent `.junie/AGENTS.md` + `.junie/guidelines.md` cut prompt overhead dramatically:** Every generated TypeScript module respected Node v24's zero-dependency type-stripping rules on the first pass.
- **Executable invariants beat prose:** Pairing `.junie/` rules with a 12-test `node --test` suite and `.http` client requests turned AI code generation into a fast, verifiable engineering loop.
