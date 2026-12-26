import { CHAMPION_BY_ID } from './data/pro-telemetry.ts';
import { evaluateDraftState, getOpponentProfile } from './fearless-engine.ts';
import type { DraftEvaluateRequest, OpponentScoutingProfile } from './types.ts';

export function buildScoutingPayload(opponentId?: string): {
  ok: true;
  opponent: OpponentScoutingProfile;
} {
  return {
    ok: true,
    opponent: getOpponentProfile(opponentId),
  };
}

export function buildCoachStageBrief(input: DraftEvaluateRequest): {
  ok: true;
  title: string;
  markdown: string;
  c9WinProbability: number;
  fearlessLockedCount: number;
} {
  const evalRes = evaluateDraftState(input);
  const opponent = getOpponentProfile(evalRes.opponentId);
  const nameOf = (id: string) => CHAMPION_BY_ID.get(id)?.name || id;

  const criticalPinches = evalRes.rolePinch
    .filter((p) => p.severity !== 'SAFE')
    .map(
      (p) =>
        `- **${p.role} (${p.severity}):** ${opponent.tag} has ${p.opponentComfortRemaining} comfort pick(s) left${p.chokeTargetName ? ` (choke target: ${p.chokeTargetName})` : ''}.`,
    );

  const topRecs = evalRes.recommendations
    .slice(0, 3)
    .map(
      (r, idx) =>
        `${idx + 1}. **${r.championName}** (${r.action} · ${r.targetRole} · Score ${r.totalScore}/99) — ${r.rationale}`,
    );

  const markdown = [
    `# Cloud9 Stage Brief — vs ${opponent.name} (${opponent.tag})`,
    '',
    `- **Format / Mode:** ${evalRes.format.toUpperCase()} (${evalRes.mode.replace('_', ' ')})`,
    `- **Cloud9 Side:** ${evalRes.c9Side} | **Estimated Win Probability:** ${evalRes.c9WinProbability}%`,
    `- **Fearless Graveyard:** ${evalRes.fearlessLockedUnion.length} champion(s) locked from prior games`,
    '',
    '## Current Draft Board',
    `- **Blue Bans:** ${input.blueBans?.map(nameOf).join(', ') || 'None yet'}`,
    `- **Red Bans:** ${input.redBans?.map(nameOf).join(', ') || 'None yet'}`,
    `- **Blue Picks:** ${input.bluePicks?.map(nameOf).join(', ') || 'None yet'}`,
    `- **Red Picks:** ${input.redPicks?.map(nameOf).join(', ') || 'None yet'}`,
    '',
    '## Fearless Role Pinch Alerts',
    ...(criticalPinches.length > 0 ? criticalPinches : ['- All 5 opponent roles currently have >= 3 comfort picks available.']),
    '',
    '## Next-Step AI Recommendations',
    ...(topRecs.length > 0 ? topRecs : ['- Draft complete. Lock in runes and level-1 river wards.']),
    '',
    `## GRID Macro Gameplan (${opponent.regionStyle})`,
    `- **Objective Tendencies:** Voidgrubs 6m ${opponent.objectiveRates.voidgrubs6m}% | First Drake ${opponent.objectiveRates.firstDrake}% | Atakhan 20m ${opponent.objectiveRates.atakhan20m}% | Baron ${opponent.objectiveRates.baronSetup}%`,
    ...opponent.coachCounterPlan.map((c) => `- ${c}`),
  ].join('\n');

  return {
    ok: true,
    title: `Cloud9 vs ${opponent.tag} — Stage Brief`,
    markdown,
    c9WinProbability: evalRes.c9WinProbability,
    fearlessLockedCount: evalRes.fearlessLockedUnion.length,
  };
}
