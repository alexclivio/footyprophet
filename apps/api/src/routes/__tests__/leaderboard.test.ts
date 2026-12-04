import 'dotenv/config';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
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
import { and, eq, sql } from 'drizzle-orm';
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
