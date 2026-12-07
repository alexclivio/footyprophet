import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

// Mocks must be declared before the app is imported so Vitest hoists them
vi.mock('better-auth/node', () => ({
  fromNodeHeaders: (h: unknown) => h,
  toNodeHandler: () => (_req: unknown, _res: unknown, next?: () => void) => { next?.(); },
}));

vi.mock('../../auth/index', () => ({
  auth: {
    api: {
      getSession: vi.fn().mockResolvedValue(null),
    },
  },
}));

import request from 'supertest';
import { and, eq, sql } from 'drizzle-orm';
import { app } from '../../app';
import { db } from '../../db/index';
import { matches, predictions, user } from '../../db/schema';
import { auth } from '../../auth/index';

// ── Test state ────────────────────────────────────────────────────────────────

const testUserId = `test-${randomUUID()}`;

// IDs discovered from the live DB in beforeAll
let pastRoundMatchId: number | null = null;
let pastRoundSeason: number | null = null;
let openRoundMatchId: number | null = null;
let openRoundSeason: number | null = null;
let openRoundRound: number | null = null;
let startedMatchInOpenRound: number | null = null; // only set if one exists

// ── Helpers ───────────────────────────────────────────────────────────────────

function mockSignedIn() {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: {
      id: testUserId, name: 'Test', email: `${testUserId}@test.com`,
      emailVerified: true, image: null,
      createdAt: new Date(), updatedAt: new Date(),
    },
    session: {
      id: 'sess', token: 'tok', userId: testUserId,
      expiresAt: new Date(Date.now() + 86400_000),
      createdAt: new Date(), updatedAt: new Date(),
      ipAddress: null, userAgent: null,
    },
  } as any);
}

function mockSignedOut() {
  vi.mocked(auth.api.getSession).mockResolvedValue(null);
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeAll(async () => {
  // Insert a temporary test user (cascade-deletes their predictions in afterAll)
  await db.insert(user).values({
    id: testUserId,
    name: 'Test User',
    email: `${testUserId}@test.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Find the latest season
  const [latestSeason] = await db
    .select({ season: matches.season })
    .from(matches)
    .orderBy(sql`${matches.season} DESC`)
    .limit(1);

  if (!latestSeason) return;
  const season = latestSeason.season;

  // A match from round 1 (definitely a past round for any active season)
  const [round1Match] = await db
    .select({ id: matches.id, season: matches.season })
    .from(matches)
    .where(and(eq(matches.season, season), eq(matches.round, 1)))
    .limit(1);

  if (round1Match) {
    pastRoundMatchId = round1Match.id;
    pastRoundSeason = round1Match.season;
  }

  // Find the open round: the lowest round that still has a future kickoff
  const [futureRow] = await db
    .select({ round: matches.round })
    .from(matches)
    .where(and(eq(matches.season, season), sql`${matches.kickoffAt} > now()`))
    .orderBy(matches.round)
    .limit(1);

  if (!futureRow) return;

  openRoundSeason = season;
  openRoundRound = futureRow.round;

  // Find a match in that round with a future kickoff (safe to predict)
  const [futureMatch] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(and(
      eq(matches.season, season),
      eq(matches.round, openRoundRound),
      sql`${matches.kickoffAt} > now()`,
    ))
    .limit(1);

  if (futureMatch) openRoundMatchId = futureMatch.id;

  // Find a match in the open round that has already kicked off (may not exist)
  const [startedMatch] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(and(
      eq(matches.season, season),
      eq(matches.round, openRoundRound),
      sql`${matches.kickoffAt} <= now()`,
    ))
    .limit(1);

  if (startedMatch) startedMatchInOpenRound = startedMatch.id;
});

afterAll(async () => {
  // Cascade delete removes predictions too
  await db.delete(user).where(eq(user.id, testUserId));
});

// ── PUT /api/matches/:id/prediction ──────────────────────────────────────────

describe('PUT /api/matches/:id/prediction', () => {
  it('returns 401 when not signed in', async () => {
    mockSignedOut();
    const res = await request(app)
      .put('/api/matches/1/prediction')
      .send({ homeGoals: 1, awayGoals: 0 });
    expect(res.status).toBe(401);
  });

  it('returns 400 when homeGoals is below 0', async () => {
    mockSignedIn();
    const res = await request(app)
      .put('/api/matches/1/prediction')
      .send({ homeGoals: -1, awayGoals: 0 });
    expect(res.status).toBe(400);
  });

  it('returns 400 when awayGoals exceeds 20', async () => {
    mockSignedIn();
    const res = await request(app)
      .put('/api/matches/1/prediction')
      .send({ homeGoals: 0, awayGoals: 21 });
    expect(res.status).toBe(400);
  });

  it('returns 400 when goals are non-integer', async () => {
    mockSignedIn();
    const res = await request(app)
      .put('/api/matches/1/prediction')
      .send({ homeGoals: 1.5, awayGoals: 0 });
    expect(res.status).toBe(400);
  });

  it('returns 404 for a non-existent match', async () => {
    mockSignedIn();
    const res = await request(app)
      .put('/api/matches/999999999/prediction')
      .send({ homeGoals: 1, awayGoals: 0 });
    expect(res.status).toBe(404);
  });

  it('returns 409 when match is not in the open round', async () => {
    if (!pastRoundMatchId) { console.log('skip: no round-1 match in DB'); return; }
    mockSignedIn();
    const res = await request(app)
      .put(`/api/matches/${pastRoundMatchId}/prediction`)
      .send({ homeGoals: 1, awayGoals: 0 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/open round/i);
  });

  it('returns 409 when match has already kicked off (open round)', async () => {
    if (!startedMatchInOpenRound) {
      console.log('skip: no started match in the open round at this time');
      return;
    }
    mockSignedIn();
    const res = await request(app)
      .put(`/api/matches/${startedMatchInOpenRound}/prediction`)
      .send({ homeGoals: 1, awayGoals: 0 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/started/i);
  });

  it('creates/updates a prediction for a valid open-round match', async () => {
    if (!openRoundMatchId) { console.log('skip: no open-round match found'); return; }
    mockSignedIn();
    const res = await request(app)
      .put(`/api/matches/${openRoundMatchId}/prediction`)
      .send({ homeGoals: 2, awayGoals: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ homeGoals: 2, awayGoals: 1, isBanker: false });
  });

  it('updates the score and preserves isBanker', async () => {
    if (!openRoundMatchId || !openRoundSeason || !openRoundRound) return;

    // First set this match as banker directly in the DB
    await db.update(predictions)
      .set({ isBanker: true })
      .where(and(eq(predictions.userId, testUserId), eq(predictions.matchId, openRoundMatchId)));

    mockSignedIn();
    const res = await request(app)
      .put(`/api/matches/${openRoundMatchId}/prediction`)
      .send({ homeGoals: 0, awayGoals: 0 });
    expect(res.status).toBe(200);
    expect(res.body.isBanker).toBe(true); // banker must be preserved
    expect(res.body).toMatchObject({ homeGoals: 0, awayGoals: 0 });

    // Reset banker for the banker tests below
    await db.update(predictions)
      .set({ isBanker: false })
      .where(and(eq(predictions.userId, testUserId), eq(predictions.matchId, openRoundMatchId)));
  });
});

// ── PUT /api/rounds/:season/:round/banker ─────────────────────────────────────

describe('PUT /api/rounds/:season/:round/banker', () => {
  it('returns 401 when not signed in', async () => {
    mockSignedOut();
    const res = await request(app)
      .put('/api/rounds/2025/1/banker')
      .send({ matchId: 1 });
    expect(res.status).toBe(401);
  });

  it('returns 400 when matchId is missing', async () => {
    mockSignedIn();
    const res = await request(app)
      .put('/api/rounds/2025/1/banker')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns 409 when round is not the open round', async () => {
    if (!pastRoundMatchId || !pastRoundSeason) { console.log('skip: no round-1 data'); return; }
    mockSignedIn();
    const res = await request(app)
      .put(`/api/rounds/${pastRoundSeason}/1/banker`)
      .send({ matchId: pastRoundMatchId });
    expect(res.status).toBe(409);
  });

  it('returns 409 when match has already kicked off (open round)', async () => {
    if (!startedMatchInOpenRound || !openRoundSeason || !openRoundRound) {
      console.log('skip: no started match in the open round at this time');
      return;
    }
    // Insert a prediction for the started match directly (bypassing the endpoint)
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: startedMatchInOpenRound,
      season: openRoundSeason,
      round: openRoundRound,
      homeGoals: 1,
      awayGoals: 0,
    }).onConflictDoNothing();

    mockSignedIn();
    const res = await request(app)
      .put(`/api/rounds/${openRoundSeason}/${openRoundRound}/banker`)
      .send({ matchId: startedMatchInOpenRound });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/started/i);
  });

  it('returns 409 when user has no prediction for the match', async () => {
    if (!openRoundMatchId || !openRoundSeason || !openRoundRound) return;

    // Ensure there's no prediction for this match
    await db.delete(predictions).where(
      and(eq(predictions.userId, testUserId), eq(predictions.matchId, openRoundMatchId))
    );

    mockSignedIn();
    const res = await request(app)
      .put(`/api/rounds/${openRoundSeason}/${openRoundRound}/banker`)
      .send({ matchId: openRoundMatchId });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/predict/i);
  });

  it('returns 403 when moving banker off a started match in the open round', async () => {
    if (!startedMatchInOpenRound || !openRoundMatchId || !openRoundSeason || !openRoundRound) {
      console.log('skip: requires both a started and a future match in the open round');
      return;
    }

    // Insert a prediction for the started match and mark it as the banker
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: startedMatchInOpenRound,
      season: openRoundSeason,
      round: openRoundRound,
      homeGoals: 1,
      awayGoals: 0,
      isBanker: true,
    }).onConflictDoUpdate({
      target: [predictions.userId, predictions.matchId],
      set: { isBanker: true, updatedAt: new Date() },
    });

    // Insert a prediction for the future match (not yet started)
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: openRoundMatchId,
      season: openRoundSeason,
      round: openRoundRound,
      homeGoals: 2,
      awayGoals: 1,
    }).onConflictDoNothing();

    mockSignedIn();
    const res = await request(app)
      .put(`/api/rounds/${openRoundSeason}/${openRoundRound}/banker`)
      .send({ matchId: openRoundMatchId });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/kicked off|locked/i);

    // The banker on the started match must NOT have been cleared
    const [pred] = await db
      .select({ isBanker: predictions.isBanker })
      .from(predictions)
      .where(and(eq(predictions.userId, testUserId), eq(predictions.matchId, startedMatchInOpenRound)));
    expect(pred?.isBanker).toBe(true);

    // Cleanup
    await db.update(predictions)
      .set({ isBanker: false, updatedAt: new Date() })
      .where(and(eq(predictions.userId, testUserId), eq(predictions.matchId, startedMatchInOpenRound)));
  });

  it('sets the banker when user has a prediction', async () => {
    if (!openRoundMatchId || !openRoundSeason || !openRoundRound) return;

    // Ensure prediction exists
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: openRoundMatchId,
      season: openRoundSeason,
      round: openRoundRound,
      homeGoals: 1,
      awayGoals: 0,
    }).onConflictDoNothing();

    mockSignedIn();
    const res = await request(app)
      .put(`/api/rounds/${openRoundSeason}/${openRoundRound}/banker`)
      .send({ matchId: openRoundMatchId });
    expect(res.status).toBe(200);

    const [pred] = await db
      .select({ isBanker: predictions.isBanker })
      .from(predictions)
      .where(and(eq(predictions.userId, testUserId), eq(predictions.matchId, openRoundMatchId)));
    expect(pred?.isBanker).toBe(true);
  });
});

// ── Grace-period display: server accepts open-round predictions ───────────────
//
// The fixtures page may visually default to the current round (e.g. round 14)
// for the rest of the local calendar day after its last match kicks off.
// The SERVER's open round is already the next round (15), so predictions for
// it must be accepted regardless of what the client displays.

describe('grace-period: server accepts open-round predictions when display defaults to previous round', () => {
  it('accepts a prediction for a future open-round match (the "round 15" in a grace-period scenario)', async () => {
    if (!openRoundMatchId) {
      console.log('skip: no future match found in open round');
      return;
    }
    mockSignedIn();
    const res = await request(app)
      .put(`/api/matches/${openRoundMatchId}/prediction`)
      .send({ homeGoals: 3, awayGoals: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ homeGoals: 3, awayGoals: 1 });
  });
});
