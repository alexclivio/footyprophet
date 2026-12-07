import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from '../db/index';
import { user, session, account, verification } from '../db/schema';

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
  // Allow requests from both dev (Vite) and prod (Vercel) origins
  trustedOrigins: [
    'http://localhost:5173',
    'https://footyprophet.vercel.app',
  ],
});
