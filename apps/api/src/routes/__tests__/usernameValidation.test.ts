/**
 * Username validation tests.
 * Covers: format rules, reserved names, profanity (English + leetspeak),
 * an Italian insult, and case-insensitive duplicate detection via the API.
 */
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
import { eq } from 'drizzle-orm';
import { app } from '../../app';
import { db } from '../../db/index';
import { user } from '../../db/schema';
import { auth } from '../../auth/index';
import { RESERVED_USERNAMES, validateUsernameFormat } from '@footyprophet/shared';
import { isUsernameContentAllowed } from '../../lib/usernameFilter';

// ── Test user ─────────────────────────────────────────────────────────────────

const testUserId = `uval-test-${randomUUID()}`;

function mockSignedIn() {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: {
      id: testUserId, name: 'Val Test', email: `${testUserId}@test.com`,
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

beforeAll(async () => {
  await db.insert(user).values({
    id: testUserId,
    name: 'Val Test',
    email: `${testUserId}@test.com`,
    emailVerified: true,
    username: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

afterAll(async () => {
  await db.delete(user).where(eq(user.id, testUserId));
});

// ── validateUsernameFormat (pure function, no DB) ─────────────────────────────

describe('validateUsernameFormat — valid names', () => {
  it('accepts a simple valid name', () => {
    const r = validateUsernameFormat('alex123');
    expect(r).toMatchObject({ ok: true, normalized: 'alex123' });
  });

  it('normalizes to lowercase', () => {
    const r = validateUsernameFormat('AlEx_1');
    expect(r).toMatchObject({ ok: true, normalized: 'alex_1' });
  });

  it('accepts exactly 3 characters', () => {
    expect(validateUsernameFormat('abc')).toMatchObject({ ok: true });
  });

  it('accepts exactly 20 characters', () => {
    expect(validateUsernameFormat('a'.repeat(20))).toMatchObject({ ok: true });
  });

  it('accepts underscore in the middle', () => {
    expect(validateUsernameFormat('king_calcio')).toMatchObject({ ok: true, normalized: 'king_calcio' });
  });
});

describe('validateUsernameFormat — invalid names', () => {
  it('rejects names shorter than 3 characters', () => {
    const r = validateUsernameFormat('ab');
    expect(r).toMatchObject({ ok: false });
    expect((r as { ok: false; error: string }).error).toMatch(/3/);
  });

  it('rejects names longer than 20 characters', () => {
    const r = validateUsernameFormat('a'.repeat(21));
    expect(r).toMatchObject({ ok: false });
    expect((r as { ok: false; error: string }).error).toMatch(/20/);
  });

  it('rejects names starting with a digit', () => {
    const r = validateUsernameFormat('1alex');
    expect(r).toMatchObject({ ok: false });
  });

  it('rejects names starting with an underscore', () => {
    const r = validateUsernameFormat('_alex');
    expect(r).toMatchObject({ ok: false });
  });

  it('rejects names with spaces', () => {
    expect(validateUsernameFormat('alex test')).toMatchObject({ ok: false });
  });

  it('rejects names with hyphens', () => {
    expect(validateUsernameFormat('alex-test')).toMatchObject({ ok: false });
  });

  it('rejects names with uppercase only after normalization (bad chars still caught)', () => {
    expect(validateUsernameFormat('alex!')).toMatchObject({ ok: false });
  });
});

// ── Reserved names ────────────────────────────────────────────────────────────

describe('RESERVED_USERNAMES', () => {
  it('contains the expected entries', () => {
    expect(RESERVED_USERNAMES).toContain('admin');
    expect(RESERVED_USERNAMES).toContain('kingofcalcio');
    expect(RESERVED_USERNAMES).toContain('footyprophet');
    expect(RESERVED_USERNAMES).toContain('null');
    expect(RESERVED_USERNAMES).toContain('undefined');
  });
});

// ── isUsernameContentAllowed (English + Italian filter) ───────────────────────

describe('isUsernameContentAllowed', () => {
  it('allows a clean username', () => {
    expect(isUsernameContentAllowed('alextest')).toBe(true);
  });

  it('blocks an English slur', () => {
    expect(isUsernameContentAllowed('asshole')).toBe(false);
  });

  it('blocks English leetspeak (sh1t)', () => {
    expect(isUsernameContentAllowed('sh1tposting')).toBe(false);
  });

  it('blocks English leetspeak (b1tch)', () => {
    expect(isUsernameContentAllowed('b1tch99')).toBe(false);
  });

  it('blocks an Italian insult (cazzo)', () => {
    expect(isUsernameContentAllowed('cazzo')).toBe(false);
  });

  it('blocks an Italian insult as a substring (xcazzox)', () => {
    expect(isUsernameContentAllowed('xcazzox')).toBe(false);
  });

  it('blocks a second Italian insult (stronzo)', () => {
    expect(isUsernameContentAllowed('stronzo')).toBe(false);
  });

  it('does not block "classico" (false positive check)', () => {
    expect(isUsernameContentAllowed('classico')).toBe(true);
  });

  it('does not block "casino" (false positive check)', () => {
    expect(isUsernameContentAllowed('casino')).toBe(true);
  });
});

// ── API: reserved name enforcement ───────────────────────────────────────────

describe('PATCH /api/me — reserved and profanity rejection via API', () => {
  it('returns 400 with generic message for a reserved name', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'admin' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("That username isn't allowed. Please choose another.");
  });

  it('returns 400 with generic message for profanity', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'asshole' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("That username isn't allowed. Please choose another.");
  });

  it('returns 400 with format message for a too-short name', async () => {
    mockSignedIn();
    const res = await request(app)
      .patch('/api/me')
      .send({ username: 'ab' });
    expect(res.status).toBe(400);
    // Should NOT be the generic blocked message — it's a format error
    expect(res.body.error).not.toBe("That username isn't allowed. Please choose another.");
  });
});

// ── API: case-insensitive duplicate ───────────────────────────────────────────

describe('PATCH /api/me — case-insensitive duplicate detection', () => {
  const ownerUserId = `uval-owner-${randomUUID()}`;
  const takenUsername = `testuser_${randomUUID().slice(0, 6)}`;

  beforeAll(async () => {
    await db.insert(user).values({
      id: ownerUserId,
      name: 'Owner',
      email: `${ownerUserId}@test.com`,
      emailVerified: true,
      username: takenUsername,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  afterAll(async () => {
    await db.delete(user).where(eq(user.id, ownerUserId));
  });

  it('rejects an uppercase variant of a taken username as a duplicate', async () => {
    mockSignedIn(); // testUserId, not ownerUserId
    const res = await request(app)
      .patch('/api/me')
      .send({ username: takenUsername.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/taken/i);
  });
});
