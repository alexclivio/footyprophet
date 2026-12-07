export type MatchStatus = "scheduled" | "postponed" | "finished" | "cancelled";
export type PredictionResult = "exact" | "outcome" | "miss";

export type HealthResponse = { ok: boolean };

export interface CurrentRoundResponse {
  season: number;
  round: number;
}

// Same shape, different semantic: the round users can still submit predictions for
export type OpenRoundResponse = CurrentRoundResponse;

export interface TeamDto {
  id: number;
  name: string;
  shortName: string;
  crestUrl: string | null;
}

export interface PredictionDto {
  homeGoals: number;
  awayGoals: number;
  isBanker: boolean;
  points: number | null;
  result: PredictionResult | null;
}

export interface MatchDto {
  id: number;
  round: number;
  kickoffAt: string; // ISO 8601, UTC
  status: MatchStatus;
  homeTeam: TeamDto;
  awayTeam: TeamDto;
  homeScore: number | null;
  awayScore: number | null;
  isLocked: boolean;             // server-computed: now >= kickoffAt
  prediction: PredictionDto | null; // null if not signed in or no prediction yet
}

export type RoundMatchesResponse = MatchDto[];

export interface MeResponse {
  id: string;
  email: string;
  name: string;            // Google display name; used as avatar-initial fallback
  username: string | null; // null until the user picks one after first login
  usernameChangedAt: string | null; // ISO string; null = never changed / first pick not done
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  points: number;
  exactCount: number;
  outcomeCount: number;
  isOwnRow: boolean;
}

export interface LeaderboardMeta {
  season: number;
  totalPlayers: number;
  completedRounds?: number;
  round?: number;
  playedMatches?: number;
  totalMatches?: number;
  bankerMatch?: { homeTeam: string; awayTeam: string; kickoffAt: string; isLocked: boolean } | null;
  bestRound?: { round: number; points: number } | null;
}

export interface LeaderboardResponse {
  rows: LeaderboardEntry[];
  ownRow: LeaderboardEntry | null; // null when signed out or user has no predictions
  meta: LeaderboardMeta;
}
