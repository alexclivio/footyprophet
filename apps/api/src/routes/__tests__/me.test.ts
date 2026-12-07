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
import { and, eq } from 'drizzle-orm';
import { app } from '../../app';
import { db } from '../../db/index';
import { matches, predictions, user } from '../../db/schema';
import { auth } from '../../auth/index';

// ── Shared test user ──────────────────────────────────────────────────────────

const testUserId = `me-test-${randomUUID()}`;
const testUsername = 'metest_usr';

function mockSignedIn(userId = testUserId) {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: {
      id: userId, name: 'Me Test', email: `${userId}@test.com`,
      emailVerified: true, image: null,
      createdAt: new Date(), updatedAt: new Date(),
    },
    session: {
      id: 'sess', token: 'tok', userId,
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
    name: 'Me Test User',
    email: `${testUserId}@test.com`,
    emailVerified: true,
    username: testUsername,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

afterAll(async () => {
  await db.delete(user).where(eq(user.id, testUserId)).catch(() => {});
});

// ── GET /api/me ───────────────────────────────────────────────────────────────

describe('GET /api/me', () => {
  it('returns 401 when signed out', async () => {
    mockSignedOut();
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
  });

  it('returns user with name and usernameChangedAt fields', async () => {
    mockSignedIn();
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: testUserId,
      username: testUsername,
    });
    expect('name' in res.body).toBe(true);
    expect('usernameChangedAt' in res.body).toBe(true);
  });
});

// ── PATCH /api/me — 30-day cooldown ──────────────────────────────────────────

describe('PATCH /api/me — 30-day username cooldown', () => {
  afterAll(async () => {
    // Reset to original username with no cooldown
    await db.update(user)
      .set({ username: testUsername, usernameChangedAt: null })
      .where(eq(user.id, testUserId));
  });

  it('allows first username set (no usernameChangedAt)', async () => {
    await db.update(user).set({ usernameChangedAt: null }).where(eq(user.id, testUserId));
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'mefirst1' });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('mefirst1');
    expect(res.body.usernameChangedAt).not.toBeNull();
  });

  it('rejects change within 30 days with 409 and date message', async () => {
    // Set usernameChangedAt to now (within cooldown)
    await db.update(user)
      .set({ usernameChangedAt: new Date(), username: testUsername })
      .where(eq(user.id, testUserId));

    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'blocked_name' });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/change your username again on/);
  });

  it('allows change after 30 days', async () => {
    // Set usernameChangedAt to 31 days ago
    const thirtyOneDaysAgo = new Date();
    thirtyOneDaysAgo.setDate(thirtyOneDaysAgo.getDate() - 31);
    await db.update(user)
      .set({ usernameChangedAt: thirtyOneDaysAgo, username: testUsername })
      .where(eq(user.id, testUserId));

    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'after30days' });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('after30days');
  });
});

// ── DELETE /api/me ────────────────────────────────────────────────────────────

describe('DELETE /api/me', () => {
  const deleteUserId = `me-delete-${randomUUID()}`;
  const deleteUsername = 'deleteuser';

  beforeAll(async () => {
    await db.insert(user).values({
      id: deleteUserId,
      name: 'Delete Test',
      email: `${deleteUserId}@test.com`,
      emailVerified: true,
      username: deleteUsername,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  afterAll(async () => {
    await db.delete(user).where(eq(user.id, deleteUserId)).catch(() => {});
  });

  it('returns 401 when signed out', async () => {
    mockSignedOut();
    const res = await request(app)
      .delete('/api/me')
      .send({ username: deleteUsername });
    expect(res.status).toBe(401);
  });

  it('returns 400 when username is missing from body', async () => {
    mockSignedIn(deleteUserId);
    const res = await request(app).delete('/api/me').send({});
    expect(res.status).toBe(400);
  });

  it('returns 400 when username does not match', async () => {
    mockSignedIn(deleteUserId);
    const res = await request(app)
      .delete('/api/me')
      .send({ username: 'wrongusername' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Username does not match');
  });

  it('deletes user and all predictions on correct username', async () => {
    // Insert a prediction for deleteUser
    const [match] = await db
      .select({ id: matches.id, season: matches.season, round: matches.round })
      .from(matches)
      .limit(1);

    if (match) {
      await db.insert(predictions).values({
        userId: deleteUserId,
        matchId: match.id,
        season: match.season,
        round: match.round,
        homeGoals: 1,
        awayGoals: 0,
      });
    }

    mockSignedIn(deleteUserId);
    const res = await request(app)
      .delete('/api/me')
      .send({ username: deleteUsername });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    // User row should be gone
    const [userRow] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, deleteUserId));
    expect(userRow).toBeUndefined();

    // Predictions should be cascade-deleted
    if (match) {
      const userPreds = await db
        .select({ id: predictions.id })
        .from(predictions)
        .where(and(eq(predictions.userId, deleteUserId), eq(predictions.matchId, match.id)));
      expect(userPreds).toHaveLength(0);
    }
  });
});

// ── PATCH /api/me — kit customisation ────────────────────────────────────────

describe('PATCH /api/me — kit customisation', () => {
  afterAll(async () => {
    await db.update(user)
      .set({ kitPattern: null, kitPrimary: null, kitSecondary: null, kitText: null })
      .where(eq(user.id, testUserId));
  });

  it('saves valid kit fields and returns them in the response', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: 'stripes', kitPrimary: 'blue', kitSecondary: 'white', kitText: 'white' });
    expect(res.status).toBe(200);
    expect(res.body.kitPattern).toBe('stripes');
    expect(res.body.kitPrimary).toBe('blue');
    expect(res.body.kitSecondary).toBe('white');
    expect(res.body.kitText).toBe('white');
  });

  it('returns saved kit fields in GET /api/me after save', async () => {
    mockSignedIn();
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(200);
    expect(res.body.kitPattern).toBe('stripes');
    expect(res.body.kitPrimary).toBe('blue');
  });

  it('returns null kit fields when no kit has been saved', async () => {
    await db.update(user)
      .set({ kitPattern: null, kitPrimary: null, kitSecondary: null, kitText: null })
      .where(eq(user.id, testUserId));
    mockSignedIn();
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(200);
    expect(res.body.kitPattern).toBeNull();
    expect(res.body.kitPrimary).toBeNull();
  });

  it('rejects an invalid pattern with 400', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: 'zigzag', kitPrimary: 'blue', kitSecondary: 'white', kitText: 'auto' });
    expect(res.status).toBe(400);
  });

  it('rejects an invalid primary colour with 400', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: 'plain', kitPrimary: 'magenta', kitSecondary: 'white', kitText: 'auto' });
    expect(res.status).toBe(400);
  });

  it('rejects a letter colour with insufficient contrast (gold on yellow)', async () => {
    // gold (#FACC15) on yellow (#FACC15) → ratio 1:1, well below 3:1
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: 'plain', kitPrimary: 'yellow', kitSecondary: 'white', kitText: 'gold' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/contrast/);
  });

  it('allows "auto" text colour regardless of primary colour', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: 'plain', kitPrimary: 'yellow', kitSecondary: 'white', kitText: 'auto' });
    expect(res.status).toBe(200);
  });

  it('resets to random when all kit fields are null', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ kitPattern: null, kitPrimary: null, kitSecondary: null, kitText: null });
    expect(res.status).toBe(200);
    expect(res.body.kitPattern).toBeNull();
    expect(res.body.kitPrimary).toBeNull();
  });
});
