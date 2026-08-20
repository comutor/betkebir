/**
 * Shared TypeScript interfaces for the sports data pipeline.
 *
 * Three layers:
 *  1. Raw external API shapes — SportMonks fixtures as they arrive over the wire.
 *  2. Internal store shapes — what sportmonkIngestionService writes and reads back.
 *  3. Normalized API response shapes — what route handlers send to the client.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. Raw SportMonks API payload types
// ─────────────────────────────────────────────────────────────────────────────

export interface SportMonksParticipant {
  id: number;
  name: string;
  image_path?: string;
  meta: {
    location: string; // "home" | "away"
    position?: string; // legacy field (some endpoints use "home"/"away" here too)
  };
}

export interface SportMonksScore {
  description: string; // "CURRENT", "1ST_HALF", etc.
  score: {
    participant: string; // "home" | "away"
    goals: number;
  };
}

export interface SportMonksState {
  id?: number;
  state?: string;
  name?: string;
  short_name?: string;
  developer_name?: string;
  finished?: boolean;
}

/** One odds row returned by the SportMonks fixture endpoint. */
export interface SportMonksOddsRow {
  id?: number;
  fixture_id?: number;
  bookmaker_id: number;
  market_id: number;
  market_description?: string;
  market?: { name: string };
  label: string;
  value: string;
  total?: string | number | null;
  handicap?: string | number | null;
}

/** One statistics row returned by the SportMonks inplay endpoint. */
export interface SportMonksStatRow {
  type_id?: number;
  location?: string; // "home" | "away"
  value: unknown;
  /** Nested type object (stat category info) returned by the "type" include. */
  type?: { name?: string; [key: string]: unknown };
  /** Raw data payload returned by the "data" include. */
  data?: unknown;
}

/** One period row returned by the SportMonks fixture endpoint (used for live clock). */
export interface SportMonksPeriod {
  description?: string;
  ticking?: boolean;
  minutes?: number;
  started?: number; // Unix timestamp of when the period started
}

/** Raw fixture as returned by the SportMonks /football/fixtures or /livescores endpoints. */
export interface SportMonksRawFixture {
  id: number;
  name?: string;
  starting_at?: string;
  state?: SportMonksState;
  league?: {
    id?: number;
    name?: string;
    country?: {
      name?: string;
      code?: string;
    };
  };
  participants?: SportMonksParticipant[];
  scores?: SportMonksScore[];
  odds?: SportMonksOddsRow[];
  statistics?: SportMonksStatRow[];
  periods?: SportMonksPeriod[];
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Internal store shapes — output of sportmonkIngestionService
// ─────────────────────────────────────────────────────────────────────────────

export interface StoredOutcome {
  name: string;
  price: number;
}

export interface StoredMarket {
  key: string;
  outcomes: StoredOutcome[];
}

export interface StoredBookmaker {
  key: string;
  title: string;
  markets: StoredMarket[];
}

/**
 * One game as returned by sportmonkIngestionService.getUpcomingEventsByCountry().
 * Fields are snake_case to match the OddsAPI shape the frontend already consumes.
 */
export interface StoredGame {
  id: string;              // SportMonks externalId (used as odds_snapshots key)
  sport_key: string;
  sport_title: string;
  league_name: string;
  commence_time: string;   // ISO string
  home_team: string;
  away_team: string;
  home_team_id?: number;   // stable provider team id (teams registry key)
  away_team_id?: number;
  home_team_logo?: string; // crest resolved from the teams registry
  away_team_logo?: string;
  /** Canonical DB status ("not_started" | "in_play" | ...) — normalize on the client via matchStatus.ts */
  status?: string;
  isLive: boolean;
  liveScore?: string;      // only present when isLive
  liveMinute?: string;     // only present when isLive
  bookmakers: StoredBookmaker[];
}

/** Country bucket returned by sportmonkIngestionService.getUpcomingEventsByCountry(). */
export interface StoredCountry {
  country: string;
  flag: string;
  games: StoredGame[];
}

/** One event returned by sportmonkIngestionService.getLiveEvents(). */
export interface LiveEvent {
  id: string;              // "live-<externalId>"
  sport: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  homeTeamId?: number;     // stable provider team id (teams registry key)
  awayTeamId?: number;
  homeTeamLogo?: string;   // crest resolved from the teams registry
  awayTeamLogo?: string;
  league: string;
  currentTime: string;
  odds: {
    home: number | null;
    draw: number | null;
    away: number | null;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Normalized API response shapes — built by route handlers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Normalized match object sent to the client from /api/events/by-date,
 * /api/top-leagues/:sport, /api/competitions/:sport, etc.
 */
export interface NormalizedMatch {
  id: number | string;
  externalEventId: string;
  sport: string;
  status: string;           // "upcoming" | "live" | "finished"
  homeTeam: string;
  awayTeam: string;
  homeScore: number | null;
  awayScore: number | null;
  homeTeamId?: number;      // stable provider team id (teams registry key)
  awayTeamId?: number;
  homeTeamLogo?: string;    // crest resolved from the teams registry
  awayTeamLogo?: string;
  league: string | undefined;
  leagueId?: string;
  leagueName?: string;
  country: string;
  startTime: Date;
  commenceTime?: string;    // ISO string duplicate for client convenience
  currentTime: string | null;
  source?: string;
  odds: { home: number; draw: number; away: number };
  markets?: { fullTime: { home: number; draw: number; away: number } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. SportMonk service output shapes (sportMonk.ts getCompetitionsByCountry)
// ─────────────────────────────────────────────────────────────────────────────

export interface SportMonkLeagueMatch {
  id: number;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
  odds: { home: number; draw: number; away: number };
}

export interface SportMonkCountryLeague {
  id: number;
  name: string;
  short_code?: string;
  type?: string;
  sub_type?: string;
  logo?: string;
  current_season?: {
    id: number;
    name: string;
    year: number;
    is_current: boolean;
  };
  matches: SportMonkLeagueMatch[];
}

export interface SportMonkCountryGroup {
  country: string;
  flag: string;
  leagues: SportMonkCountryLeague[];
}
