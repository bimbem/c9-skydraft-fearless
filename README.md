# SkyDraft Fearless (`c9-skydraft-fearless`)

> **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 — Category 2 (LoL Macro Scouting & Draft Management) + Best AI-Powered Workflow Story**  
> **Live Edge App:** [`https://c9-skydraft-fearless.pinnaclefi-app.workers.dev`](https://c9-skydraft-fearless.pinnaclefi-app.workers.dev)  
> **Demo Video (`1:05`, 1080p):** [`https://youtu.be/L9IaJZscflY`](https://youtu.be/L9IaJZscflY)  
> **10-Slide Pitch Deck:** [`docs/SkyDraft-Fearless-Pitch-Deck.pdf`](docs/SkyDraft-Fearless-Pitch-Deck.pdf)  
> **AI Workflow Story:** [`AI_SHOWCASE.md`](AI_SHOWCASE.md) · **License:** [MIT](LICENSE)

**SkyDraft Fearless** is a zero-dependency TypeScript Bo3/Bo5 **Fearless Draft Monte-Carlo Solver** and **GRID Macro Scouting War-Room** built for League of Legends coaching staff. It runs identically on **Node v24+** locally (`< 1s` boot, zero `npm install`) and on **Cloudflare Workers** at the global edge.

---

## Key Capabilities

1. **Exact 20-Step Riot Tournament Draft + Fearless Lockouts**
   - Enforces `BB1..BB3 → B1..R3 → RB4..BB5 → R4..R5` across **Hard Fearless (Bo5)**, **Soft Fearless**, and **Standard** rulesets.
   - Curated **60-champion pro-meta catalog** (`12` per primary role) guarantees Game 5 (*Silver Scrapes*, `40` prior locks + `10` bans) always completes all 20 draft steps without role-starvation deadlocks.
2. **Role Pinch Monitor (`CRITICAL_PINCH` Detection)**
   - Compares remaining unlocked & unbanned comfort champions per role (`TOP / JNG / MID / BOT / SUP`) for Cloud9 vs. the opponent and highlights 1-ban choke targets.
3. **Deterministic Monte-Carlo Draft Solver (`< 25 ms`)**
   - Executes `240` seeded (`mulberry32`) rollouts per legal candidate, scoring **Meta/Comfort**, **Synergy/Counter**, **Macro Fit**, and **Fearless Pinch EV**, plus live Cloud9 Win Probability and AD/AP/Frontline/Engage audits.
4. **GRID Macro Scouting & Interactive Summoner's Rift SVG Map**
   - Visualizes early jungle pathing (`0–4m`), Voidgrub/Drake/Atakhan objectives (`5–20m`), and Baron vision setups (`20m+`), plus 1-click **GRID `seriesState` JSON** ingestion and **Coach Stage Brief** Markdown export.
5. **JetBrains WebStorm + JetBrains Air + Junie Integration**
   - Built & orchestrated with **WebStorm `2026.3.2`**, **JetBrains Air** (`air-plugin` & standalone app), and **Junie CLI (`26.12.2 / 4327.12`)**, including [`.junie/AGENTS.md`](.junie/AGENTS.md), [`.junie/guidelines.md`](.junie/guidelines.md), [`.idea/runConfigurations/`](.idea/runConfigurations/), [`.idea/inspectionProfiles/Project_Default.xml`](.idea/inspectionProfiles/Project_Default.xml), and [`docs/jetbrains/skydraft-api.http`](docs/jetbrains/skydraft-api.http).

---

## Screenshots

| Game 5 Fearless War-Room (40 Locked) | Monte-Carlo Pinch Solver |
| :---: | :---: |
| ![Game 5 War-Room](docs/screenshots/01-game5-fearless-warroom.png) | ![Monte-Carlo Solver](docs/screenshots/02-monte-carlo-pinch-solver.png) |

| Interactive Summoner's Rift Macro Map | Coach Stage Brief (Markdown Runbook) |
| :---: | :---: |
| ![Rift Macro Map](docs/screenshots/03-rift-macro-scouting-map.png) | ![Coach Stage Brief](docs/screenshots/04-coach-stage-brief-grid.png) |

---

## Quick Start (`< 1s` Boot, Zero Dependencies)

Requires **Node.js `v24+`** (uses native TypeScript type-stripping; no `npm install` needed).

```bash
cp .env.example .env
npm start
# Server listening at http://127.0.0.1:4210
```

Run the automated test suite (`12` tests):

```bash
npm test
```

*(Optional)* Configure `GRID_API_KEY` in `.env` (or via `wrangler secret put GRID_API_KEY` for Cloudflare Workers) to enable live `seriesState` GraphQL queries. When unset, the app uses the curated pro-match telemetry snapshot and sample GRID `seriesState` payload cleanly.

---

## Architecture & API Endpoints

- `GET /api/health` — Service health, GRID key mode (`live_key_configured` vs. `snapshot_telemetry`), and champion catalog count.
- `GET /api/bootstrap` — 60-champion catalog, Cloud9 comfort pools, 4 scouted opponent profiles, 3 Bo5 presets, and 20-step draft sequence.
- `GET /api/scouting/:opponentId` — Opponent macro rates, Rift spatial zones, and coach counter-plan.
- `POST /api/draft/evaluate` — Deterministic Monte-Carlo evaluation (`c9WinProbability`, `rolePinch`, `blueAudit`/`redAudit`, top 8 `recommendations`).
- `POST /api/draft/auto-opponent` — Advances the draft with the opponent bot's top legal pick/ban.
- `POST /api/grid/ingest` — Normalizes live GRID `seriesState` GraphQL responses or pasted/sample JSON into Fearless locks & macro signals.
- `POST /api/series/brief` — Generates a copyable Markdown **Coach Stage Brief**.
