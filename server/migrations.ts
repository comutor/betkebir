import { db } from "./db";
import { sql } from "drizzle-orm";

/**
 * Idempotent, additive schema migrations applied at server startup, so a
 * deployed database always has the tables/indexes new features rely on
 * (development uses `npm run db:push`; production does not run it).
 * Only safe CREATE ... IF NOT EXISTS statements belong here.
 */
export async function runStartupMigrations() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS withdrawals (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id),
      method text NOT NULL,
      amount numeric(10,2) NOT NULL,
      currency text NOT NULL DEFAULT 'SSP',
      status text NOT NULL DEFAULT 'pending_code',
      phone_number text NOT NULL,
      network text,
      otp_code_hash text,
      otp_attempts integer NOT NULL DEFAULT 0,
      otp_expires_at timestamp,
      redeemed_by_teller_id integer REFERENCES users(id),
      redeemed_at timestamp,
      provider_ref text,
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS withdrawals_user_status_idx
      ON withdrawals (user_id, status)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS withdrawals_status_expiry_idx
      ON withdrawals (status, otp_expires_at)
  `);
  await db.execute(sql`
    ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS flagged_reason text
  `);
  await db.execute(sql`
    ALTER TABLE mobile_money_deposits ADD COLUMN IF NOT EXISTS provider_ref text
  `);
  await db.execute(sql`
    ALTER TABLE mobile_money_deposits ADD COLUMN IF NOT EXISTS flagged_reason text
  `);
  // Sports data pipeline (SportMonks ingestion)
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS match_stats (
      id serial PRIMARY KEY,
      event_id integer NOT NULL REFERENCES sports_events(id),
      type_id integer NOT NULL,
      stat_name text NOT NULL,
      location text NOT NULL,
      value jsonb NOT NULL,
      updated_at timestamp NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS match_stats_event_type_location_unique
      ON match_stats (event_id, type_id, location)
  `);
  // Remove any pre-existing duplicate market rows (keep the oldest) so the
  // unique index can always be created on databases with legacy data.
  await db.execute(sql`
    DELETE FROM betting_markets a USING betting_markets b
      WHERE a.id > b.id
        AND a.event_id = b.event_id
        AND a.market_type = b.market_type
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS betting_markets_event_market_unique
      ON betting_markets (event_id, market_type)
  `);
  // Generic (data-driven) markets: catalog of provider market types seen in
  // odds responses + per-market outcome payloads on betting_markets.
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS market_types (
      id integer PRIMARY KEY,
      name text NOT NULL,
      display_category text NOT NULL DEFAULT 'Other'
    )
  `);
  await db.execute(sql`
    ALTER TABLE betting_markets
      ADD COLUMN IF NOT EXISTS outcomes jsonb,
      ADD COLUMN IF NOT EXISTS market_type_id integer REFERENCES market_types(id),
      ADD COLUMN IF NOT EXISTS display_category text
  `);
  // Team crest URLs from the provider (nullable; display-only)
  await db.execute(sql`
    ALTER TABLE sports_events
      ADD COLUMN IF NOT EXISTS home_team_logo text,
      ADD COLUMN IF NOT EXISTS away_team_logo text
  `);
  // Partial UNIQUE index: at most one LIVE code per hash — redemption by
  // hash must never be ambiguous between two customers.
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_active_code_unique
      ON withdrawals (otp_code_hash)
      WHERE status = 'pending_code'
  `);
  // Canonical team registry keyed by the provider's stable team id.
  // Crests resolve through this table so a crest change in one row
  // propagates to every screen.
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS teams (
      id integer PRIMARY KEY,
      name text NOT NULL,
      logo text,
      updated_at timestamp DEFAULT now()
    )
  `);
  await db.execute(sql`
    ALTER TABLE sports_events
      ADD COLUMN IF NOT EXISTS home_team_id integer,
      ADD COLUMN IF NOT EXISTS away_team_id integer
  `);
  // Half-time scores for settling half-scoped markets
  await db.execute(sql`
    ALTER TABLE sports_events
      ADD COLUMN IF NOT EXISTS ht_home_score integer,
      ADD COLUMN IF NOT EXISTS ht_away_score integer
  `);

  // Permanent customer-facing bet reference + placement-time description
  // snapshots. Backfill MUST precede the unique constraint so it succeeds
  // on a populated database.
  await db.execute(sql`
    ALTER TABLE user_bets ADD COLUMN IF NOT EXISTS bet_ref text
  `);
  await db.execute(sql`
    ALTER TABLE bet_selections
      ADD COLUMN IF NOT EXISTS display_text text,
      ADD COLUMN IF NOT EXISTS event_name text
  `);
  await db.execute(sql`
    UPDATE user_bets SET bet_ref = 'BK-' || (100000000 + id)::text WHERE bet_ref IS NULL
  `);
  await db.execute(sql`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_bets_bet_ref_unique') THEN
        ALTER TABLE user_bets ADD CONSTRAINT user_bets_bet_ref_unique UNIQUE (bet_ref);
      END IF;
    END $$
  `);
}
