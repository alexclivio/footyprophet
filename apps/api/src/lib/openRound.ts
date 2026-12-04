import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index';
import { matches } from '../db/schema';

/** Returns the open round number for the given season. */
export async function getOpenRound(season: number): Promise<number> {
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

  if (roundKickoffs.length === 0) return 1;

  const now = new Date();
  const maxRound = roundKickoffs[0].round;

  const currentRow = roundKickoffs.find(
    r => r.earliest !== null && new Date(r.earliest).getTime() <= now.getTime()
  );
  const currentRound = currentRow?.round ?? 1;

  const latestInCurrent = currentRow?.latest;
  const hasUpcoming =
    latestInCurrent != null
      ? new Date(latestInCurrent).getTime() > now.getTime()
      : true;

  return hasUpcoming ? currentRound : Math.min(currentRound + 1, maxRound);
}
