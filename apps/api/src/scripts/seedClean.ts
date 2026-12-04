/**
 * Removes only seed users (and their predictions via cascade).
 * Usage: npm run seed:clean -w apps/api
 */
import 'dotenv/config';
import { inArray } from 'drizzle-orm';
import { db } from '../db/index';
import { user } from '../db/schema';

if (process.env.SEED_ALLOWED !== 'true') {
  console.error('ERROR: SEED_ALLOWED is not set to "true". Set it in apps/api/.env.');
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL ?? '';
const hostMatch = dbUrl.match(/@([^/:]+)/);
console.log(`Connecting to: ${hostMatch ? hostMatch[1] : '(unknown)'}`);

const SEED_DOMAIN = '@seed.footyprophet.test';
const SEED_USERNAMES = [
  'alice_seed', 'bob_seed', 'carol_seed', 'dave_seed',
  'eve_seed', 'frank_seed', 'grace_seed', 'henry_seed',
];
const emails = SEED_USERNAMES.map(u => `${u}${SEED_DOMAIN}`);

const deleted = await db.delete(user).where(inArray(user.email, emails)).returning({ id: user.id });
console.log(`Removed ${deleted.length} seed user(s) and their predictions.`);
process.exit(0);
