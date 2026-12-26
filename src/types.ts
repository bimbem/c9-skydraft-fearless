export type Role = 'TOP' | 'JNG' | 'MID' | 'BOT' | 'SUP';
export type Side = 'BLUE' | 'RED';
export type DamageType = 'AD' | 'AP' | 'MIXED';
export type FearlessMode = 'hard_fearless' | 'soft_fearless' | 'standard';
export type SeriesFormat = 'bo3' | 'bo5';
export type DraftPhase = 'BAN_1' | 'PICK_1' | 'BAN_2' | 'PICK_2' | 'COMPLETE';
export type DraftAction = 'BAN' | 'PICK';
export type RiftPhase = 'early_pathing' | 'mid_objectives' | 'late_vision';

export interface ChampionProfile {
  id: string;
  name: string;
  title: string;
  roles: Role[];
  primaryRole: Role;
  damageType: DamageType;
  tier: 'S' | 'A' | 'B';
  earlyPrio: number;
  scaling: number;
  engage: number;
  frontline: number;
  peel: number;
  objectiveSpeed: number;
  waveclear: number;
  tags: string[];
  synergyWith: Record<string, number>;
  counters: Record<string, number>;
}

export interface RiftZone {
  id: string;
  phase: RiftPhase;
  x: number;
  y: number;
  radius: number;
  intensity: number;
  type: 'ward' | 'path' | 'contest' | 'dive';
  label: string;
  detail: string;
}

export interface ObjectiveRates {
  voidgrubs6m: number;
  firstDrake: number;
  herald14m: number;
  atakhan20m: number;
  baronSetup: number;
  early15mGoldDelta: number;
}

export interface OpponentScoutingProfile {
  id: string;
  name: string;
  tag: string;
  regionStyle: string;
  playStyleSummary: string;
  blueWinRate: number;
  redWinRate: number;
  objectiveRates: ObjectiveRates;
  roleComfort: Record<Role, string[]>;
  macroWeaknesses: string[];
  coachCounterPlan: string[];
  riftZones: RiftZone[];
}

export interface PriorGameRecord {
  gameNumber: number;
  bluePicks: string[];
  redPicks: string[];
  winner: Side;
  durationMin: number;
  keyNote: string;
}

export interface SeriesPreset {
  id: string;
  label: string;
  seriesScore: string;
  currentGame: number;
  format: SeriesFormat;
  mode: FearlessMode;
  opponentId: string;
  c9Side: Side;
  priorGames: PriorGameRecord[];
  blueBans: string[];
  redBans: string[];
  bluePicks: string[];
  redPicks: string[];
}

export interface DraftStepSpec {
  index: number;
  phase: Exclude<DraftPhase, 'COMPLETE'>;
  action: DraftAction;
  side: Side;
  label: string;
}

export interface RolePinchSummary {
  role: Role;
  c9ComfortRemaining: number;
  opponentComfortRemaining: number;
  opponentComfortIds: string[];
  totalPoolRemaining: number;
  severity: 'SAFE' | 'TIGHT' | 'CRITICAL_PINCH';
  chokeTargetId: string | null;
  chokeTargetName: string | null;
}

export interface CompAudit {
  side: Side;
  adCount: number;
  apCount: number;
  mixedCount: number;
  adSharePct: number;
  apSharePct: number;
  frontline: number;
  engage: number;
  earlyPrio: number;
  objectiveSpeed: number;
  scaling: number;
  filledRoles: Role[];
  missingRoles: Role[];
  warnings: string[];
}

export interface ScoreBreakdown {
  metaComfort: number;
  synergyCounter: number;
  macroFit: number;
  fearlessPinch: number;
}

export interface CandidateRecommendation {
  championId: string;
  championName: string;
  primaryRole: Role;
  roles: Role[];
  damageType: DamageType;
  tier: 'S' | 'A' | 'B';
  action: DraftAction;
  targetRole: Role;
  totalScore: number;
  winProbDelta: number;
  breakdown: ScoreBreakdown;
  rationale: string;
}

export interface DraftEvaluateRequest {
  presetId?: string;
  c9Side?: Side;
  opponentId?: string;
  mode?: FearlessMode;
  format?: SeriesFormat;
  priorGames?: PriorGameRecord[];
  blueBans?: string[];
  redBans?: string[];
  bluePicks?: string[];
  redPicks?: string[];
}

export interface DraftEvaluateResponse {
  ok: true;
  mode: FearlessMode;
  format: SeriesFormat;
  c9Side: Side;
  opponentId: string;
  stepIndex: number;
  totalSteps: number;
  isComplete: boolean;
  currentStep: DraftStepSpec | null;
  fearlessLockedForBlue: string[];
  fearlessLockedForRed: string[];
  fearlessLockedUnion: string[];
  lockedByGame: Record<string, number>;
  unavailableForActingSide: string[];
  rolePinch: RolePinchSummary[];
  c9WinProbability: number;
  blueAudit: CompAudit;
  redAudit: CompAudit;
  recommendations: CandidateRecommendation[];
  opponentThreatNext: string;
  evalLatencyMs: number;
}

export interface GridIngestSummary {
  ok: true;
  source: 'live_grid' | 'sample_grid_payload' | 'custom_grid_json';
  seriesId: string;
  tournamentName: string;
  blueTeamName: string;
  redTeamName: string;
  priorGames: PriorGameRecord[];
  macroSignals: {
    avgGameDurationMin: number;
    blueTeamWinRatePct: number;
    totalKillsTracked: number;
    topPickedChampions: Array<{ championId: string; name: string; picks: number }>;
  };
  warnings: string[];
}
