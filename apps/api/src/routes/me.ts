import { eq } from 'drizzle-orm';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { fromNodeHeaders } from 'better-auth/node';
import type { MeResponse } from '@footyprophet/shared';
import { auth } from '../auth/index';
import { db } from '../db/index';
import { user } from '../db/schema';

const router = Router();

const patchMeSchema = z.object({
  username: z
    .string()
    .min(3, 'At least 3 characters')
    .max(20, 'At most 20 characters')
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9_]*$/,
      'Letters, numbers, underscores only; must start with a letter or number',
    ),
});

router.get('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const [row] = await db
    .select({ id: user.id, email: user.email, username: user.username })
    .from(user)
    .where(eq(user.id, sess.user.id));

  if (!row) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const result: MeResponse = row;
  res.json(result);
});

router.patch('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const parsed = patchMeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten().fieldErrors });
    return;
  }

  // Store usernames lowercase so "Alex" and "alex" can't both exist
  const username = parsed.data.username.toLowerCase();

  const [taken] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, username));

  if (taken && taken.id !== sess.user.id) {
    res.status(409).json({ error: 'Username already taken' });
    return;
  }

  const [updated] = await db
    .update(user)
    .set({ username, updatedAt: new Date() })
    .where(eq(user.id, sess.user.id))
    .returning({ id: user.id, email: user.email, username: user.username });

  const result: MeResponse = updated!;
  res.json(result);
});

export default router;
