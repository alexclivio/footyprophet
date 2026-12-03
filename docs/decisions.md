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
