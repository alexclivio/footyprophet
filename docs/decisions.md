# Architecture decisions

## Use `pg` (node-postgres) driver instead of `@neondatabase/serverless`

The banker swap requires reading the current banker and writing the new one atomically — an interactive transaction (BEGIN / do work / COMMIT). The Neon serverless driver doesn't support interactive transactions over HTTP; it only supports single-query execution. `pg` uses a persistent TCP connection and supports full transaction control.

Alternatives considered: `@neondatabase/serverless` (rejected — no interactive transactions), Prisma (rejected — heavier ORM, more magic).

---

## Single `/v4/competitions/SA/matches` request to sync both teams and matches

Each match in the response embeds the full home and away team objects (id, name, shortName, crest). This means one API call gives us everything needed to upsert both tables. With a 10 req/min free-tier limit, minimising requests matters.

Alternatives considered: separate `/teams` and `/matches` calls (two requests instead of one, same data).

---

## Season stored as the start year (integer)

The 2024/25 Serie A season is stored as `2024`. This matches how football-data.org identifies seasons (`startDate: "2024-08-01"`) and how fans refer to them. It's a simple integer, easy to filter on, and unambiguous for single-calendar-year competitions if we ever add one.

Alternatives considered: storing the full `startDate` string (more bytes, awkward to filter), a separate `seasons` table (unnecessary indirection for now).

---

## Upsert with `ON CONFLICT DO UPDATE` (the `excluded` pattern)

Both `sync-fixtures` and future jobs run on a schedule and must be idempotent — running twice should produce the same result as running once. `INSERT ... ON CONFLICT (external_id) DO UPDATE SET col = excluded.col` handles this in a single query: insert if new, update if already exists. `excluded` is a Postgres pseudo-table that holds the row that *would have been inserted* but conflicted.

Alternatives considered: SELECT then INSERT/UPDATE ("upsert by hand") — two round-trips, race-prone under concurrent writes.

---

## `drizzle-kit migrate` over `drizzle-kit push`

`push` applies schema changes directly to the database without generating a migration file — convenient locally but leaves no audit trail and can't be run in CI or against production safely. `generate` + `migrate` creates a versioned SQL file in `apps/api/drizzle/` that is committed to git, reviewed before deployment, and applied exactly once.

---

## Vercel + Render hosting: same-origin via rewrite

The web app is on Vercel and the API is on Render. Without a rewrite, every `fetch('/api/...')` call would be cross-origin, requiring CORS headers and preventing `httpOnly` cookies from being sent (browsers block cross-origin cookies by default). Instead, `vercel.json` rewrites `/api/*` to the Render URL server-side, so the browser only ever talks to the Vercel domain — same-origin, cookies included automatically.

Important details: Vercel builds from the **repo root** (Root Directory left blank in the dashboard). `vercel.json` must be at the repo root; a `vercel.json` inside `apps/web` is ignored. `BETTER_AUTH_URL` must be the public Vercel URL, not the Render URL — Better Auth uses it to construct OAuth callback URLs.

Alternatives considered: a single host for both (simpler but costs money), CORS + credentials on cross-origin fetches (messy cookie handling, doesn't work for `sameSite: lax` by default).

---

## Better Auth for authentication

Better Auth is a self-hosted TypeScript auth library that runs inside the Express app. It handles the OAuth dance with Google, session management (httpOnly cookies, `session` table), and user creation. It was chosen over Auth.js (NextAuth) because Auth.js is tightly coupled to Next.js / Edge Functions and doesn't integrate cleanly with a plain Express API.

The `toNodeHandler` adapter converts Better Auth's Fetch-based handler to a Node.js `(req, res)` handler. It must be mounted **before** `express.json()` because it handles its own body parsing. In Express 5 (which changed wildcard path syntax), it is mounted via regex: `app.all(/^\/api\/auth/, toNodeHandler(auth))`.

Alternatives considered: Auth.js (rejected — Next.js-centric), Firebase Auth (rejected — vendor lock-in, adds a Google dependency we don't control), hand-rolling JWT auth (rejected — too much to get right securely).

---

## Usernames stored and compared lowercase

Usernames are lowercased before being written to the database (`PATCH /api/me` calls `.toLowerCase()`). This prevents "Alex" and "alex" from being two different accounts and avoids the need for a case-insensitive unique index. Users type whatever case they like; it's silently normalised.

Alternatives considered: case-sensitive uniqueness (confusing UX — "Alex" and "ALEX" would appear different), `UNIQUE (lower(username))` functional index (correct but adds schema complexity; unnecessary since we normalise on write).

---

## Single Neon database for dev and production (temporary)

There is currently one Neon database shared by local development and production. This is acceptable while there are no real users, but it means local dev writes (fixture syncs, test predictions) pollute the live data. Before real users join, the plan is to create a Neon branch (`dev`) from the Neon console and point the local `DATABASE_URL` at it. Neon branches are copy-on-write forks — they start with the current schema and data but diverge independently.

Alternatives considered: a local Postgres container (requires Docker, more setup), a separate Neon project (fine but requires running migrations twice).
