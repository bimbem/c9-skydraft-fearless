import {
  CHAMPION_BY_ID,
  CHAMPION_CATALOG,
  SAMPLE_GRID_SERIES_PAYLOAD,
} from './data/pro-telemetry.ts';
import type { GridIngestSummary, PriorGameRecord } from './types.ts';

const GRID_CACHE = new Map<string, { expiresAt: number; payload: unknown }>();
const CACHE_TTL_MS = 30_000;

export interface GridEnv {
  GRID_API_KEY?: string;
  GRID_SERIES_STATE_URL?: string;
}

const SERIES_STATE_QUERY = `
  query SeriesState($id: ID!) {
    seriesState(id: $id) {
      id
      tournament { name }
      teams { id name side }
      games {
        sequenceNumber
        finished
        durationMinutes
        winnerTeamId
        teams {
          id
          side
          kills
          players {
            name
            character { name }
          }
        }
      }
    }
  }
`;

export function normalizeChampionSlug(rawName: string): string | null {
  const cleaned = rawName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleaned) return null;
  if (CHAMPION_BY_ID.has(cleaned)) return cleaned;
  const match = CHAMPION_CATALOG.find(
    (c) => c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === cleaned,
  );
  return match ? match.id : null;
}

export function normalizeGridSeriesPayload(
  raw: unknown,
  source: GridIngestSummary['source'],
): GridIngestSummary {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const dataObj = (root.data && typeof root.data === 'object' ? root.data : root) as Record<string, unknown>;
  const state = (
    dataObj.seriesState && typeof dataObj.seriesState === 'object'
      ? dataObj.seriesState
      : dataObj
  ) as Record<string, unknown>;

  const seriesId = typeof state.id === 'string' && state.id.trim() ? state.id : 'grid-series-custom';
  const tournamentObj = (state.tournament && typeof state.tournament === 'object'
    ? state.tournament
    : {}) as Record<string, unknown>;
  const tournamentName =
    typeof tournamentObj.name === 'string' ? tournamentObj.name : 'Official GRID Esports Series';

  const teamsArr = Array.isArray(state.teams) ? state.teams : [];
  const blueTeamObj = (teamsArr[0] || {}) as Record<string, unknown>;
  const redTeamObj = (teamsArr[1] || {}) as Record<string, unknown>;
  const blueTeamName = typeof blueTeamObj.name === 'string' ? blueTeamObj.name : 'Blue Team';
  const redTeamName = typeof redTeamObj.name === 'string' ? redTeamObj.name : 'Red Team';

  const rawGames = Array.isArray(state.games) ? state.games : [];
  const priorGames: PriorGameRecord[] = [];
  const warnings: string[] = [];
  const pickCounts = new Map<string, number>();
  let totalKillsTracked = 0;
  let durationSum = 0;
  let blueTeamWins = 0;

  for (let i = 0; i < rawGames.length; i += 1) {
    const g = (rawGames[i] || {}) as Record<string, unknown>;
    const gameTeams = Array.isArray(g.teams) ? g.teams : [];
    const blueSide = gameTeams.find((t) => String((t as Record<string, unknown>).side).toLowerCase() === 'blue') as
      | Record<string, unknown>
      | undefined;
    const redSide = gameTeams.find((t) => String((t as Record<string, unknown>).side).toLowerCase() === 'red') as
      | Record<string, unknown>
      | undefined;

    const extractPicks = (teamObj: Record<string, unknown> | undefined): string[] => {
      if (!teamObj || !Array.isArray(teamObj.players)) return [];
      const picks: string[] = [];
      for (const p of teamObj.players) {
        const player = (p || {}) as Record<string, unknown>;
        const chObj = (player.character || {}) as Record<string, unknown>;
        const rawChar = typeof chObj.name === 'string' ? chObj.name : String(player.character || '');
        const slug = normalizeChampionSlug(rawChar);
        if (slug) {
          picks.push(slug);
          pickCounts.set(slug, (pickCounts.get(slug) || 0) + 1);
        } else if (rawChar) {
          warnings.push(`Unmapped champion "${rawChar}" in game ${i + 1}`);
        }
      }
      return picks;
    };

    const bluePicks = extractPicks(blueSide || (gameTeams[0] as Record<string, unknown> | undefined));
    const redPicks = extractPicks(redSide || (gameTeams[1] as Record<string, unknown> | undefined));
    const killsBlue = Number(blueSide?.kills || 0);
    const killsRed = Number(redSide?.kills || 0);
    totalKillsTracked += (Number.isFinite(killsBlue) ? killsBlue : 0) + (Number.isFinite(killsRed) ? killsRed : 0);

    const dur = Number(g.durationMinutes || 31);
    const durationMin = Number.isFinite(dur) && dur > 5 ? Number(dur.toFixed(1)) : 31;
    durationSum += durationMin;

    const winnerTeamId = g.winnerTeamId;
    const blueWon =
      winnerTeamId && blueSide?.id ? winnerTeamId === blueSide.id : killsBlue >= killsRed;
    if (winnerTeamId && blueTeamObj.id && winnerTeamId === blueTeamObj.id) blueTeamWins += 1;

    priorGames.push({
      gameNumber: Number(g.sequenceNumber || i + 1),
      bluePicks,
      redPicks,
      winner: blueWon ? 'BLUE' : 'RED',
      durationMin,
      keyNote: `GRID Game ${Number(g.sequenceNumber || i + 1)} (${durationMin}m)`,
    });
  }

  const topPickedChampions = [...pickCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([championId, picks]) => ({
      championId,
      name: CHAMPION_BY_ID.get(championId)?.name || championId,
      picks,
    }));

  return {
    ok: true,
    source,
    seriesId,
    tournamentName,
    blueTeamName,
    redTeamName,
    priorGames,
    macroSignals: {
      avgGameDurationMin:
        priorGames.length > 0 ? Number((durationSum / priorGames.length).toFixed(1)) : 0,
      blueTeamWinRatePct:
        priorGames.length > 0 ? Math.round((blueTeamWins / priorGames.length) * 100) : 50,
      totalKillsTracked,
      topPickedChampions,
    },
    warnings,
  };
}

export async function ingestGridSeries(
  body: { mode?: string; seriesId?: string; payload?: unknown },
  env: GridEnv,
): Promise<GridIngestSummary> {
  if (body.payload && typeof body.payload === 'object') {
    return normalizeGridSeriesPayload(body.payload, 'custom_grid_json');
  }

  if (body.mode === 'live' && body.seriesId && env.GRID_API_KEY?.trim()) {
    const cacheKey = body.seriesId.trim();
    const cached = GRID_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return normalizeGridSeriesPayload(cached.payload, 'live_grid');
    }

    const endpoint =
      env.GRID_SERIES_STATE_URL || 'https://api-op.grid.gg/live-data-feed/series-state/graphql';
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.GRID_API_KEY.trim(),
      },
      body: JSON.stringify({
        query: SERIES_STATE_QUERY,
        variables: { id: cacheKey },
      }),
      signal: AbortSignal.timeout(4500),
    });

    if (!resp.ok) {
      throw new Error(`GRID_UPSTREAM_${resp.status}`);
    }
    const json = await resp.json();
    GRID_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: json });
    return normalizeGridSeriesPayload(json, 'live_grid');
  }

  return normalizeGridSeriesPayload(SAMPLE_GRID_SERIES_PAYLOAD, 'sample_grid_payload');
}
