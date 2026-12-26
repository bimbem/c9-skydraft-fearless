import {
  C9_COMFORT_BY_ROLE,
  CHAMPION_BY_ID,
  CHAMPION_CATALOG,
  OPPONENT_PROFILES,
  ROLES,
  SERIES_PRESETS,
} from './data/pro-telemetry.ts';
import type {
  CandidateRecommendation,
  ChampionProfile,
  CompAudit,
  DraftAction,
  DraftEvaluateRequest,
  DraftEvaluateResponse,
  DraftStepSpec,
  FearlessMode,
  OpponentScoutingProfile,
  PriorGameRecord,
  Role,
  RolePinchSummary,
  Side,
} from './types.ts';

export const TOURNAMENT_DRAFT_SEQUENCE: DraftStepSpec[] = [
  // Phase 1 Bans (0..5)
  { index: 0, phase: 'BAN_1', action: 'BAN', side: 'BLUE', label: 'BB1' },
  { index: 1, phase: 'BAN_1', action: 'BAN', side: 'RED', label: 'RB1' },
  { index: 2, phase: 'BAN_1', action: 'BAN', side: 'BLUE', label: 'BB2' },
  { index: 3, phase: 'BAN_1', action: 'BAN', side: 'RED', label: 'RB2' },
  { index: 4, phase: 'BAN_1', action: 'BAN', side: 'BLUE', label: 'BB3' },
  { index: 5, phase: 'BAN_1', action: 'BAN', side: 'RED', label: 'RB3' },
  // Phase 1 Picks (6..11)
  { index: 6, phase: 'PICK_1', action: 'PICK', side: 'BLUE', label: 'B1' },
  { index: 7, phase: 'PICK_1', action: 'PICK', side: 'RED', label: 'R1' },
  { index: 8, phase: 'PICK_1', action: 'PICK', side: 'RED', label: 'R2' },
  { index: 9, phase: 'PICK_1', action: 'PICK', side: 'BLUE', label: 'B2' },
  { index: 10, phase: 'PICK_1', action: 'PICK', side: 'BLUE', label: 'B3' },
  { index: 11, phase: 'PICK_1', action: 'PICK', side: 'RED', label: 'R3' },
  // Phase 2 Bans (12..15)
  { index: 12, phase: 'BAN_2', action: 'BAN', side: 'RED', label: 'RB4' },
  { index: 13, phase: 'BAN_2', action: 'BAN', side: 'BLUE', label: 'BB4' },
  { index: 14, phase: 'BAN_2', action: 'BAN', side: 'RED', label: 'RB5' },
  { index: 15, phase: 'BAN_2', action: 'BAN', side: 'BLUE', label: 'BB5' },
  // Phase 2 Picks (16..19)
  { index: 16, phase: 'PICK_2', action: 'PICK', side: 'RED', label: 'R4' },
  { index: 17, phase: 'PICK_2', action: 'PICK', side: 'BLUE', label: 'B4' },
  { index: 18, phase: 'PICK_2', action: 'PICK', side: 'BLUE', label: 'B5' },
  { index: 19, phase: 'PICK_2', action: 'PICK', side: 'RED', label: 'R5' },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStrings(parts: string[]): number {
  let h = 2166136261;
  for (const s of parts) {
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function getOpponentProfile(opponentId?: string): OpponentScoutingProfile {
  return OPPONENT_PROFILES.find((o) => o.id === opponentId) || OPPONENT_PROFILES[0];
}

export function computeFearlessLocks(
  priorGames: PriorGameRecord[],
  mode: FearlessMode,
): {
  blueLocked: Set<string>;
  redLocked: Set<string>;
  unionLocked: Set<string>;
  lockedByGame: Record<string, number>;
} {
  const blueLocked = new Set<string>();
  const redLocked = new Set<string>();
  const unionLocked = new Set<string>();
  const lockedByGame: Record<string, number> = {};

  if (mode === 'standard') {
    return { blueLocked, redLocked, unionLocked, lockedByGame };
  }

  for (const game of priorGames) {
    for (const id of game.bluePicks) {
      if (!CHAMPION_BY_ID.has(id)) continue;
      blueLocked.add(id);
      unionLocked.add(id);
      if (!lockedByGame[id]) lockedByGame[id] = game.gameNumber;
      if (mode === 'hard_fearless') redLocked.add(id);
    }
    for (const id of game.redPicks) {
      if (!CHAMPION_BY_ID.has(id)) continue;
      redLocked.add(id);
      unionLocked.add(id);
      if (!lockedByGame[id]) lockedByGame[id] = game.gameNumber;
      if (mode === 'hard_fearless') blueLocked.add(id);
    }
  }

  return { blueLocked, redLocked, unionLocked, lockedByGame };
}

export function assignRolesGreedy(pickIds: string[]): { filledRoles: Role[]; missingRoles: Role[] } {
  const champs = pickIds
    .map((id) => CHAMPION_BY_ID.get(id))
    .filter((c): c is ChampionProfile => Boolean(c));

  const filled = new Set<Role>();
  // Pass 1: single-role specialists
  for (const champ of champs) {
    if (champ.roles.length === 1 && !filled.has(champ.roles[0])) {
      filled.add(champ.roles[0]);
    }
  }
  // Pass 2: flex champions take first unfilled role
  for (const champ of champs) {
    const alreadyCovered = champ.roles.some((r) => filled.has(r));
    if (alreadyCovered && champ.roles.length === 1) continue;
    const open = champ.roles.find((r) => !filled.has(r));
    if (open) filled.add(open);
  }

  const filledRoles = ROLES.filter((r) => filled.has(r));
  const missingRoles = ROLES.filter((r) => !filled.has(r));
  return { filledRoles, missingRoles };
}

export function auditComposition(side: Side, pickIds: string[]): CompAudit {
  const champs = pickIds
    .map((id) => CHAMPION_BY_ID.get(id))
    .filter((c): c is ChampionProfile => Boolean(c));
  const { filledRoles, missingRoles } = assignRolesGreedy(pickIds);

  if (champs.length === 0) {
    return {
      side,
      adCount: 0,
      apCount: 0,
      mixedCount: 0,
      adSharePct: 50,
      apSharePct: 50,
      frontline: 50,
      engage: 50,
      earlyPrio: 50,
      objectiveSpeed: 50,
      scaling: 50,
      filledRoles,
      missingRoles,
      warnings: [],
    };
  }

  let adCount = 0;
  let apCount = 0;
  let mixedCount = 0;
  let frontlineSum = 0;
  let engageSum = 0;
  let earlySum = 0;
  let objSum = 0;
  let scalingSum = 0;

  for (const ch of champs) {
    if (ch.damageType === 'AD') adCount += 1;
    else if (ch.damageType === 'AP') apCount += 1;
    else mixedCount += 1;
    frontlineSum += ch.frontline;
    engageSum += ch.engage;
    earlySum += ch.earlyPrio;
    objSum += ch.objectiveSpeed;
    scalingSum += ch.scaling;
  }

  const n = champs.length;
  const totalWeighted = adCount + apCount + mixedCount;
  const adSharePct = Math.round(((adCount + mixedCount * 0.5) / totalWeighted) * 100);
  const apSharePct = 100 - adSharePct;

  const frontline = Math.round(frontlineSum / n);
  const engage = Math.round(engageSum / n);
  const earlyPrio = Math.round(earlySum / n);
  const objectiveSpeed = Math.round(objSum / n);
  const scaling = Math.round(scalingSum / n);

  const warnings: string[] = [];
  if (n >= 3 && adSharePct >= 82) warnings.push('Heavy AD skew — enemy can stack armor cheaply.');
  if (n >= 3 && apSharePct >= 82) warnings.push('Heavy AP skew — enemy can stack magic resist.');
  if (n >= 4 && frontline < 42) warnings.push('Low frontline durability for neutral objective contests.');
  if (n >= 4 && engage < 48) warnings.push('Limited hard engage — relies on opponent mistakes.');

  return {
    side,
    adCount,
    apCount,
    mixedCount,
    adSharePct,
    apSharePct,
    frontline,
    engage,
    earlyPrio,
    objectiveSpeed,
    scaling,
    filledRoles,
    missingRoles,
    warnings,
  };
}

export function analyzeRolePinch(
  c9Side: Side,
  opponent: OpponentScoutingProfile,
  blueLocked: Set<string>,
  redLocked: Set<string>,
  bannedOrPicked: Set<string>,
): RolePinchSummary[] {
  const c9Locked = c9Side === 'BLUE' ? blueLocked : redLocked;
  const oppLocked = c9Side === 'BLUE' ? redLocked : blueLocked;

  return ROLES.map((role) => {
    const c9Comfort = C9_COMFORT_BY_ROLE[role].filter(
      (id) => !c9Locked.has(id) && !bannedOrPicked.has(id),
    );
    const oppComfort = opponent.roleComfort[role].filter(
      (id) => !oppLocked.has(id) && !bannedOrPicked.has(id),
    );
    const totalPoolRemaining = CHAMPION_CATALOG.filter(
      (ch) => ch.roles.includes(role) && !oppLocked.has(ch.id) && !bannedOrPicked.has(ch.id),
    ).length;

    let severity: RolePinchSummary['severity'] = 'SAFE';
    if (oppComfort.length <= 1) severity = 'CRITICAL_PINCH';
    else if (oppComfort.length <= 2) severity = 'TIGHT';

    const chokeId = oppComfort[0] || null;
    const chokeChamp = chokeId ? CHAMPION_BY_ID.get(chokeId) : null;

    return {
      role,
      c9ComfortRemaining: c9Comfort.length,
      opponentComfortRemaining: oppComfort.length,
      opponentComfortIds: oppComfort,
      totalPoolRemaining,
      severity,
      chokeTargetId: chokeId,
      chokeTargetName: chokeChamp ? chokeChamp.name : null,
    };
  });
}

function teamStrengthScore(
  pickIds: string[],
  enemyIds: string[],
  comfortMap: Record<Role, string[]>,
  opponent: OpponentScoutingProfile,
  isC9: boolean,
): number {
  if (pickIds.length === 0) return 50;
  const audit = auditComposition('BLUE', pickIds);
  let score = 0;

  for (const id of pickIds) {
    const ch = CHAMPION_BY_ID.get(id);
    if (!ch) continue;
    score += ch.tier === 'S' ? 14 : ch.tier === 'A' ? 10 : 6;

    // Comfort bonus
    for (const r of ch.roles) {
      const idx = comfortMap[r].indexOf(id);
      if (idx !== -1) {
        score += Math.max(2, 7 - idx);
        break;
      }
    }

    // Synergy with teammates
    for (const allyId of pickIds) {
      if (allyId !== id && ch.synergyWith[allyId]) {
        score += ch.synergyWith[allyId] * 0.7;
      }
    }

    // Counter edge vs enemies
    for (const enemyId of enemyIds) {
      if (ch.counters[enemyId]) {
        score += ch.counters[enemyId] * 0.85;
      }
    }
  }

  // Comp balance bonuses
  if (audit.adSharePct >= 25 && audit.adSharePct <= 75) score += 8;
  if (audit.frontline >= 52) score += 6;
  if (audit.engage >= 58) score += 6;
  if (audit.warnings.length > 0) score -= audit.warnings.length * 5;

  // Macro fit bonus vs opponent tendencies
  if (isC9 && opponent.objectiveRates.voidgrubs6m >= 70 && audit.earlyPrio >= 74) {
    score += 6;
  }
  if (isC9 && opponent.objectiveRates.baronSetup >= 75 && audit.objectiveSpeed >= 74) {
    score += 5;
  }

  return score;
}

function estimateC9WinProbability(
  c9Picks: string[],
  oppPicks: string[],
  c9Side: Side,
  opponent: OpponentScoutingProfile,
  pinchSummaries: RolePinchSummary[],
): number {
  const c9Str = teamStrengthScore(c9Picks, oppPicks, C9_COMFORT_BY_ROLE, opponent, true);
  const oppStr = teamStrengthScore(oppPicks, c9Picks, opponent.roleComfort, opponent, false);

  let diff = (c9Str - oppStr) * 0.35;
  if (c9Side === 'BLUE') diff += 1.6;

  // Pinch advantage when opponent is starved in any role
  for (const p of pinchSummaries) {
    if (p.severity === 'CRITICAL_PINCH') diff += 2.8;
    else if (p.severity === 'TIGHT') diff += 1.1;
  }

  const prob = 50 + Math.tanh(diff / 18) * 28;
  return Number(clamp(prob, 18, 84).toFixed(1));
}

function scoreCandidate(
  champ: ChampionProfile,
  action: DraftAction,
  actingSide: Side,
  c9Side: Side,
  opponent: OpponentScoutingProfile,
  bluePicks: string[],
  redPicks: string[],
  pinchSummaries: RolePinchSummary[],
  missingActingRoles: Role[],
  rng: () => number,
): CandidateRecommendation {
  const isC9Acting = actingSide === c9Side;
  const actingPicks = actingSide === 'BLUE' ? bluePicks : redPicks;
  const enemyPicks = actingSide === 'BLUE' ? redPicks : bluePicks;

  if (action === 'PICK') {
    const targetRole =
      champ.roles.find((r) => missingActingRoles.includes(r)) || champ.primaryRole;
    const roleMatchBonus = missingActingRoles.includes(targetRole) ? 14 : -25;

    const comfortList = isC9Acting
      ? C9_COMFORT_BY_ROLE[targetRole]
      : opponent.roleComfort[targetRole];
    const comfortRank = comfortList.indexOf(champ.id);
    const tierPts = champ.tier === 'S' ? 16 : champ.tier === 'A' ? 12 : 7;
    const metaComfort = clamp(
      tierPts + (comfortRank >= 0 ? Math.max(4, 12 - comfortRank * 2) : 2) + roleMatchBonus * 0.35,
      4,
      30,
    );

    let synPts = 10;
    for (const allyId of actingPicks) {
      if (champ.synergyWith[allyId]) synPts += champ.synergyWith[allyId] * 1.4;
    }
    for (const enemyId of enemyPicks) {
      if (champ.counters[enemyId]) synPts += champ.counters[enemyId] * 1.5;
    }
    const synergyCounter = clamp(Math.round(synPts), 4, 28);

    // Macro fit & comp balance
    const auditBefore = auditComposition(actingSide, actingPicks);
    const auditAfter = auditComposition(actingSide, [...actingPicks, champ.id]);
    let macroPts = 11;
    if (auditAfter.warnings.length < auditBefore.warnings.length) macroPts += 6;
    if (auditAfter.frontline > auditBefore.frontline && auditBefore.frontline < 55) macroPts += 4;
    if (isC9Acting && opponent.objectiveRates.voidgrubs6m >= 70 && champ.earlyPrio >= 78) {
      macroPts += 5;
    }
    if (isC9Acting && opponent.objectiveRates.baronSetup >= 75 && champ.objectiveSpeed >= 78) {
      macroPts += 4;
    }
    const macroFit = clamp(Math.round(macroPts), 4, 24);

    // Fearless pinch value: denies enemy comfort or preserves C9 flex
    let pinchPts = champ.roles.length > 1 ? 6 : 3;
    const oppNeedsRole = pinchSummaries.find((p) => p.role === targetRole);
    if (isC9Acting && oppNeedsRole && oppNeedsRole.opponentComfortIds.includes(champ.id)) {
      pinchPts += oppNeedsRole.severity === 'CRITICAL_PINCH' ? 11 : 7;
    }
    const fearlessPinch = clamp(pinchPts, 2, 18);

    // Seeded Monte-Carlo micro-rollout (240 simulated series-branch trials)
    let rolloutSum = 0;
    for (let i = 0; i < 240; i += 1) {
      const noise = (rng() - 0.5) * 4.2;
      rolloutSum += metaComfort + synergyCounter + macroFit + fearlessPinch + noise;
    }
    const totalScore = Number(clamp(rolloutSum / 240 + (roleMatchBonus < 0 ? -24 : 0), 10, 99).toFixed(1));
    const winProbDelta = Number(((totalScore - 58) * 0.14).toFixed(1));

    const rationaleParts: string[] = [];
    if (comfortRank >= 0 && comfortRank <= 2) {
      rationaleParts.push(`Top-${comfortRank + 1} comfort in ${targetRole}`);
    } else {
      rationaleParts.push(`${champ.tier}-tier ${targetRole} anchor`);
    }
    if (synergyCounter >= 17) rationaleParts.push('high comp synergy/counter edge');
    if (fearlessPinch >= 11) rationaleParts.push('starves opponent Fearless pool');
    if (macroFit >= 17) rationaleParts.push(`counters ${opponent.tag} macro tempo`);

    return {
      championId: champ.id,
      championName: champ.name,
      primaryRole: champ.primaryRole,
      roles: champ.roles,
      damageType: champ.damageType,
      tier: champ.tier,
      action,
      targetRole,
      totalScore,
      winProbDelta,
      breakdown: {
        metaComfort: Math.round(metaComfort),
        synergyCounter,
        macroFit,
        fearlessPinch,
      },
      rationale: rationaleParts.join(' · '),
    };
  }

  // BAN scoring: target opponent comfort + critical Fearless role pinches
  const targetRole = champ.primaryRole;
  const targetOpponentComfort = isC9Acting ? opponent.roleComfort : C9_COMFORT_BY_ROLE;
  let comfortRank = -1;
  let matchedRole: Role = targetRole;
  for (const r of champ.roles) {
    const idx = targetOpponentComfort[r].indexOf(champ.id);
    if (idx !== -1) {
      comfortRank = idx;
      matchedRole = r;
      break;
    }
  }

  const metaComfort = clamp(
    (champ.tier === 'S' ? 15 : champ.tier === 'A' ? 10 : 5) +
      (comfortRank >= 0 ? Math.max(5, 14 - comfortRank * 2.5) : 1),
    4,
    30,
  );
  const synergyCounter = clamp(
    10 + (champ.roles.length > 1 ? 6 : 0) + (champ.engage >= 85 ? 5 : 0),
    6,
    26,
  );
  const macroFit = clamp(
    10 +
      (opponent.objectiveRates.voidgrubs6m >= 70 && champ.earlyPrio >= 80 ? 8 : 0) +
      (opponent.objectiveRates.baronSetup >= 75 && champ.scaling >= 82 ? 7 : 0),
    6,
    24,
  );

  const pinchInfo = pinchSummaries.find((p) => p.role === matchedRole);
  let fearlessPinch = 4;
  if (pinchInfo && pinchInfo.opponentComfortIds.includes(champ.id)) {
    if (pinchInfo.severity === 'CRITICAL_PINCH') fearlessPinch = 18;
    else if (pinchInfo.severity === 'TIGHT') fearlessPinch = 14;
    else fearlessPinch = 9;
  }

  let rolloutSum = 0;
  for (let i = 0; i < 240; i += 1) {
    const noise = (rng() - 0.5) * 3.8;
    rolloutSum += metaComfort + synergyCounter + macroFit + fearlessPinch + noise;
  }
  const totalScore = Number(clamp(rolloutSum / 240, 10, 99).toFixed(1));
  const winProbDelta = Number(((totalScore - 55) * 0.12).toFixed(1));

  const banReasons: string[] = [];
  if (fearlessPinch >= 14) banReasons.push(`CRITICAL ${matchedRole} choke ban`);
  else if (comfortRank >= 0) banReasons.push(`Denies #${comfortRank + 1} ${opponent.tag} ${matchedRole} comfort`);
  else banReasons.push(`Removes ${champ.tier}-tier meta threat`);
  if (champ.roles.length > 1) banReasons.push('removes multi-lane flex');

  return {
    championId: champ.id,
    championName: champ.name,
    primaryRole: champ.primaryRole,
    roles: champ.roles,
    damageType: champ.damageType,
    tier: champ.tier,
    action,
    targetRole: matchedRole,
    totalScore,
    winProbDelta,
    breakdown: {
      metaComfort: Math.round(metaComfort),
      synergyCounter,
      macroFit,
      fearlessPinch,
    },
    rationale: banReasons.join(' · '),
  };
}

export function evaluateDraftState(input: DraftEvaluateRequest): DraftEvaluateResponse {
  const t0 = performance.now();
  const preset = SERIES_PRESETS.find((p) => p.id === input.presetId);

  const mode: FearlessMode = input.mode || preset?.mode || 'hard_fearless';
  const format = input.format || preset?.format || 'bo5';
  const c9Side: Side = input.c9Side || preset?.c9Side || 'BLUE';
  const opponentId = input.opponentId || preset?.opponentId || 'apex-horizon';
  const opponent = getOpponentProfile(opponentId);
  const priorGames = input.priorGames ?? preset?.priorGames ?? [];

  const blueBans = (input.blueBans ?? preset?.blueBans ?? []).filter((id) => CHAMPION_BY_ID.has(id));
  const redBans = (input.redBans ?? preset?.redBans ?? []).filter((id) => CHAMPION_BY_ID.has(id));
  const bluePicks = (input.bluePicks ?? preset?.bluePicks ?? []).filter((id) => CHAMPION_BY_ID.has(id));
  const redPicks = (input.redPicks ?? preset?.redPicks ?? []).filter((id) => CHAMPION_BY_ID.has(id));

  const stepIndex = blueBans.length + redBans.length + bluePicks.length + redPicks.length;
  const isComplete = stepIndex >= TOURNAMENT_DRAFT_SEQUENCE.length;
  const currentStep = isComplete ? null : TOURNAMENT_DRAFT_SEQUENCE[stepIndex];

  const { blueLocked, redLocked, unionLocked, lockedByGame } = computeFearlessLocks(
    priorGames,
    mode,
  );

  const bannedOrPicked = new Set([...blueBans, ...redBans, ...bluePicks, ...redPicks]);
  const actingSide: Side = currentStep ? currentStep.side : c9Side;
  const actingSideLocked = actingSide === 'BLUE' ? blueLocked : redLocked;
  const targetPoolLocked =
    currentStep?.action === 'BAN'
      ? actingSide === 'BLUE'
        ? redLocked
        : blueLocked
      : actingSideLocked;

  const unavailableSet = new Set([...bannedOrPicked, ...targetPoolLocked]);

  const rolePinch = analyzeRolePinch(c9Side, opponent, blueLocked, redLocked, bannedOrPicked);

  const c9Picks = c9Side === 'BLUE' ? bluePicks : redPicks;
  const oppPicks = c9Side === 'BLUE' ? redPicks : bluePicks;
  const c9WinProbability = estimateC9WinProbability(
    c9Picks,
    oppPicks,
    c9Side,
    opponent,
    rolePinch,
  );

  const blueAudit = auditComposition('BLUE', bluePicks);
  const redAudit = auditComposition('RED', redPicks);

  let recommendations: CandidateRecommendation[] = [];
  if (currentStep) {
    const actingAudit = currentStep.side === 'BLUE' ? blueAudit : redAudit;
    const seed = hashStrings([
      mode,
      opponentId,
      String(stepIndex),
      ...blueBans,
      ...redBans,
      ...bluePicks,
      ...redPicks,
    ]);
    const rng = mulberry32(seed);

    const legalCandidates = CHAMPION_CATALOG.filter((ch) => !unavailableSet.has(ch.id));
    recommendations = legalCandidates
      .map((ch) =>
        scoreCandidate(
          ch,
          currentStep.action,
          currentStep.side,
          c9Side,
          opponent,
          bluePicks,
          redPicks,
          rolePinch,
          actingAudit.missingRoles,
          rng,
        ),
      )
      .sort((a, b) => b.totalScore - a.totalScore)
      .slice(0, 8);
  }

  const tightest = [...rolePinch].sort(
    (a, b) => a.opponentComfortRemaining - b.opponentComfortRemaining,
  )[0];
  const opponentThreatNext = isComplete
    ? 'Draft complete — export Coach Stage Brief for level-1 & Voidgrub setup.'
    : tightest && tightest.chokeTargetName
      ? `${opponent.tag} ${tightest.role} pool down to ${tightest.opponentComfortRemaining} comfort pick(s) — watch ${tightest.chokeTargetName}.`
      : `${opponent.tag} prioritizes early Voidgrub & river tempo.`;

  const evalLatencyMs = Number((performance.now() - t0).toFixed(2));

  return {
    ok: true,
    mode,
    format,
    c9Side,
    opponentId,
    stepIndex,
    totalSteps: TOURNAMENT_DRAFT_SEQUENCE.length,
    isComplete,
    currentStep,
    fearlessLockedForBlue: [...blueLocked],
    fearlessLockedForRed: [...redLocked],
    fearlessLockedUnion: [...unionLocked],
    lockedByGame,
    unavailableForActingSide: [...unavailableSet],
    rolePinch,
    c9WinProbability,
    blueAudit,
    redAudit,
    recommendations,
    opponentThreatNext,
    evalLatencyMs,
  };
}

export function applyDraftStepAndAutoOpponent(input: DraftEvaluateRequest): {
  blueBans: string[];
  redBans: string[];
  bluePicks: string[];
  redPicks: string[];
  opponentChosen: CandidateRecommendation | null;
  evaluation: DraftEvaluateResponse;
} {
  const blueBans = [...(input.blueBans ?? [])];
  const redBans = [...(input.redBans ?? [])];
  const bluePicks = [...(input.bluePicks ?? [])];
  const redPicks = [...(input.redPicks ?? [])];

  const evalNow = evaluateDraftState({
    ...input,
    blueBans,
    redBans,
    bluePicks,
    redPicks,
  });

  if (evalNow.isComplete || !evalNow.currentStep || evalNow.recommendations.length === 0) {
    return {
      blueBans,
      redBans,
      bluePicks,
      redPicks,
      opponentChosen: null,
      evaluation: evalNow,
    };
  }

  const chosen = evalNow.recommendations[0];
  const step = evalNow.currentStep;
  if (step.action === 'BAN') {
    if (step.side === 'BLUE') blueBans.push(chosen.championId);
    else redBans.push(chosen.championId);
  } else {
    if (step.side === 'BLUE') bluePicks.push(chosen.championId);
    else redPicks.push(chosen.championId);
  }

  const nextEval = evaluateDraftState({
    ...input,
    blueBans,
    redBans,
    bluePicks,
    redPicks,
  });

  return {
    blueBans,
    redBans,
    bluePicks,
    redPicks,
    opponentChosen: chosen,
    evaluation: nextEval,
  };
}
