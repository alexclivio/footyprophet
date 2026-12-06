import { and, eq, sql } from 'drizzle-orm';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { fromNodeHeaders } from 'better-auth/node';
import type { PredictionDto } from '@footyprophet/shared';
import { auth } from '../auth/index';
import { db } from '../db/index';
import { matches, predictions } from '../db/schema';
import { getOpenRound } from '../lib/openRound';

const router = Router();

const predictionBodySchema = z.object({
  homeGoals: z.number().int().min(0).max(20),
  awayGoals: z.number().int().min(0).max(20),
});

const bankerBodySchema = z.object({
  matchId: z.number().int().positive(),
});

router.put('/matches/:id/prediction', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const matchId = parseInt(req.params.id as string, 10);
  if (isNaN(matchId)) { res.status(400).json({ error: 'Invalid match ID' }); return; }

  const parsed = predictionBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'homeGoals and awayGoals must be integers between 0 and 20' });
    return;
  }

  const [match] = await db
    .select({ id: matches.id, season: matches.season, round: matches.round, kickoffAt: matches.kickoffAt })
    .from(matches)
    .where(eq(matches.id, matchId));

  if (!match) { res.status(404).json({ error: 'Match not found' }); return; }

  const openRound = await getOpenRound(match.season);
  if (match.round !== openRound) {
    res.status(409).json({ error: 'Predictions are only accepted for the current open round' });
    return;
  }

  if (new Date() >= new Date(match.kickoffAt)) {
    res.status(409).json({ error: 'This match has already started' });
    return;
  }

  const { homeGoals, awayGoals } = parsed.data;
  const userId = sess.user.id;

  const [prediction] = await db
    .insert(predictions)
    .values({ userId, matchId, season: match.season, round: match.round, homeGoals, awayGoals })
    .onConflictDoUpdate({
      target: [predictions.userId, predictions.matchId],
      // Preserve isBanker; only update the score
      set: { homeGoals, awayGoals, updatedAt: new Date() },
    })
    .returning({
      homeGoals: predictions.homeGoals,
      awayGoals: predictions.awayGoals,
      isBanker: predictions.isBanker,
      points: predictions.points,
      result: predictions.result,
    });

  res.json(prediction as PredictionDto);
});

router.put('/rounds/:season/:round/banker', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const season = parseInt(req.params.season as string, 10);
  const round = parseInt(req.params.round as string, 10);
  if (isNaN(season) || isNaN(round)) {
    res.status(400).json({ error: 'Invalid season or round' }); return;
  }

  const parsed = bankerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'matchId must be a positive integer' }); return;
  }

  const { matchId } = parsed.data;

  const [match] = await db
    .select({ id: matches.id, kickoffAt: matches.kickoffAt })
    .from(matches)
    .where(and(eq(matches.id, matchId), eq(matches.season, season), eq(matches.round, round)));

  if (!match) { res.status(404).json({ error: 'Match not found in this round' }); return; }

  const openRound = await getOpenRound(season);
  if (round !== openRound) {
    res.status(409).json({ error: 'Banker can only be set in the current open round' });
    return;
  }

  if (new Date() >= new Date(match.kickoffAt)) {
    res.status(409).json({ error: 'Cannot set banker on a match that has already started' });
    return;
  }

  const userId = sess.user.id;

  const [existingPrediction] = await db
    .select({ id: predictions.id })
    .from(predictions)
    .where(and(eq(predictions.userId, userId), eq(predictions.matchId, matchId)));

  if (!existingPrediction) {
    res.status(409).json({ error: 'You must predict this match before setting it as your banker' });
    return;
  }

  // Reject if the user's current banker for this round has already kicked off
  const [lockedBanker] = await db
    .select({ matchId: predictions.matchId })
    .from(predictions)
    .innerJoin(matches, eq(predictions.matchId, matches.id))
    .where(and(
      eq(predictions.userId, userId),
      eq(predictions.season, season),
      eq(predictions.round, round),
      eq(predictions.isBanker, true),
      sql`${matches.kickoffAt} <= NOW()`,
    ));

  if (lockedBanker) {
    res.status(403).json({ error: 'Your 2× pick has already kicked off — you cannot change your banker for this round' });
    return;
  }

  // Atomically clear the old banker and set the new one.
  // The clear step only targets predictions whose match has not yet kicked off,
  // so a banker can never be stripped once its match has started.
  await db.transaction(async (tx) => {
    const [currentBanker] = await tx
      .select({ matchId: predictions.matchId, kickoffAt: matches.kickoffAt })
      .from(predictions)
      .innerJoin(matches, eq(predictions.matchId, matches.id))
      .where(and(
        eq(predictions.userId, userId),
        eq(predictions.season, season),
        eq(predictions.round, round),
        eq(predictions.isBanker, true),
      ));

    if (currentBanker && new Date() < currentBanker.kickoffAt) {
      await tx
        .update(predictions)
        .set({ isBanker: false, updatedAt: new Date() })
        .where(and(eq(predictions.userId, userId), eq(predictions.matchId, currentBanker.matchId)));
    }

    await tx
      .update(predictions)
      .set({ isBanker: true, updatedAt: new Date() })
      .where(and(eq(predictions.userId, userId), eq(predictions.matchId, matchId)));
  });

  res.json({ ok: true });
});

export default router;
