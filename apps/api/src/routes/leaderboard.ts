import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { Router, type Request, type Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import type { LeaderboardEntry, LeaderboardMeta, LeaderboardResponse } from '@footyprophet/shared';
import { auth } from '../auth/index';
import { db } from '../db/index';
import { matches, predictions, user } from '../db/schema';

const router = Router();

// Assign standard competition ranks: equal values share a rank, next rank skips.
// e.g. [10, 8, 8, 6] → ranks [1, 2, 2, 4]
function assignRanks(rows: { points: number; exactCount: number; outcomeCount: number }[]): number[] {
  const ranks: number[] = new Array(rows.length);
  let i = 0;
  while (i < rows.length) {
    let j = i;
    // Find all rows tied at the same tiebreaker values
    while (
      j < rows.length &&
      rows[j].points === rows[i].points &&
      rows[j].exactCount === rows[i].exactCount &&
      rows[j].outcomeCount === rows[i].outcomeCount
    ) {
      j++;
    }
    for (let k = i; k < j; k++) ranks[k] = i + 1;
    i = j;
  }
  return ranks;
}

// Build ordered leaderboard rows from the DB, then find the signed-in user's row.
async function buildLeaderboard(
  userId: string | undefined,
  filter: { season: number; round?: number },
): Promise<{ rows: LeaderboardEntry[]; ownRow: LeaderboardEntry | null; totalPlayers: number }> {
  const whereClause = filter.round !== undefined
    ? and(
        eq(predictions.season, filter.season),
        eq(predictions.round, filter.round),
        isNotNull(predictions.points),
      )
    : and(
        eq(predictions.season, filter.season),
        isNotNull(predictions.points),
      );

  // Aggregate: sum points, count exact, count outcome per user
  const aggregated = await db
    .select({
      userId: predictions.userId,
      username: user.username,
      points:       sql<number>`COALESCE(SUM(${predictions.points}), 0)`,
      exactCount:   sql<number>`COUNT(CASE WHEN ${predictions.result} = 'exact' THEN 1 END)`,
      outcomeCount: sql<number>`COUNT(CASE WHEN ${predictions.result} = 'outcome' THEN 1 END)`,
    })
    .from(predictions)
    .innerJoin(user, eq(predictions.userId, user.id))
    .where(whereClause)
    .groupBy(predictions.userId, user.username)
    .orderBy(
      desc(sql`COALESCE(SUM(${predictions.points}), 0)`),
      desc(sql`COUNT(CASE WHEN ${predictions.result} = 'exact' THEN 1 END)`),
      desc(sql`COUNT(CASE WHEN ${predictions.result} = 'outcome' THEN 1 END)`),
    );

  const totalPlayers = aggregated.length;

  const ranks = assignRanks(aggregated.map(r => ({
    points: Number(r.points),
    exactCount: Number(r.exactCount),
    outcomeCount: Number(r.outcomeCount),
  })));

  const allEntries: LeaderboardEntry[] = aggregated.map((r, i) => ({
    rank: ranks[i],
    username: r.username ?? r.userId,
    points: Number(r.points),
    exactCount: Number(r.exactCount),
    outcomeCount: Number(r.outcomeCount),
    isOwnRow: r.userId === userId,
  }));

  // Top 50 rows shown; own row always included (may be in top 50 already)
  const TOP_N = 50;
  const rows = allEntries.slice(0, TOP_N);
  const ownEntry = userId ? allEntries.find(e => e.isOwnRow) ?? null : null;

  return { rows, ownRow: ownEntry, totalPlayers };
}

router.get('/leaderboard/season', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const userId = sess?.user.id;

  const seasonParam = req.query.season;
  if (!seasonParam) {
    res.status(400).json({ error: 'season is required' });
    return;
  }
  const season = parseInt(seasonParam as string, 10);
  if (isNaN(season)) {
    res.status(400).json({ error: 'Invalid season' });
    return;
  }

  const { rows, ownRow, totalPlayers } = await buildLeaderboard(userId, { season });

  const meta: LeaderboardMeta = { season, totalPlayers };
  const result: LeaderboardResponse = { rows, ownRow, meta };
  res.json(result);
});

router.get('/leaderboard/round', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const userId = sess?.user.id;

  const seasonParam = req.query.season;
  const roundParam  = req.query.round;
  if (!seasonParam || !roundParam) {
    res.status(400).json({ error: 'season and round are required' });
    return;
  }
  const season = parseInt(seasonParam as string, 10);
  const round  = parseInt(roundParam  as string, 10);
  if (isNaN(season) || isNaN(round)) {
    res.status(400).json({ error: 'Invalid season or round' });
    return;
  }

  const [playedResult] = await db
    .select({ played: sql<number>`COUNT(*)` })
    .from(matches)
    .where(and(eq(matches.season, season), eq(matches.round, round), eq(matches.status, 'finished')));

  const [totalResult] = await db
    .select({ total: sql<number>`COUNT(*)` })
    .from(matches)
    .where(and(eq(matches.season, season), eq(matches.round, round)));

  const { rows, ownRow, totalPlayers } = await buildLeaderboard(userId, { season, round });

  const meta: LeaderboardMeta = {
    season,
    round,
    totalPlayers,
    playedMatches: Number(playedResult?.played ?? 0),
    totalMatches:  Number(totalResult?.total  ?? 0),
  };
  const result: LeaderboardResponse = { rows, ownRow, meta };
  res.json(result);
});

export default router;
