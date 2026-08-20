import { pgTable, text, varchar, jsonb, serial, integer, boolean, decimal, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  username: text("username").notNull().unique(), // auto-generated from firstName_lastName
  password: text("password").notNull(),
  country: text("country").notNull(),
  phoneNumber: text("phone_number"),
  promoCode: text("promo_code"),
  balance: decimal("balance", { precision: 10, scale: 2 }).default("0.00"),
  role: text("role").notNull().default("user"), // 'user' | 'teller' | 'admin'
});

// One-time deposit voucher codes issued by counter tellers. The customer
// gives the teller their account ID + cash; the teller issues a code tied to
// that account; the customer redeems it in the app. Single-use, audited.
export const depositVouchers = pgTable("deposit_vouchers", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  userId: integer("user_id").references(() => users.id).notNull(), // account it was issued FOR
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("SSP"),
  status: text("status").notNull().default("active"), // 'active' | 'redeemed' | 'cancelled'
  issuedByUserId: integer("issued_by_user_id").references(() => users.id).notNull(),
  issuedAt: timestamp("issued_at").defaultNow().notNull(),
  redeemedAt: timestamp("redeemed_at"),
}, (t) => ({
  userStatusIdx: index("deposit_vouchers_user_status_idx").on(t.userId, t.status),
}));

// Mobile money deposit requests: request -> (simulated) telco confirmation ->
// credit. Money only moves at confirmation, never at request time.
export const mobileMoneyDeposits = pgTable("mobile_money_deposits", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  phoneNumber: text("phone_number").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("SSP"),
  status: text("status").notNull().default("pending"), // 'pending' | 'confirmed' | 'failed' | 'expired' | 'needs_review'
  // MTN Collections request-to-pay reference (UUID). When set, this row is
  // provider-owned: only the polling job may settle it.
  providerRef: text("provider_ref"),
  // Set with needs_review: customer may have paid but we never got a
  // definitive answer — admin must verify with MTN before resolving.
  flaggedReason: text("flagged_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  confirmedAt: timestamp("confirmed_at"),
}, (t) => ({
  userStatusIdx: index("mobile_money_deposits_user_status_idx").on(t.userId, t.status),
}));

// Withdrawal requests (shop code-based and direct mobile money). The amount
// is HELD (deducted from balance) at request time; it comes back only via
// expiry/failure/cancellation. Codes are stored hashed, never plaintext.
export const withdrawals = pgTable("withdrawals", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  method: text("method").notNull(), // 'shop' | 'mobile_money'
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("SSP"),
  status: text("status").notNull().default("pending_code"), // 'pending_code' | 'pending_disbursement' | 'completed' | 'expired' | 'cancelled' | 'failed' | 'needs_review'
  phoneNumber: text("phone_number").notNull(),
  network: text("network"), // 'MTN' | 'Digitel' | 'Zain'
  otpCodeHash: text("otp_code_hash"), // sha256 hex of the 6-digit shop code
  otpAttempts: integer("otp_attempts").notNull().default(0),
  otpExpiresAt: timestamp("otp_expires_at"),
  redeemedByTellerId: integer("redeemed_by_teller_id").references(() => users.id),
  redeemedAt: timestamp("redeemed_at"),
  providerRef: text("provider_ref"),
  // Why a needs_review case is sitting in review (e.g. provider timeout) —
  // a timeout is NOT a definitive failure, so admins must verify with the
  // provider before trusting the automatic refund.
  flaggedReason: text("flagged_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  userStatusIdx: index("withdrawals_user_status_idx").on(t.userId, t.status),
  statusExpiryIdx: index("withdrawals_status_expiry_idx").on(t.status, t.otpExpiresAt),
  // DB-enforced: at most ONE live (pending_code) withdrawal per code hash, so
  // teller redemption by hash can never be ambiguous between two customers.
  activeCodeUnique: uniqueIndex("withdrawals_active_code_unique")
    .on(t.otpCodeHash)
    .where(sql`status = 'pending_code'`),
}));

// Canonical team registry — single source of truth for team identity and
// crest. `id` is the provider's (SportMonks) stable team id, preserved
// verbatim; never derived from the team name. Crest changes here propagate
// to every screen because all read paths resolve the crest through this
// table by team id.
export const teams = pgTable("teams", {
  id: integer("id").primaryKey(), // SportMonks participant/team id (stable)
  name: text("name").notNull(),
  logo: text("logo"), // provider crest URL, when available
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const sportsEvents = pgTable("sports_events", {
  id: serial("id").primaryKey(),
  externalId: text("external_id").unique(), // ID from odds API
  homeTeam: text("home_team").notNull(),
  awayTeam: text("away_team").notNull(),
  homeTeamId: integer("home_team_id"), // references teams.id (provider team id)
  awayTeamId: integer("away_team_id"),
  homeTeamLogo: text("home_team_logo"), // legacy per-event crest cache (fallback only)
  awayTeamLogo: text("away_team_logo"),
  homeScore: integer("home_score").default(0),
  awayScore: integer("away_score").default(0),
  // Half-time scores (nullable — provider may not supply them). Required
  // to settle half-scoped markets; settlement leaves those unsettled when
  // these are unknown rather than guessing.
  htHomeScore: integer("ht_home_score"),
  htAwayScore: integer("ht_away_score"),
  sport: text("sport").notNull(),
  league: text("league").notNull(),
  status: text("status").notNull(), // not_started, in_play, finished, postponed, cancelled
  startTime: timestamp("start_time").notNull(),
  currentTime: text("current_time"), // for live matches
  finishedAt: timestamp("finished_at"),
  matchResults: jsonb("match_results"), // Store final results and stats
});

// Catalog of provider market types actually seen in odds responses.
// Populated lazily by ingestion (never pre-seeded); display_category is
// derived from the market name for grouping on the match page.
export const marketTypes = pgTable("market_types", {
  id: integer("id").primaryKey(), // SportMonks market id
  name: text("name").notNull(),
  displayCategory: text("display_category").notNull().default("Other"),
});

export const bettingMarkets = pgTable("betting_markets", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").references(() => sportsEvents.id),
  marketType: text("market_type").notNull(), // '1x2' or 'sm-<marketId>[-<line>]'
  marketName: text("market_name").notNull(),
  homeOdds: decimal("home_odds", { precision: 4, scale: 2 }),
  drawOdds: decimal("draw_odds", { precision: 4, scale: 2 }),
  awayOdds: decimal("away_odds", { precision: 4, scale: 2 }),
  // Generic markets: full outcome list [{ name, price }] straight from the
  // provider odds response; null for the legacy 1x2 column layout.
  outcomes: jsonb("outcomes"),
  marketTypeId: integer("market_type_id").references(() => marketTypes.id),
  displayCategory: text("display_category"),
}, (t) => ({
  // One market row per event+type so ingestion can upsert in place.
  eventMarketUnique: uniqueIndex("betting_markets_event_market_unique")
    .on(t.eventId, t.marketType),
}));

// Per-match statistics (corners, shots, possession, ...) from SportMonks,
// upserted during the in-play poll. One row per event+stat type+side.
export const matchStats = pgTable("match_stats", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => sportsEvents.id),
  typeId: integer("type_id").notNull(), // SportMonks statistic type id
  statName: text("stat_name").notNull(), // e.g. 'Corners'
  location: text("location").notNull(), // 'home' | 'away'
  value: jsonb("value").notNull(), // raw SportMonks data payload, e.g. { value: 7 }
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  eventTypeLocationUnique: uniqueIndex("match_stats_event_type_location_unique")
    .on(t.eventId, t.typeId, t.location),
}));

export const betslipItems = pgTable("betslip_items", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  eventId: integer("event_id").references(() => sportsEvents.id),
  marketId: integer("market_id").references(() => bettingMarkets.id),
  selection: text("selection").notNull(),
  odds: decimal("odds", { precision: 4, scale: 2 }).notNull(),
  stake: decimal("stake", { precision: 10, scale: 2 }).notNull(),
  potentialReturn: decimal("potential_return", { precision: 10, scale: 2 }).notNull(),
});

export const casinoGames = pgTable("casino_games", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(), // slots, table_games, live_dealer, jackpots
  jackpotAmount: decimal("jackpot_amount", { precision: 12, scale: 2 }),
  rtp: decimal("rtp", { precision: 5, scale: 2 }),
  isLive: boolean("is_live").default(false),
});

export const userBets = pgTable("user_bets", {
  id: serial("id").primaryKey(),
  // Permanent customer-facing bet reference (e.g. "BK-12461938242") —
  // shown in My Bets, used for support/audit. Never reused, never changes.
  betRef: text("bet_ref").unique(),
  userId: integer("user_id").references(() => users.id).notNull(),
  betType: text("bet_type").notNull(), // 'single' | 'accumulator'
  selections: text("selections").notNull(), // JSON string of bet selections
  totalStake: decimal("total_stake", { precision: 10, scale: 2 }).notNull(),
  potentialReturn: decimal("potential_return", { precision: 10, scale: 2 }).notNull(),
  actualReturn: decimal("actual_return", { precision: 10, scale: 2 }).default("0.00"),
  status: text("status").notNull().default("pending"), // 'pending' | 'accepted' | 'rejected' | 'in-play' | 'won' | 'lost' | 'void' | 'refund'
  placedAt: timestamp("placed_at").defaultNow(),
  settledAt: timestamp("settled_at"),
  currency: text("currency").notNull().default("SSP"),
  // ACCA win bonus, computed server-side at placement, recomputed at settlement
  bonusPercent: decimal("bonus_percent", { precision: 6, scale: 2 }).default("0.00"),
  bonusAmount: decimal("bonus_amount", { precision: 10, scale: 2 }).default("0.00")
}, (t) => ({
  // Open bets by user (e.g. "my bets" screens, exposure checks)
  userStatusIdx: index("user_bets_user_status_idx").on(t.userId, t.status),
}));

// Individual bet selections for tracking each leg of a bet
export const betSelections = pgTable("bet_selections", {
  id: serial("id").primaryKey(),
  betId: integer("bet_id").references(() => userBets.id).notNull(),
  eventId: integer("event_id").references(() => sportsEvents.id),
  externalEventId: text("external_event_id"), // ID from odds API
  marketType: text("market_type").notNull(), // 1x2, over_under, both_teams_score, etc
  marketName: text("market_name").notNull(),
  selection: text("selection").notNull(), // home, away, draw, over, under, yes, no, etc
  // Snapshot of the human-readable description at placement time (e.g.
  // "Match Result — AGF to Win • Full Time") — historical bets must keep
  // saying what the customer selected even if provider naming changes.
  displayText: text("display_text"),
  eventName: text("event_name"), // "Home vs Away" snapshot for support/audit
  odds: decimal("odds", { precision: 4, scale: 2 }).notNull(),
  status: text("status").notNull().default("pending"), // pending, in-play, won, lost, void, refund
  resultValue: text("result_value"), // actual result value for comparison
  settledAt: timestamp("settled_at"),
}, (t) => ({
  // Open selections by event (settlement worker lookups)
  eventStatusIdx: index("bet_selections_event_status_idx").on(t.eventId, t.status),
  externalEventStatusIdx: index("bet_selections_ext_event_status_idx").on(t.externalEventId, t.status),
  betIdx: index("bet_selections_bet_idx").on(t.betId),
}));

// Add balance transaction history table for audit trail
export const balanceTransactions = pgTable("balance_transactions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id).notNull(),
  type: text("type").notNull(), // 'deposit' | 'withdrawal' | 'bet_placed' | 'bet_won' | 'bet_refund' | 'withdrawal_requested' | 'withdrawal_completed' | 'withdrawal_failed' | 'withdrawal_reversed' | 'withdrawal_expired'
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  balanceBefore: decimal("balance_before", { precision: 10, scale: 2 }).notNull(),
  balanceAfter: decimal("balance_after", { precision: 10, scale: 2 }).notNull(),
  description: text("description"),
  relatedBetId: integer("related_bet_id").references(() => userBets.id),
  createdAt: timestamp("created_at").defaultNow()
}, (t) => ({
  // Statement queries: newest transactions per user
  userCreatedIdx: index("balance_transactions_user_created_idx").on(t.userId, t.createdAt),
}));

// Versioned odds snapshots — every normalized odds update is appended here.
// The latest row per (externalEventId, marketType) is the "current" price;
// bet placement validates client odds against it within a freshness window.
export const oddsSnapshots = pgTable("odds_snapshots", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").references(() => sportsEvents.id),
  externalEventId: text("external_event_id").notNull(),
  sport: text("sport").notNull(),
  marketType: text("market_type").notNull(), // 1x2, over_under, both_teams_score, ...
  outcomes: jsonb("outcomes").notNull(), // normalized: [{ name: 'home'|'draw'|..., price: 2.45 }]
  source: text("source").notNull().default("odds-api"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  eventMarketCreatedIdx: index("odds_snapshots_event_market_created_idx")
    .on(t.externalEventId, t.marketType, t.createdAt),
}));

// Audit log: every bet state transition with timestamp and reason.
export const betStatusHistory = pgTable("bet_status_history", {
  id: serial("id").primaryKey(),
  betId: integer("bet_id").references(() => userBets.id).notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  betCreatedIdx: index("bet_status_history_bet_created_idx").on(t.betId, t.createdAt),
}));

// ACCA/Multi-bet win bonus tiers, per country. Server-side only — the
// client displays what the server returns and never computes the bonus.
export const bonusTiers = pgTable("bonus_tiers", {
  id: serial("id").primaryKey(),
  countryCode: text("country_code").notNull(), // 'SS' | 'UG'
  minLegs: integer("min_legs").notNull(),
  maxLegs: integer("max_legs").notNull(),
  bonusPercent: decimal("bonus_percent", { precision: 6, scale: 2 }).notNull(),
  minQualifyingOdds: decimal("min_qualifying_odds", { precision: 4, scale: 2 }).notNull(),
}, (t) => ({
  countryLegsIdx: index("bonus_tiers_country_legs_idx").on(t.countryCode, t.minLegs),
}));

// API Cache table for odds data
export const apiCache = pgTable("api_cache", {
  id: serial("id").primaryKey(),
  cacheKey: varchar("cache_key").unique().notNull(),
  data: jsonb("data").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  firstName: true,
  lastName: true,
  password: true,
  country: true,
  phoneNumber: true,
  promoCode: true,
});

export const insertSportsEventSchema = createInsertSchema(sportsEvents);
export const insertBettingMarketSchema = createInsertSchema(bettingMarkets);
export const insertBetslipItemSchema = createInsertSchema(betslipItems);
export const insertCasinoGameSchema = createInsertSchema(casinoGames);
export const insertUserBetSchema = createInsertSchema(userBets);
export const insertBetSelectionSchema = createInsertSchema(betSelections);
export const insertBalanceTransactionSchema = createInsertSchema(balanceTransactions);
export const insertApiCacheSchema = createInsertSchema(apiCache);
export const insertOddsSnapshotSchema = createInsertSchema(oddsSnapshots);
export const insertBetStatusHistorySchema = createInsertSchema(betStatusHistory);
export const insertDepositVoucherSchema = createInsertSchema(depositVouchers);
export const insertMobileMoneyDepositSchema = createInsertSchema(mobileMoneyDeposits);

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type SportsEvent = typeof sportsEvents.$inferSelect;
export type InsertSportsEvent = z.infer<typeof insertSportsEventSchema>;
export type BettingMarket = typeof bettingMarkets.$inferSelect;
export type InsertBettingMarket = z.infer<typeof insertBettingMarketSchema>;
export type BetslipItem = typeof betslipItems.$inferSelect;
export type InsertBetslipItem = z.infer<typeof insertBetslipItemSchema>;
export type CasinoGame = typeof casinoGames.$inferSelect;
export type InsertCasinoGame = z.infer<typeof insertCasinoGameSchema>;
export type UserBet = typeof userBets.$inferSelect;
export type InsertUserBet = z.infer<typeof insertUserBetSchema>;
export type BetSelection = typeof betSelections.$inferSelect;
export type InsertBetSelection = z.infer<typeof insertBetSelectionSchema>;
export type Withdrawal = typeof withdrawals.$inferSelect;
export type BalanceTransaction = typeof balanceTransactions.$inferSelect;
export type InsertBalanceTransaction = z.infer<typeof insertBalanceTransactionSchema>;
export type ApiCache = typeof apiCache.$inferSelect;
export type InsertApiCache = z.infer<typeof insertApiCacheSchema>;
export type OddsSnapshot = typeof oddsSnapshots.$inferSelect;
export type InsertOddsSnapshot = z.infer<typeof insertOddsSnapshotSchema>;
export type BetStatusHistory = typeof betStatusHistory.$inferSelect;
export type InsertBetStatusHistory = z.infer<typeof insertBetStatusHistorySchema>;
export type DepositVoucher = typeof depositVouchers.$inferSelect;
export type InsertDepositVoucher = z.infer<typeof insertDepositVoucherSchema>;
export type MobileMoneyDeposit = typeof mobileMoneyDeposits.$inferSelect;
export type InsertMobileMoneyDeposit = z.infer<typeof insertMobileMoneyDepositSchema>;
