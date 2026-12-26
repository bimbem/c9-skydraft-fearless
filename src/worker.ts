import {
  C9_COMFORT_BY_ROLE,
  CHAMPION_CATALOG,
  OPPONENT_PROFILES,
  SERIES_PRESETS,
} from './data/pro-telemetry.ts';
import {
  TOURNAMENT_DRAFT_SEQUENCE,
  applyDraftStepAndAutoOpponent,
  evaluateDraftState,
} from './fearless-engine.ts';
import { ingestGridSeries } from './grid-client.ts';
import { buildCoachStageBrief, buildScoutingPayload } from './macro-scouting.ts';
import type { DraftEvaluateRequest } from './types.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  APP_NAME?: string;
  GRID_API_KEY?: string;
  GRID_SERIES_STATE_URL?: string;
  GRID_CENTRAL_DATA_URL?: string;
  RATE_LIMIT_PER_MIN?: string;
}

const MAX_BODY_BYTES = 262_144;
const buckets = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimitBuckets(): void {
  buckets.clear();
}

function checkRateLimit(ip: string, limit: number): boolean {
  const now = Date.now();
  const cur = buckets.get(ip);
  if (!cur || now >= cur.resetAt) {
    if (buckets.size > 1000) buckets.clear();
    buckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  cur.count += 1;
  return cur.count <= limit;
}

async function readJsonBody<T>(request: Request): Promise<T> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  if (!text.trim()) return {} as T;
  return JSON.parse(text) as T;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const ip = request.headers.get('cf-connecting-ip') || '127.0.0.1';
    const limit = Math.max(1, Number(env.RATE_LIMIT_PER_MIN || '60'));
    if (!checkRateLimit(ip, limit)) {
      return Response.json({ ok: false, error: 'RATE_LIMITED' }, { status: 429 });
    }

    if (request.method === 'GET' && url.pathname === '/api/health') {
      return Response.json({
        ok: true,
        app: env.APP_NAME || 'Cloud9 SkyDraft Fearless',
        gridMode: env.GRID_API_KEY?.trim() ? 'live_key_configured' : 'snapshot_telemetry',
        championsLoaded: CHAMPION_CATALOG.length,
        timestamp: new Date().toISOString(),
      });
    }

    if (request.method === 'GET' && url.pathname === '/api/bootstrap') {
      return Response.json({
        ok: true,
        champions: CHAMPION_CATALOG,
        c9Comfort: C9_COMFORT_BY_ROLE,
        opponents: OPPONENT_PROFILES,
        presets: SERIES_PRESETS,
        sequence: TOURNAMENT_DRAFT_SEQUENCE,
      });
    }

    if (request.method === 'GET' && url.pathname.startsWith('/api/scouting/')) {
      const opponentId = decodeURIComponent(url.pathname.slice('/api/scouting/'.length));
      return Response.json(buildScoutingPayload(opponentId));
    }

    if (request.method === 'POST' && url.pathname === '/api/draft/evaluate') {
      try {
        const body = await readJsonBody<DraftEvaluateRequest>(request);
        return Response.json(evaluateDraftState(body));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'INVALID_JSON';
        const status = msg === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        return Response.json({ ok: false, error: msg }, { status });
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/draft/auto-opponent') {
      try {
        const body = await readJsonBody<DraftEvaluateRequest>(request);
        return Response.json({ ok: true, ...applyDraftStepAndAutoOpponent(body) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'INVALID_JSON';
        return Response.json({ ok: false, error: msg }, { status: 400 });
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/grid/ingest') {
      try {
        const body = await readJsonBody<{ mode?: string; seriesId?: string; payload?: unknown }>(request);
        const result = await ingestGridSeries(body, env);
        return Response.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'GRID_INGEST_FAILED';
        const status = msg.startsWith('GRID_UPSTREAM_') ? 502 : 400;
        return Response.json({ ok: false, error: msg }, { status });
      }
    }

    if (request.method === 'POST' && url.pathname === '/api/series/brief') {
      try {
        const body = await readJsonBody<DraftEvaluateRequest>(request);
        return Response.json(buildCoachStageBrief(body));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'INVALID_JSON';
        return Response.json({ ok: false, error: msg }, { status: 400 });
      }
    }

    return Response.json({ ok: false, error: 'NOT_FOUND' }, { status: 404 });
  },
};
