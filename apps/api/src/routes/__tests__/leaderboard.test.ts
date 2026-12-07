import 'dotenv/config';
import { beforeAll, afterAll, afterEach, describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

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
import { and, eq, inArray, sql } from 'drizzle-orm';
import { app } from '../../app';
import { db } from '../../db/index';
import { matches, predictions, user } from '../../db/schema';
import { auth } from '../../auth/index';

const testUserId = `lb-test-${randomUUID()}`;

let pastSeason: number | null = null;
let pastRound: number | null = null;
let pastMatchId: number | null = null;

function mockSignedIn() {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: {
      id: testUserId, name: 'LB Test', email: `${testUserId}@test.com`,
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

beforeAll(async () => {
  await db.insert(user).values({
    id: testUserId,
    name: 'LB Test User',
    email: `${testUserId}@test.com`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Find a fully past round (round 1 of the latest season is always past)
  const [latestSeason] = await db
    .select({ season: matches.season })
    .from(matches)
    .orderBy(sql`${matches.season} DESC`)
    .limit(1);

  if (!latestSeason) return;

  const [round1Match] = await db
    .select({ id: matches.id, season: matches.season, round: matches.round })
    .from(matches)
    .where(and(eq(matches.season, latestSeason.season), eq(matches.round, 1)))
    .limit(1);

  if (round1Match) {
    pastMatchId  = round1Match.id;
    pastSeason   = round1Match.season;
    pastRound    = round1Match.round;
  }
});

afterAll(async () => {
  await db.delete(user).where(eq(user.id, testUserId));
});

describe('GET /api/leaderboard/round — L5 unscored predictions', () => {
  it('shows a user with unscored predictions at 0 pts', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) {
      console.warn('No past match found — skipping test');
      return;
    }

    // Insert a prediction with no points/result
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: pastMatchId,
      season: pastSeason,
      round: pastRound,
      homeGoals: 1,
      awayGoals: 0,
      isBanker: false,
      points: null,
      result: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);

    expect(res.status).toBe(200);

    const ownRow = res.body.ownRow;
    expect(ownRow).not.toBeNull();
    expect(ownRow.points).toBe(0);
    expect(ownRow.exactCount).toBe(0);
    expect(ownRow.outcomeCount).toBe(0);

    // Clean up
    await db.delete(predictions).where(
      and(eq(predictions.userId, testUserId), eq(predictions.matchId, pastMatchId)),
    );
  });

  it('excludes a user with no predictions from the leaderboard', async () => {
    if (pastSeason === null || pastRound === null) return;

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);

    expect(res.status).toBe(200);
    // User has no predictions → ownRow is null
    expect(res.body.ownRow).toBeNull();
    // User should not appear in rows either
    const inRows = (res.body.rows as Array<{ isOwnRow: boolean }>).some(r => r.isOwnRow);
    expect(inRows).toBe(false);
  });
});

describe('GET /api/leaderboard/season — L5 unscored predictions', () => {
  it('shows a user with unscored predictions at 0 pts on season board', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) return;

    await db.insert(predictions).values({
      userId: testUserId,
      matchId: pastMatchId,
      season: pastSeason,
      round: pastRound,
      homeGoals: 2,
      awayGoals: 1,
      isBanker: false,
      points: null,
      result: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/season?season=${pastSeason}`);

    expect(res.status).toBe(200);

    const ownRow = res.body.ownRow;
    expect(ownRow).not.toBeNull();
    expect(ownRow.points).toBe(0);

    await db.delete(predictions).where(
      and(eq(predictions.userId, testUserId), eq(predictions.matchId, pastMatchId)),
    );
  });
});

// ── Top-25 cutoff + boundary tie tests ───────────────────────────────────────

describe('GET /api/leaderboard — top-25 cutoff', () => {
  // 25 extra users to manipulate rank positions
  const extraIds = Array.from({ length: 25 }, (_, i) => `lb-top25-${i}-${randomUUID().slice(0, 8)}`);

  beforeAll(async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) return;
    await db.insert(user).values(
      extraIds.map((id, i) => ({
        id,
        name: `Top25 Extra ${i}`,
        email: `${id}@test.com`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
  });

  afterAll(async () => {
    await db.delete(user).where(inArray(user.id, extraIds));
  });

  afterEach(async () => {
    if (!pastMatchId) return;
    await db.delete(predictions).where(
      and(
        eq(predictions.matchId, pastMatchId),
        inArray(predictions.userId, [testUserId, ...extraIds]),
      ),
    );
  });

  it('user ranked in the top 25 appears in rows with isOwnRow true', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) {
      console.warn('skip: no past match'); return;
    }
    // testUser has highest points → rank 1, definitely in top 25
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: pastMatchId,
      season: pastSeason,
      round: pastRound,
      homeGoals: 1,
      awayGoals: 0,
      points: 100,
    });

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);

    expect(res.status).toBe(200);
    expect(res.body.ownRow).not.toBeNull();
    const inRows = (res.body.rows as Array<{ isOwnRow: boolean }>).some(r => r.isOwnRow);
    expect(inRows).toBe(true);
  });

  it('user outside the top 25 is absent from rows but present in ownRow', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) {
      console.warn('skip: no past match'); return;
    }
    // 25 extra users each with higher points (25, 24, …, 1) → ranks 1-25
    await db.insert(predictions).values(
      extraIds.map((id, i) => ({
        userId: id,
        matchId: pastMatchId!,
        season: pastSeason!,
        round: pastRound!,
        homeGoals: 0,
        awayGoals: 0,
        points: 25 - i,
      })),
    );
    // testUser has 0 points → rank 26
    await db.insert(predictions).values({
      userId: testUserId,
      matchId: pastMatchId,
      season: pastSeason,
      round: pastRound,
      homeGoals: 1,
      awayGoals: 0,
      points: 0,
    });

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);

    expect(res.status).toBe(200);
    expect(res.body.ownRow).not.toBeNull();
    expect(res.body.ownRow.rank).toBe(26);
    const inRows = (res.body.rows as Array<{ isOwnRow: boolean }>).some(r => r.isOwnRow);
    expect(inRows).toBe(false);
    // rows must contain exactly 25 entries (no tie at the boundary)
    expect(res.body.rows).toHaveLength(25);
  });

  it('all users tied at the 25th boundary are included in rows', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) {
      console.warn('skip: no past match'); return;
    }
    // extra-0..23 → ranks 1-24 (unique points 24, 23, …, 1)
    await db.insert(predictions).values(
      extraIds.slice(0, 24).map((id, i) => ({
        userId: id,
        matchId: pastMatchId!,
        season: pastSeason!,
        round: pastRound!,
        homeGoals: 0,
        awayGoals: 0,
        points: 24 - i,
      })),
    );
    // extra-24 and testUser both tied at rank 25 (0 points each)
    await db.insert(predictions).values([
      {
        userId: extraIds[24],
        matchId: pastMatchId,
        season: pastSeason,
        round: pastRound,
        homeGoals: 0,
        awayGoals: 0,
        points: 0,
      },
      {
        userId: testUserId,
        matchId: pastMatchId,
        season: pastSeason,
        round: pastRound,
        homeGoals: 1,
        awayGoals: 0,
        points: 0,
      },
    ]);

    mockSignedIn();
    const res = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);

    expect(res.status).toBe(200);
    // All 26 entries should be included (25 cutoff extended to include both rank-25 users)
    expect(res.body.rows).toHaveLength(26);
    const inRows = (res.body.rows as Array<{ isOwnRow: boolean }>).some(r => r.isOwnRow);
    expect(inRows).toBe(true);
    expect(res.body.ownRow.rank).toBe(25);
  });
});

describe('GET /api/leaderboard — kit fields returned', () => {
  it('includes saved kit fields in both round and season leaderboard rows', async () => {
    if (!pastMatchId || pastSeason === null || pastRound === null) {
      console.warn('skip: no past match'); return;
    }

    // Set kit customisation on the test user
    await db.update(user)
      .set({ kitPrimary: 'black', kitSecondary: 'red', kitPattern: 'stripes', kitText: 'white' })
      .where(eq(user.id, testUserId));

    await db.insert(predictions).values({
      userId: testUserId,
      matchId: pastMatchId,
      season: pastSeason,
      round: pastRound,
      homeGoals: 1,
      awayGoals: 0,
      isBanker: false,
      points: null,
      result: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    mockSignedIn();

    const roundRes = await request(app)
      .get(`/api/leaderboard/round?season=${pastSeason}&round=${pastRound}`);
    expect(roundRes.status).toBe(200);
    expect(roundRes.body.ownRow.kitPrimary).toBe('black');
    expect(roundRes.body.ownRow.kitSecondary).toBe('red');
    expect(roundRes.body.ownRow.kitPattern).toBe('stripes');
    expect(roundRes.body.ownRow.kitText).toBe('white');
    const roundRow = (roundRes.body.rows as Array<{ isOwnRow: boolean; kitPrimary: string }>)
      .find(r => r.isOwnRow);
    expect(roundRow?.kitPrimary).toBe('black');

    const seasonRes = await request(app)
      .get(`/api/leaderboard/season?season=${pastSeason}`);
    expect(seasonRes.status).toBe(200);
    expect(seasonRes.body.ownRow.kitPrimary).toBe('black');
    expect(seasonRes.body.ownRow.kitPattern).toBe('stripes');

    // Clean up
    await db.delete(predictions).where(
      and(eq(predictions.userId, testUserId), eq(predictions.matchId, pastMatchId)),
    );
    await db.update(user)
      .set({ kitPrimary: null, kitSecondary: null, kitPattern: null, kitText: null })
      .where(eq(user.id, testUserId));
  });
});
