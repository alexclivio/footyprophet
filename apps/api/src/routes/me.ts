import { eq, ilike } from 'drizzle-orm';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { fromNodeHeaders } from 'better-auth/node';
import type { MeResponse } from '@footyprophet/shared';
import {
  KIT_PALETTE, KIT_PATTERNS, KIT_TEXT_OPTIONS, RESERVED_USERNAMES,
  validateUsernameFormat, wcagContrast,
} from '@footyprophet/shared';
import { isUsernameContentAllowed } from '../lib/usernameFilter';
import { auth } from '../auth/index';
import { db } from '../db/index';
import { user } from '../db/schema';

const router = Router();

// ── Validation schemas ────────────────────────────────────────────────────────

const patchUsernameSchema = z.object({
  username: z.string(),
});

const allowedPatterns = KIT_PATTERNS as readonly string[];
const allowedColors   = Object.keys(KIT_PALETTE);
const allowedText     = Object.keys(KIT_TEXT_OPTIONS);

const patchKitSchema = z.object({
  kitPattern:   z.enum(KIT_PATTERNS).nullable(),
  kitPrimary:   z.string().refine(v => allowedColors.includes(v), 'Invalid colour').nullable(),
  kitSecondary: z.string().refine(v => allowedColors.includes(v), 'Invalid colour').nullable(),
  kitText:      z.string().refine(v => allowedText.includes(v), 'Invalid text colour').nullable(),
});

const deleteMeSchema = z.object({ username: z.string().min(1) });

// ── Helpers ───────────────────────────────────────────────────────────────────

type UserRow = {
  id: string; email: string; name: string;
  username: string | null; usernameChangedAt: Date | null;
  kitPattern: string | null; kitPrimary: string | null;
  kitSecondary: string | null; kitText: string | null;
};

function toMeResponse(row: UserRow): MeResponse {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: row.username,
    usernameChangedAt: row.usernameChangedAt?.toISOString() ?? null,
    kitPattern: row.kitPattern,
    kitPrimary: row.kitPrimary,
    kitSecondary: row.kitSecondary,
    kitText: row.kitText,
  };
}

const ME_COLS = {
  id: user.id, email: user.email, name: user.name,
  username: user.username, usernameChangedAt: user.usernameChangedAt,
  kitPattern: user.kitPattern, kitPrimary: user.kitPrimary,
  kitSecondary: user.kitSecondary, kitText: user.kitText,
} as const;

// ── Routes ────────────────────────────────────────────────────────────────────

router.get('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const [row] = await db.select(ME_COLS).from(user).where(eq(user.id, sess.user.id));
  if (!row) { res.status(404).json({ error: 'User not found' }); return; }

  res.json(toMeResponse(row));
});

router.patch('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const userId = sess.user.id;
  const body = req.body as Record<string, unknown>;

  // ── Kit update ────────────────────────────────────────────────────────────
  if ('kitPattern' in body || 'kitPrimary' in body || 'kitSecondary' in body || 'kitText' in body) {
    const parsed = patchKitSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }

    const { kitPattern, kitPrimary, kitSecondary, kitText } = parsed.data;

    // Contrast check: when both primary and explicit text colour are set, enforce ≥ 3:1
    if (kitPrimary !== null && kitText !== null && kitText !== 'auto') {
      const primaryHex = KIT_PALETTE[kitPrimary];
      const textHex    = KIT_TEXT_OPTIONS[kitText];
      if (typeof primaryHex === 'string' && typeof textHex === 'string') {
        const ratio = wcagContrast(primaryHex, textHex);
        if (ratio < 3) {
          res.status(400).json({
            error: `The letter colour "${kitText}" doesn't have enough contrast against the primary colour (${ratio.toFixed(1)}:1; minimum 3:1).`,
          });
          return;
        }
      }
    }

    const [updated] = await db
      .update(user)
      .set({ kitPattern, kitPrimary, kitSecondary, kitText, updatedAt: new Date() })
      .where(eq(user.id, userId))
      .returning(ME_COLS);

    res.json(toMeResponse(updated!));
    return;
  }

  // ── Username update ───────────────────────────────────────────────────────
  const parsed = patchUsernameSchema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }

  // Format validation (length, charset, start-with-letter, normalize to lowercase)
  const formatResult = validateUsernameFormat(parsed.data.username);
  if (!formatResult.ok) {
    res.status(400).json({ error: formatResult.error });
    return;
  }
  const username = formatResult.normalized;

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

  // Reserved names and profanity — use a single generic message so we never
  // reveal which word matched.
  const BLOCKED_MSG = "That username isn't allowed. Please choose another.";
  if ((RESERVED_USERNAMES as readonly string[]).includes(username)) {
    res.status(400).json({ error: BLOCKED_MSG });
    return;
  }
  if (!isUsernameContentAllowed(username)) {
    res.status(400).json({ error: BLOCKED_MSG });
    return;
  }

  // Case-insensitive uniqueness (all stored usernames are already lowercase,
  // but ilike guards against any legacy mixed-case rows).
  const [taken] = await db.select({ id: user.id }).from(user).where(ilike(user.username, username));
  if (taken && taken.id !== userId) {
    res.status(409).json({ error: 'Username already taken' });
    return;
  }

  const [updated] = await db
    .update(user)
    .set({ username, usernameChangedAt: new Date(), updatedAt: new Date() })
    .where(eq(user.id, userId))
    .returning(ME_COLS);

  res.json(toMeResponse(updated!));
});

router.delete('/me', async (req: Request, res: Response) => {
  const sess = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!sess) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const parsed = deleteMeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'username is required' });
    return;
  }

  const userId = sess.user.id;
  const [currentRow] = await db.select({ username: user.username }).from(user).where(eq(user.id, userId));

  if (!currentRow) { res.status(404).json({ error: 'User not found' }); return; }
  if (parsed.data.username !== currentRow.username) {
    res.status(400).json({ error: 'Username does not match' });
    return;
  }

  await db.delete(user).where(eq(user.id, userId));
  res.json({ ok: true });
});

export default router;
