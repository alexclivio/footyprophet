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

const deleteMeSchema = z.object({
  username: z.string().min(1),
});

function toMeResponse(row: {
  id: string;
  email: string;
  username: string | null;
  image: string | null;
  usernameChangedAt: Date | null;
}): MeResponse {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    image: row.image,
    usernameChangedAt: row.usernameChangedAt?.toISOString() ?? null,
  };
}

router.get('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const [row] = await db
    .select({
      id: user.id,
      email: user.email,
      username: user.username,
      image: user.image,
      usernameChangedAt: user.usernameChangedAt,
    })
    .from(user)
    .where(eq(user.id, sess.user.id));

  if (!row) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(toMeResponse(row));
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
  const userId = sess.user.id;

  // Check 30-day cooldown
  const [currentRow] = await db
    .select({ usernameChangedAt: user.usernameChangedAt })
    .from(user)
    .where(eq(user.id, userId));

  if (currentRow?.usernameChangedAt) {
    const nextAllowed = new Date(currentRow.usernameChangedAt);
    nextAllowed.setDate(nextAllowed.getDate() + 30);
    if (new Date() < nextAllowed) {
      const dateStr = nextAllowed.toLocaleDateString('en-US', {
        year: 'numeric', month: 'long', day: 'numeric',
      });
      res.status(409).json({ error: `You can change your username again on ${dateStr}.` });
      return;
    }
  }

  const [taken] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, username));

  if (taken && taken.id !== userId) {
    res.status(409).json({ error: 'Username already taken' });
    return;
  }

  const [updated] = await db
    .update(user)
    .set({ username, usernameChangedAt: new Date(), updatedAt: new Date() })
    .where(eq(user.id, userId))
    .returning({
      id: user.id,
      email: user.email,
      username: user.username,
      image: user.image,
      usernameChangedAt: user.usernameChangedAt,
    });

  res.json(toMeResponse(updated!));
});

router.delete('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const parsed = deleteMeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'username is required' });
    return;
  }

  const userId = sess.user.id;

  const [currentRow] = await db
    .select({ username: user.username })
    .from(user)
    .where(eq(user.id, userId));

  if (!currentRow) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (parsed.data.username !== currentRow.username) {
    res.status(400).json({ error: 'Username does not match' });
    return;
  }

  // Cascade-deletes sessions, accounts, and predictions
  await db.delete(user).where(eq(user.id, userId));

  res.json({ ok: true });
});

export default router;
