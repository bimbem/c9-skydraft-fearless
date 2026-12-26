# Junie Project Guidelines — SkyDraft Fearless

- Follow `.junie/AGENTS.md` for all architectural and domain invariants.
- Keep functions small, deterministic, and pure in `src/fearless-engine.ts` and `src/macro-scouting.ts`.
- Seeded Monte-Carlo rollouts (`mulberry32`) must stay deterministic for identical inputs and execute in `< 50ms` per `/api/draft/evaluate` call.
- Every UI change in `public/` must preserve clean 1280×800 and 1920×1080 war-room ergonomics with zero horizontal overflow.
- Test every API endpoint in `docs/jetbrains/skydraft-api.http` and verify `npm test` passes 100%.
