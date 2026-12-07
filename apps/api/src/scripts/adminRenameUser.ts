/**
 * Admin script: rename a user, bypassing the 30-day cooldown.
 *
 * Usage:
 *   npm run admin:rename-user -w apps/api -- <old-username> <new-username>
 *
 * The new username must pass all format, reserved-name, and profanity checks.
 * Does NOT require SEED_ALLOWED — it's always usable by an admin with DB access.
 */
import 'dotenv/config';
import { eq, ilike } from 'drizzle-orm';
import { RESERVED_USERNAMES, validateUsernameFormat } from '@footyprophet/shared';
import { isUsernameContentAllowed } from '../lib/usernameFilter';
import { db } from '../db/index';
import { user } from '../db/schema';

const [, , oldArg, newArg] = process.argv;

if (!oldArg || !newArg) {
  console.error('Usage: npm run admin:rename-user -w apps/api -- <old-username> <new-username>');
  process.exit(1);
}

const oldUsername = oldArg.toLowerCase();
const formatResult = validateUsernameFormat(newArg);
if (!formatResult.ok) {
  console.error(`Invalid new username: ${formatResult.error}`);
  process.exit(1);
}
const newUsername = formatResult.normalized;

if ((RESERVED_USERNAMES as readonly string[]).includes(newUsername)) {
  console.error(`New username "${newUsername}" is reserved.`);
  process.exit(1);
}
if (!isUsernameContentAllowed(newUsername)) {
  console.error(`New username "${newUsername}" is blocked by the content filter.`);
  process.exit(1);
}

(async () => {
  const [target] = await db
    .select({ id: user.id, username: user.username })
    .from(user)
    .where(ilike(user.username, oldUsername));

  if (!target) {
    console.error(`No user found with username "${oldUsername}".`);
    process.exit(1);
  }

  const [conflict] = await db
    .select({ id: user.id })
    .from(user)
    .where(ilike(user.username, newUsername));

  if (conflict && conflict.id !== target.id) {
    console.error(`Username "${newUsername}" is already taken.`);
    process.exit(1);
  }

  await db
    .update(user)
    .set({ username: newUsername, usernameChangedAt: null, updatedAt: new Date() })
    .where(eq(user.id, target.id));

  console.log(`Renamed @${target.username} → @${newUsername} (cooldown cleared; user can rename immediately).`);
  process.exit(0);
})();
