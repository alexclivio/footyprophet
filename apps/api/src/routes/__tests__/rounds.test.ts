import 'dotenv/config';
import { describe, it, expect, vi } from 'vitest';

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
import { app } from '../../app';

describe('GET /api/rounds/open', () => {
  it('returns a valid { season, round } where round is 1–38', async () => {
    const res = await request(app).get('/api/rounds/open');
    expect(res.status).toBe(200);
    expect(typeof res.body.season).toBe('number');
    expect(typeof res.body.round).toBe('number');
    expect(res.body.round).toBeGreaterThanOrEqual(1);
    expect(res.body.round).toBeLessThanOrEqual(38);
  });
});
