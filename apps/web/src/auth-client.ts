import { createAuthClient } from 'better-auth/react';

// No baseURL needed: the client uses window.location.origin, which is the same
// origin the browser is on (localhost:5173 in dev, footyprophet.vercel.app in prod).
// All /api/auth/* requests go through the Vite proxy (dev) or Vercel rewrite (prod).
export const authClient = createAuthClient();
