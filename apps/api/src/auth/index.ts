import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '../db/index';
import { user, session, account, verification } from '../db/schema';

// Extra origins can be injected at deploy time via BETTER_AUTH_TRUSTED_ORIGINS
// (comma-separated). The hardcoded list covers all known production origins so
// traffic works during the DNS switch from footyprophet.vercel.app → kingofcalcio.com.
const extraOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
  .split(',').map(s => s.trim()).filter(Boolean);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user, session, account, verification },
  }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      // Never store the Google profile photo — avatars use initials only
      mapProfileToUser: (_profile) => ({ image: undefined }),
    },
  },
  secret: process.env.BETTER_AUTH_SECRET!,
  baseURL: process.env.BETTER_AUTH_URL!,
  trustedOrigins: [
    'http://localhost:5173',
    'https://footyprophet.vercel.app',   // keep during DNS transition
    'https://www.kingofcalcio.com',
    'https://kingofcalcio.com',
    ...extraOrigins,
  ],
});
