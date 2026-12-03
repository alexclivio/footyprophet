import { index, integer, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const matchStatus = pgEnum('match_status', [
  'scheduled',
  'postponed',
  'finished',
  'cancelled',
]);

export const teams = pgTable('teams', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  externalId: integer('external_id').notNull().unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  crestUrl: text('crest_url'),
});

export const matches = pgTable('matches', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  externalId: integer('external_id').notNull().unique(),
  season: integer('season').notNull(),
  round: integer('round').notNull(),
  homeTeamId: integer('home_team_id').notNull().references(() => teams.id),
  awayTeamId: integer('away_team_id').notNull().references(() => teams.id),
  kickoffAt: timestamp('kickoff_at', { withTimezone: true }).notNull(),
  status: matchStatus('status').notNull().default('scheduled'),
  homeScore: integer('home_score'),
  awayScore: integer('away_score'),
  scoredAt: timestamp('scored_at', { withTimezone: true }),
}, (table) => [
  index('matches_season_round_idx').on(table.season, table.round),
]);
