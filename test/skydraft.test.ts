import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAMPION_CATALOG,
  ROLES,
  SAMPLE_GRID_SERIES_PAYLOAD,
  SERIES_PRESETS,
} from '../src/data/pro-telemetry.ts';
import {
  TOURNAMENT_DRAFT_SEQUENCE,
  applyDraftStepAndAutoOpponent,
  computeFearlessLocks,
  evaluateDraftState,
} from '../src/fearless-engine.ts';
import { normalizeGridSeriesPayload } from '../src/grid-client.ts';
import { buildCoachStageBrief } from '../src/macro-scouting.ts';
import worker, { resetRateLimitBuckets } from '../src/worker.ts';

const MOCK_ENV = {
  ASSETS: {
    async fetch() {
      return new Response('ok', { status: 200 });
    },
  },
  RATE_LIMIT_PER_MIN: '60',
};

test('1. GET /api/health returns 200 with 60 champions loaded', async () => {
  resetRateLimitBuckets();
  const res = await worker.fetch(new Request('http://localhost/api/health'), MOCK_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; championsLoaded: number };
  assert.equal(body.ok, true);
  assert.equal(body.championsLoaded, 60);
});

test('2. Catalog invariant: 60 champions with >=12 per primary role for Game 5', () => {
  assert.equal(CHAMPION_CATALOG.length, 60);
  for (const role of ROLES) {
    const count = CHAMPION_CATALOG.filter((c) => c.primaryRole === role).length;
    assert.ok(count >= 12, `Expected >= 12 primary ${role} champions, got ${count}`);
  }
});

test('3. GET /api/bootstrap returns presets, opponents, and 20-step sequence', async () => {
  resetRateLimitBuckets();
  const res = await worker.fetch(new Request('http://localhost/api/bootstrap'), MOCK_ENV);
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    presets: unknown[];
    opponents: unknown[];
    sequence: unknown[];
  };
  assert.equal(body.ok, true);
  assert.equal(body.presets.length, 3);
  assert.equal(body.opponents.length, 4);
  assert.equal(body.sequence.length, 20);
});

test('4. Tournament draft sequence follows exact Riot 20-step order', () => {
  assert.equal(TOURNAMENT_DRAFT_SEQUENCE.length, 20);
  assert.equal(TOURNAMENT_DRAFT_SEQUENCE[0].label, 'BB1');
  assert.equal(TOURNAMENT_DRAFT_SEQUENCE[6].label, 'B1');
  assert.equal(TOURNAMENT_DRAFT_SEQUENCE[12].label, 'RB4');
  assert.equal(TOURNAMENT_DRAFT_SEQUENCE[19].label, 'R5');
});

test('5. Hard Fearless vs Soft Fearless vs Standard lock semantics', () => {
  const g5 = SERIES_PRESETS.find((p) => p.id === 'g5-silver-scrapes')!;
  const hard = computeFearlessLocks(g5.priorGames, 'hard_fearless');
  const soft = computeFearlessLocks(g5.priorGames, 'soft_fearless');
  const std = computeFearlessLocks(g5.priorGames, 'standard');

  assert.equal(hard.unionLocked.size, 40);
  assert.equal(hard.blueLocked.size, 40);
  assert.equal(hard.redLocked.size, 40);
  assert.equal(soft.blueLocked.size, 20);
  assert.equal(soft.redLocked.size, 20);
  assert.equal(std.unionLocked.size, 0);
});

test('6. Game 5 Hard Fearless completes full 20-step draft with 40 prior locks', () => {
  const g5 = SERIES_PRESETS.find((p) => p.id === 'g5-silver-scrapes')!;
  let blueBans = [...g5.blueBans];
  let redBans = [...g5.redBans];
  let bluePicks = [...g5.bluePicks];
  let redPicks = [...g5.redPicks];

  for (let step = 6; step < 20; step += 1) {
    const res = applyDraftStepAndAutoOpponent({
      c9Side: 'BLUE',
      opponentId: 'apex-horizon',
      mode: 'hard_fearless',
      priorGames: g5.priorGames,
      blueBans,
      redBans,
      bluePicks,
      redPicks,
    });
    assert.ok(res.opponentChosen, `Expected recommendation at step ${step}`);
    blueBans = res.blueBans;
    redBans = res.redBans;
    bluePicks = res.bluePicks;
    redPicks = res.redPicks;
  }

  assert.equal(blueBans.length, 5);
  assert.equal(redBans.length, 5);
  assert.equal(bluePicks.length, 5);
  assert.equal(redPicks.length, 5);
});

test('7. Role Pinch detection flags CRITICAL_PINCH on Apex Horizon JNG in Game 5', () => {
  const res = evaluateDraftState({ presetId: 'g5-silver-scrapes' });
  const jngPinch = res.rolePinch.find((r) => r.role === 'JNG');
  assert.ok(jngPinch);
  assert.equal(jngPinch.opponentComfortRemaining, 0);
  assert.equal(jngPinch.severity, 'CRITICAL_PINCH');
});

test('8. Monte-Carlo evaluation is deterministic and executes in <100ms', () => {
  const a = evaluateDraftState({ presetId: 'g3-pivot' });
  const b = evaluateDraftState({ presetId: 'g3-pivot' });
  assert.deepEqual(a.recommendations, b.recommendations);
  assert.ok(a.evalLatencyMs < 100, `Expected <100ms, got ${a.evalLatencyMs}ms`);
});

test('9. GRID seriesState JSON ingestion normalizes 4 games and macro signals', () => {
  const summary = normalizeGridSeriesPayload(SAMPLE_GRID_SERIES_PAYLOAD, 'sample_grid_payload');
  assert.equal(summary.ok, true);
  assert.equal(summary.priorGames.length, 4);
  assert.equal(summary.priorGames[0].bluePicks.length, 5);
  assert.ok(summary.macroSignals.totalKillsTracked > 50);
});

test('10. Coach Stage Brief generates complete Markdown runbook', () => {
  const brief = buildCoachStageBrief({ presetId: 'g5-silver-scrapes' });
  assert.equal(brief.ok, true);
  assert.equal(brief.fearlessLockedCount, 40);
  assert.ok(brief.markdown.includes('Fearless Role Pinch Alerts'));
  assert.ok(brief.markdown.includes('GRID Macro Gameplan'));
});

test('11. POST /api/draft/evaluate returns 400 on malformed JSON', async () => {
  resetRateLimitBuckets();
  const res = await worker.fetch(
    new Request('http://localhost/api/draft/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    }),
    MOCK_ENV,
  );
  assert.equal(res.status, 400);
});

test('12. IP rate limiter enforces RATE_LIMIT_PER_MIN and returns 429', async () => {
  resetRateLimitBuckets();
  const tightEnv = { ...MOCK_ENV, RATE_LIMIT_PER_MIN: '2' };
  const r1 = await worker.fetch(new Request('http://localhost/api/health'), tightEnv);
  const r2 = await worker.fetch(new Request('http://localhost/api/health'), tightEnv);
  const r3 = await worker.fetch(new Request('http://localhost/api/health'), tightEnv);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
});
