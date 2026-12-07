/**
 * Admin script: check all existing usernames against the current rules.
 * Prints a table of usernames that fail any check. Does NOT change anything.
 *
 * Usage:
 *   npm run admin:check-usernames -w apps/api
 */
import 'dotenv/config';
import { isNotNull } from 'drizzle-orm';
import { RESERVED_USERNAMES, validateUsernameFormat } from '@footyprophet/shared';
import { isUsernameContentAllowed } from '../lib/usernameFilter';
import { db } from '../db/index';
import { user } from '../db/schema';

(async () => {
  const rows = await db
    .select({ id: user.id, username: user.username })
    .from(user)
    .where(isNotNull(user.username));

  const failing: { username: string; reason: string }[] = [];

  for (const row of rows) {
    const u = row.username!;
    const reasons: string[] = [];

    const fmt = validateUsernameFormat(u);
    if (!fmt.ok) {
      reasons.push(`format: ${fmt.error}`);
    } else {
      if ((RESERVED_USERNAMES as readonly string[]).includes(fmt.normalized)) {
        reasons.push('reserved name');
      }
      if (!isUsernameContentAllowed(fmt.normalized)) {
        reasons.push('content filter');
      }
    }

    if (reasons.length) {
      failing.push({ username: u, reason: reasons.join('; ') });
    }
  }

  console.log(`Checked ${rows.length} username(s).`);

  if (failing.length === 0) {
    console.log('All usernames pass the current rules.');
  } else {
    console.log(`\n${failing.length} failing username(s):\n`);
    for (const f of failing) {
      console.log(`  @${f.username}  —  ${f.reason}`);
    }
  }

  process.exit(0);
})();
