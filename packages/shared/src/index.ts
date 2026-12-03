export type MatchStatus = "scheduled" | "postponed" | "finished" | "cancelled";

export type HealthResponse = { ok: boolean };

export interface CurrentRoundResponse {
  season: number;
  round: number;
}

export interface TeamDto {
  id: number;
  name: string;
  shortName: string;
  crestUrl: string | null;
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
}

export type RoundMatchesResponse = MatchDto[];
