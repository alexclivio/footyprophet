import { and, desc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Router, type Request, type Response } from 'express';
import type { CurrentRoundResponse, MatchDto, OpenRoundResponse, RoundMatchesResponse } from '@footyprophet/shared';
import { db } from '../db/index';
import { matches, teams } from '../db/schema';

const router = Router();

router.get('/rounds/current', async (_req: Request, res: Response) => {
  const [latest] = await db
    .select({ season: matches.season })
    .from(matches)
    .orderBy(desc(matches.season))
    .limit(1);

  if (!latest) {
    res.status(404).json({ error: 'No matches found' });
    return;
  }

  const { season } = latest;

  // Highest round whose earliest kickoff has already passed
  const [currentRound] = await db
    .select({ round: matches.round })
    .from(matches)
    .where(eq(matches.season, season))
    .groupBy(matches.round)
    .having(sql`min(${matches.kickoffAt}) <= now()`)
    .orderBy(desc(matches.round))
    .limit(1);

  const round = currentRound?.round ?? 1;
  const result: CurrentRoundResponse = { season, round };
  res.json(result);
});

router.get('/rounds/open', async (_req: Request, res: Response) => {
  const [latest] = await db
    .select({ season: matches.season })
    .from(matches)
    .orderBy(desc(matches.season))
    .limit(1);

  if (!latest) {
    res.status(404).json({ error: 'No matches found' });
    return;
  }

  const { season } = latest;

  // One query: for every round in this season, get its earliest and latest kickoff
  const roundKickoffs = await db
    .select({
      round: matches.round,
      earliest: sql<Date | null>`min(${matches.kickoffAt})`,
      latest: sql<Date | null>`max(${matches.kickoffAt})`,
    })
    .from(matches)
    .where(eq(matches.season, season))
    .groupBy(matches.round)
    .orderBy(desc(matches.round));

  if (roundKickoffs.length === 0) {
    res.status(404).json({ error: 'No rounds found' });
    return;
  }

  const now = new Date();
  const maxRound = roundKickoffs[0].round;

  // Current round: highest round whose earliest kickoff has passed
  const currentRow = roundKickoffs.find(
    r => r.earliest !== null && new Date(r.earliest).getTime() <= now.getTime()
  );
  const currentRound = currentRow?.round ?? 1;

  // Open round: use current round if it still has at least one future match;
  // otherwise advance to the next round (capped at the last round of the season)
  const latestInCurrent = currentRow?.latest;
  const hasUpcoming = latestInCurrent !== null && latestInCurrent !== undefined
    ? new Date(latestInCurrent).getTime() > now.getTime()
    : true; // before the season: round 1 is entirely upcoming

  const round = hasUpcoming ? currentRound : Math.min(currentRound + 1, maxRound);
  const result: OpenRoundResponse = { season, round };
  res.json(result);
});

router.get('/rounds/:season/:round/matches', async (req: Request, res: Response) => {
  const season = parseInt(req.params.season as string, 10);
  const round = parseInt(req.params.round as string, 10);

  if (isNaN(season) || isNaN(round)) {
    res.status(400).json({ error: 'Invalid season or round' });
    return;
  }

  const homeTeam = alias(teams, 'home_team');
  const awayTeam = alias(teams, 'away_team');

  const rows = await db
    .select({
      id: matches.id,
      round: matches.round,
      kickoffAt: matches.kickoffAt,
      status: matches.status,
      homeScore: matches.homeScore,
      awayScore: matches.awayScore,
      homeTeamId: homeTeam.id,
      homeTeamName: homeTeam.name,
      homeTeamShortName: homeTeam.shortName,
      homeTeamCrestUrl: homeTeam.crestUrl,
      awayTeamId: awayTeam.id,
      awayTeamName: awayTeam.name,
      awayTeamShortName: awayTeam.shortName,
      awayTeamCrestUrl: awayTeam.crestUrl,
    })
    .from(matches)
    .innerJoin(homeTeam, eq(matches.homeTeamId, homeTeam.id))
    .innerJoin(awayTeam, eq(matches.awayTeamId, awayTeam.id))
    .where(and(eq(matches.season, season), eq(matches.round, round)))
    .orderBy(matches.kickoffAt);

  const result: RoundMatchesResponse = rows.map((row): MatchDto => ({
    id: row.id,
    round: row.round,
    kickoffAt: row.kickoffAt.toISOString(),
    status: row.status,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    homeTeam: {
      id: row.homeTeamId,
      name: row.homeTeamName,
      shortName: row.homeTeamShortName,
      crestUrl: row.homeTeamCrestUrl,
    },
    awayTeam: {
      id: row.awayTeamId,
      name: row.awayTeamName,
      shortName: row.awayTeamShortName,
      crestUrl: row.awayTeamCrestUrl,
    },
  }));

  res.json(result);
});

export default router;
