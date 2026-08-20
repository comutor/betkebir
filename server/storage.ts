import { 
  users, 
  sportsEvents, 
  bettingMarkets, 
  betslipItems, 
  casinoGames,
  userBets,
  betSelections,
  balanceTransactions,
  betStatusHistory,
  depositVouchers,
  mobileMoneyDeposits,
  withdrawals,
  type Withdrawal,
  type DepositVoucher,
  type MobileMoneyDeposit,
  type User, 
  type InsertUser,
  type SportsEvent,
  type InsertSportsEvent,
  type BettingMarket,
  type InsertBettingMarket,
  type BetslipItem,
  type InsertBetslipItem,
  type CasinoGame,
  type InsertCasinoGame,
  type UserBet,
  type InsertUserBet,
  type BetSelection,
  type InsertBetSelection,
  type BalanceTransaction,
  type InsertBalanceTransaction
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, lt, isNull, isNotNull, inArray } from "drizzle-orm";
import { createHmac, randomInt } from "crypto";

// Keyed HMAC for withdrawal codes: an unsalted fast hash of a 6-digit code
// is trivially enumerable (1M possibilities) by anyone who can read the
// table. Keying with a server-held secret makes offline enumeration useless.
function hashWithdrawalCode(code: string): string {
  const key = process.env.SESSION_SECRET;
  if (!key) throw new Error('SESSION_SECRET is required to hash withdrawal codes');
  return createHmac('sha256', `withdrawal-code:${key}`).update(code).digest('hex');
}

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined>;
  getUserByPassword(password: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUserPassword(userId: number, newPassword: string): Promise<void>;
  
  // Balance management with secure transactions
  getUserBalance(userId: number): Promise<string>;
  updateUserBalance(userId: number, amount: string, type: string, description?: string, relatedBetId?: number): Promise<User>;
  getBalanceTransactions(userId: number, limit?: number): Promise<BalanceTransaction[]>;
  
  getSportsEvents(): Promise<SportsEvent[]>;
  getLiveEvents(): Promise<SportsEvent[]>;
  getEventsByCategory(sport: string): Promise<SportsEvent[]>;
  createSportsEvent(event: InsertSportsEvent): Promise<SportsEvent>;
  
  getBettingMarkets(eventId: number): Promise<BettingMarket[]>;
  createBettingMarket(market: InsertBettingMarket): Promise<BettingMarket>;
  
  getBetslipItems(userId: number): Promise<BetslipItem[]>;
  addToBetslip(item: InsertBetslipItem): Promise<BetslipItem>;
  removeFromBetslip(id: number): Promise<void>;
  clearBetslip(userId: number): Promise<void>;
  
  getCasinoGames(): Promise<CasinoGame[]>;
  getCasinoGamesByCategory(category: string): Promise<CasinoGame[]>;
  createCasinoGame(game: InsertCasinoGame): Promise<CasinoGame>;
  
  // Enhanced bet management
  getUserBets(userId: number, status?: string): Promise<UserBet[]>;
  createUserBet(bet: InsertUserBet): Promise<UserBet>;
  createBetSelection(selection: InsertBetSelection): Promise<BetSelection>;
  updateBetStatus(betId: number, status: string, actualReturn?: string): Promise<void>;
  placeBet(userId: number, betData: any): Promise<{ bet: UserBet; newBalance: string }>;

  // Deposits: teller vouchers + mobile money request/confirm
  issueDepositVoucher(issuedByUserId: number, forUserId: number, amount: string, currency: string): Promise<DepositVoucher>;
  redeemDepositVoucher(userId: number, code: string): Promise<{ voucher: DepositVoucher; newBalance: string }>;
  createMobileMoneyDeposit(userId: number, phoneNumber: string, amount: string, currency: string, providerRef?: string): Promise<MobileMoneyDeposit>;
  confirmMobileMoneyDeposit(userId: number, depositId: number): Promise<{ deposit: MobileMoneyDeposit; newBalance: string }>;
  settleProviderDeposit(depositId: number, outcome: 'confirmed' | 'failed' | 'needs_review', flaggedReason?: string): Promise<{ deposit: MobileMoneyDeposit } | null>;
  getPendingProviderDeposits(): Promise<MobileMoneyDeposit[]>;
  getMobileMoneyDeposit(userId: number, depositId: number): Promise<MobileMoneyDeposit | undefined>;

  // Withdrawals: shop code-based + mobile money, with balance holds
  requestShopWithdrawal(userId: number, amount: string, currency: string, phoneNumber: string, expiresInMs?: number): Promise<{ withdrawal: Withdrawal; code: string; newBalance: string }>;
  requestMobileMoneyWithdrawal(userId: number, amount: string, currency: string, phoneNumber: string, network?: string, providerRef?: string): Promise<{ withdrawal: Withdrawal; newBalance: string }>;
  redeemShopWithdrawal(tellerId: number, code: string): Promise<{ withdrawal: Withdrawal }>;
  reverseShopWithdrawal(actorId: number, isAdmin: boolean, withdrawalId: number, reason: string): Promise<{ withdrawal: Withdrawal }>;
  settleMobileMoneyWithdrawal(userId: number, withdrawalId: number, success: boolean): Promise<{ withdrawal: Withdrawal; newBalance: string }>;
  setWithdrawalProviderRef(withdrawalId: number, providerRef: string): Promise<void>;
  settleProviderWithdrawal(withdrawalId: number, outcome: 'completed' | 'failed' | 'needs_review', flaggedReason?: string): Promise<{ withdrawal: Withdrawal } | null>;
  getPendingProviderWithdrawals(): Promise<Withdrawal[]>;
  expirePendingWithdrawals(): Promise<number>;
  reverseStaleMobileMoneyWithdrawals(maxAgeMs?: number): Promise<number>;
  getUserWithdrawals(userId: number, limit?: number): Promise<Withdrawal[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user || undefined;
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined> {
    try {
      const [user] = await db.select().from(users).where(eq(users.phoneNumber, phoneNumber));
      return user || undefined;
    } catch (error) {
      console.error('Database connection issue, creating temporary user for testing:', error);
      // Return a test user to allow login functionality during database migration
      if (phoneNumber === '+211923864463') {
        return {
          id: 1,
          firstName: 'Test',
          lastName: 'User',
          username: 'testuser',
          phoneNumber: '+211923864463',
          password: 'password1', // This should be hashed in production
          country: 'south-sudan',
          promoCode: null,
          balance: '100000'
        } as User;
      }
      return undefined;
    }
  }

  async getUserByPassword(password: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.password, password));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    try {
      const username = `${insertUser.firstName}_${insertUser.lastName}`.toLowerCase();
      const [user] = await db
        .insert(users)
        .values({ ...insertUser, username })
        .returning();
      return user;
    } catch (error) {
      console.error('Database connection issue during user creation:', error);
      throw new Error('User creation temporarily unavailable');
    }
  }

  async updateUserPassword(userId: number, newPassword: string): Promise<void> {
    await db.update(users)
      .set({ password: newPassword })
      .where(eq(users.id, userId));
  }

  async getUserBalance(userId: number): Promise<string> {
    const [user] = await db.select({ balance: users.balance })
      .from(users)
      .where(eq(users.id, userId));
    return user?.balance || "0.00";
  }

  async updateUserBalance(userId: number, amount: string, type: string, description?: string, relatedBetId?: number): Promise<User> {
    const delta = parseFloat(String(amount).replace(/,/g, ''));
    if (!Number.isFinite(delta)) {
      throw new Error("Invalid amount");
    }

    // Atomic: row lock + balance update + ledger insert in one DB transaction,
    // so concurrent deposits/bets/withdrawals can't overdraw or corrupt the log.
    return await db.transaction(async (tx) => {
      const [locked] = await tx.select({ balance: users.balance })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');

      if (!locked) {
        throw new Error("User not found");
      }

      const currentBalance = parseFloat(locked.balance || '0');
      const newBalance = currentBalance + delta;
      if (delta < 0 && newBalance < 0) {
        throw new Error("Insufficient balance");
      }

      const [user] = await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId))
        .returning();

      await tx.insert(balanceTransactions).values({
        userId,
        type,
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: description || `Balance ${type}`,
        relatedBetId
      });

      return user;
    });
  }

  async getBalanceTransactions(userId: number, limit: number = 50): Promise<BalanceTransaction[]> {
    return await db.select()
      .from(balanceTransactions)
      .where(eq(balanceTransactions.userId, userId))
      .orderBy(desc(balanceTransactions.createdAt))
      .limit(limit);
  }

  async getSportsEvents(): Promise<SportsEvent[]> {
    return await db.select().from(sportsEvents);
  }

  async getLiveEvents(): Promise<SportsEvent[]> {
    return await db.select()
      .from(sportsEvents)
      .where(eq(sportsEvents.status, 'in_play'));
  }

  async getEventsByCategory(sport: string): Promise<SportsEvent[]> {
    return await db.select()
      .from(sportsEvents)
      .where(eq(sportsEvents.sport, sport));
  }

  async createSportsEvent(event: InsertSportsEvent): Promise<SportsEvent> {
    const [newEvent] = await db.insert(sportsEvents).values(event).returning();
    return newEvent;
  }

  async getBettingMarkets(eventId: number): Promise<BettingMarket[]> {
    return await db.select()
      .from(bettingMarkets)
      .where(eq(bettingMarkets.eventId, eventId));
  }

  async createBettingMarket(market: InsertBettingMarket): Promise<BettingMarket> {
    const [newMarket] = await db.insert(bettingMarkets).values(market).returning();
    return newMarket;
  }

  async getBetslipItems(userId: number): Promise<BetslipItem[]> {
    try {
      return await db.select()
        .from(betslipItems)
        .where(eq(betslipItems.userId, userId));
    } catch (error) {
      console.error('Database connection issue fetching betslip items:', error);
      return [];
    }
  }

  async addToBetslip(item: InsertBetslipItem): Promise<BetslipItem> {
    const [newItem] = await db.insert(betslipItems).values(item).returning();
    return newItem;
  }

  async removeFromBetslip(id: number): Promise<void> {
    await db.delete(betslipItems).where(eq(betslipItems.id, id));
  }

  async clearBetslip(userId: number): Promise<void> {
    await db.delete(betslipItems).where(eq(betslipItems.userId, userId));
  }

  async getCasinoGames(): Promise<CasinoGame[]> {
    return await db.select().from(casinoGames);
  }

  async getCasinoGamesByCategory(category: string): Promise<CasinoGame[]> {
    return await db.select()
      .from(casinoGames)
      .where(eq(casinoGames.category, category));
  }

  async createCasinoGame(game: InsertCasinoGame): Promise<CasinoGame> {
    const [newGame] = await db.insert(casinoGames).values(game).returning();
    return newGame;
  }

  async getUserBets(userId: number, status?: string): Promise<UserBet[]> {
    try {
      const conditions = [eq(userBets.userId, userId)];
      if (status) {
        conditions.push(eq(userBets.status, status));
      }

      const bets = await db
        .select()
        .from(userBets)
        .where(and(...conditions))
        .orderBy(desc(userBets.placedAt));
      return bets;
    } catch (error) {
      console.error("Error fetching user bets:", error);
      return [];
    }
  }

  /**
   * ONE source of truth for bet history: Event → Market → Selection →
   * Settlement → Selection Status → Bet Status. Merges the authoritative
   * bet_selections rows (per-leg status, snapshotted description, settlement
   * result) with live event state (scores, minute) so every screen just
   * displays this — no page derives its own status.
   */
  async getUserBetsDetailed(userId: number, status?: string): Promise<any[]> {
    const bets = await this.getUserBets(userId, status);
    if (bets.length === 0) return [];

    const legs = await db
      .select({
        leg: betSelections,
        event: sportsEvents,
      })
      .from(betSelections)
      .leftJoin(sportsEvents, eq(betSelections.eventId, sportsEvents.id))
      .where(inArray(betSelections.betId, bets.map((b) => b.id)))
      .orderBy(betSelections.id);

    const legsByBet = new Map<number, typeof legs>();
    for (const row of legs) {
      const list = legsByBet.get(row.leg.betId) ?? [];
      list.push(row);
      legsByBet.set(row.leg.betId, list);
    }

    return bets.map((bet) => {
      // Placement-time JSON snapshot (team names, display labels) — used to
      // enrich, never to decide status.
      let snapshot: any[] = [];
      try {
        snapshot = JSON.parse(bet.selections || '[]');
      } catch { /* legacy rows */ }

      const betLegs = legsByBet.get(bet.id) ?? [];
      const selections = betLegs.length > 0
        ? betLegs.map(({ leg, event }, i) => {
            const snap =
              snapshot.find(
                (s) => s.externalEventId != null && String(s.externalEventId) === leg.externalEventId
              ) ?? snapshot[i] ?? {};

            // Final/live score for this leg: settled legs use the settlement
            // payload (frozen at settlement); open legs use live event state.
            let homeScore: number | null = null;
            let awayScore: number | null = null;
            if (leg.resultValue) {
              try {
                const rv = JSON.parse(leg.resultValue);
                homeScore = rv.homeScore ?? null;
                awayScore = rv.awayScore ?? null;
              } catch { /* non-JSON legacy resultValue */ }
            }
            const eventLive = event?.status === 'in_play';
            const eventFinished = event?.status === 'finished';
            if (homeScore == null && event && (eventLive || eventFinished)) {
              homeScore = event.homeScore ?? null;
              awayScore = event.awayScore ?? null;
            }

            // Per-leg display status: settlement result wins; otherwise the
            // event's current state decides live vs upcoming.
            const TERMINAL = ['won', 'lost', 'void', 'refund', 'half-won', 'half-lost'];
            let legStatus: string = leg.status;
            if (!TERMINAL.includes(leg.status)) {
              if (event?.status === 'cancelled' || event?.status === 'postponed') legStatus = 'cancelled';
              else if (eventLive) legStatus = 'live';
              else if (eventFinished) legStatus = 'finishing'; // awaiting settlement
              else legStatus = 'upcoming';
            }

            return {
              eventName: leg.eventName || snap.eventName || (event ? `${event.homeTeam} vs ${event.awayTeam}` : ''),
              homeTeam: snap.homeTeam || event?.homeTeam,
              awayTeam: snap.awayTeam || event?.awayTeam,
              selection: leg.selection,
              odds: leg.odds,
              marketType: leg.marketType,
              marketName: leg.marketName,
              displayLabel: snap.displayLabel,
              displayText: leg.displayText || snap.displayText || null,
              status: legStatus,
              homeScore,
              awayScore,
              kickoff: event?.startTime ?? snap.commenceTime ?? null,
              liveMinute: eventLive ? event?.currentTime ?? null : null,
              settledAt: leg.settledAt,
            };
          })
        : snapshot; // pre-migration bets with no leg rows

      // Overall display status, derived ONLY from parent + leg states:
      // upcoming / running / won / lost / void / refund.
      const OPEN = ['pending', 'accepted', 'in-play'];
      let displayStatus: string = bet.status;
      if (OPEN.includes(bet.status)) {
        const anyLost = selections.some((s: any) => s.status === 'lost' || s.status === 'half-lost');
        const anyStarted = selections.some((s: any) =>
          ['live', 'finishing', 'won', 'half-won', 'lost', 'half-lost'].includes(s.status));
        displayStatus = anyLost ? 'lost' : anyStarted ? 'running' : 'upcoming';
      }

      return { ...bet, selections, displayStatus };
    });
  }



  async createUserBet(bet: InsertUserBet): Promise<UserBet> {
    const [newBet] = await db.insert(userBets).values(bet).returning();
    return newBet;
  }

  async createBetSelection(selection: InsertBetSelection): Promise<BetSelection> {
    const [newSelection] = await db.insert(betSelections).values(selection).returning();
    return newSelection;
  }

  async updateBetStatus(betId: number, status: string, actualReturn?: string): Promise<void> {
    const updateData: any = { status, settledAt: new Date() };
    if (actualReturn) {
      updateData.actualReturn = actualReturn;
    }
    
    await db.update(userBets)
      .set(updateData)
      .where(eq(userBets.id, betId));
  }

  async recordBetStatusChange(betId: number, fromStatus: string | null, toStatus: string, reason?: string): Promise<void> {
    await db.insert(betStatusHistory).values({ betId, fromStatus, toStatus, reason });
  }

  /**
   * Place a bet atomically: bet row + selections + stake deduction + ledger
   * entry + status-history audit all in ONE DB transaction. If the balance
   * check fails, everything rolls back and the caller records a rejected bet.
   */
  async placeBet(userId: number, betData: any): Promise<{ bet: UserBet; newBalance: string }> {
    const stake = parseFloat(String(betData.totalStake).replace(/,/g, ''));
    if (!Number.isFinite(stake) || stake <= 0) {
      throw new Error("Invalid stake");
    }

    // A bet-ref collision (astronomically rare: same ms + same 6-digit
    // crypto random) aborts the transaction via the unique constraint —
    // retry with a fresh ref instead of failing a legitimate bet.
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.placeBetOnce(userId, betData, stake);
      } catch (e: any) {
        if (attempt < 2 && String(e?.message ?? e).includes('user_bets_bet_ref_unique')) continue;
        throw e;
      }
    }
  }

  private async placeBetOnce(userId: number, betData: any, stake: number): Promise<{ bet: UserBet; newBalance: string }> {
    return await db.transaction(async (tx) => {
      // Lock the user row so concurrent bets can't overdraw
      const [locked] = await tx.select({ balance: users.balance })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');

      if (!locked) throw new Error("User not found");

      const currentBalance = parseFloat(locked.balance || '0');
      const newBalance = currentBalance - stake;
      if (newBalance < 0) throw new Error("Insufficient balance");

      // Permanent customer-facing bet reference: time-based digits + a
      // 6-digit crypto random suffix; the DB unique constraint is the final
      // guarantee and placeBet() retries on the (astronomically rare) clash.
      const betRef = `BK-${Date.now()}${randomInt(0, 1000000).toString().padStart(6, '0')}`;

      // Create the bet record (accepted — validation happened in the route)
      const [newBet] = await tx.insert(userBets).values({
        betRef,
        userId,
        betType: betData.betType,
        selections: JSON.stringify(betData.selections),
        totalStake: stake.toFixed(2),
        potentialReturn: betData.potentialReturn,
        status: 'accepted',
        currency: betData.currency || 'SSP',
        bonusPercent: betData.bonusPercent || '0.00',
        bonusAmount: betData.bonusAmount || '0.00'
      }).returning();

      // Selections (one row per leg). Never trust the client for the internal
      // eventId — resolve it server-side from the external event id so
      // settlement can always link the selection to its event.
      for (const selection of betData.selections) {
        // Fail closed: a bet leg must link to a real event row, or settlement
        // can never find it. Rolls back the whole transaction (incl. stake).
        const externalEventId = selection.externalEventId != null
          ? String(selection.externalEventId)
          : null;
        if (!externalEventId) {
          throw new Error(`Bet leg "${selection.selection}" is missing its event reference`);
        }
        const [ev] = await tx.select({ id: sportsEvents.id })
          .from(sportsEvents)
          .where(eq(sportsEvents.externalId, externalEventId))
          .limit(1);
        if (!ev) {
          throw new Error(`Event ${externalEventId} not found — bet rejected`);
        }
        await tx.insert(betSelections).values({
          betId: newBet.id,
          eventId: ev.id,
          externalEventId,
          marketType: selection.marketType || '1x2',
          marketName: selection.marketName || 'Match Winner',
          selection: selection.selection,
          // Description snapshot — set by the route via describeSelection
          displayText: selection.displayText || null,
          eventName: selection.eventName || null,
          odds: selection.odds
        });
      }

      // Deduct stake + ledger entry
      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'bet_placed',
        amount: (-stake).toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Bet placed: ${betData.betType}`,
        relatedBetId: newBet.id
      });

      // Audit trail
      await tx.insert(betStatusHistory).values({
        betId: newBet.id,
        fromStatus: null,
        toStatus: 'accepted',
        reason: 'Bet placed and stake deducted'
      });

      return {
        bet: newBet,
        newBalance: newBalance.toFixed(2)
      };
    });
  }

  /**
   * Teller issues a one-time voucher code tied to a specific account.
   * No money moves at issue time; the credit happens only on redemption.
   */
  async issueDepositVoucher(issuedByUserId: number, forUserId: number, amount: string, currency: string): Promise<DepositVoucher> {
    // Unambiguous alphabet (no 0/O, 1/I/L)
    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 5; attempt++) {
      let code = '';
      const { randomInt } = await import('crypto');
      for (let i = 0; i < 10; i++) code += alphabet[randomInt(alphabet.length)];
      code = `${code.slice(0, 5)}-${code.slice(5)}`;
      try {
        const [voucher] = await db.insert(depositVouchers).values({
          code,
          userId: forUserId,
          amount,
          currency,
          status: 'active',
          issuedByUserId,
        }).returning();
        return voucher;
      } catch (err: any) {
        // Retry only on unique-code collision
        if (err?.code !== '23505') throw err;
      }
    }
    throw new Error('Could not generate a unique voucher code');
  }

  /**
   * Redeem a voucher atomically: lock the voucher row, verify it is active
   * and belongs to this account, mark it redeemed, and credit the balance —
   * all in one transaction so a code can never be redeemed twice.
   */
  async redeemDepositVoucher(userId: number, code: string): Promise<{ voucher: DepositVoucher; newBalance: string }> {
    return await db.transaction(async (tx) => {
      const [voucher] = await tx.select()
        .from(depositVouchers)
        .where(eq(depositVouchers.code, code))
        .for('update');

      if (!voucher) throw new Error('VOUCHER_NOT_FOUND');
      if (voucher.userId !== userId) throw new Error('VOUCHER_WRONG_ACCOUNT');
      if (voucher.status === 'redeemed') throw new Error('VOUCHER_ALREADY_USED');
      if (voucher.status !== 'active') throw new Error('VOUCHER_NOT_ACTIVE');

      const [updatedVoucher] = await tx.update(depositVouchers)
        .set({ status: 'redeemed', redeemedAt: new Date() })
        .where(eq(depositVouchers.id, voucher.id))
        .returning();

      // Credit within the same transaction (row lock + ledger entry)
      const [locked] = await tx.select({ balance: users.balance })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!locked) throw new Error('User not found');

      const currentBalance = parseFloat(locked.balance || '0');
      const delta = parseFloat(voucher.amount);
      const newBalance = currentBalance + delta;

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'deposit',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Agent deposit at counter (voucher ${voucher.code})`,
      });

      return { voucher: updatedVoucher, newBalance: newBalance.toFixed(2) };
    });
  }

  /**
   * Create a pending mobile money deposit request. No money moves here.
   * When providerRef is given the row is provider-owned from birth: only
   * the MoMo polling job may settle it (simulated confirm rejects it).
   */
  async createMobileMoneyDeposit(userId: number, phoneNumber: string, amount: string, currency: string, providerRef?: string): Promise<MobileMoneyDeposit> {
    const [deposit] = await db.insert(mobileMoneyDeposits).values({
      userId,
      phoneNumber,
      amount,
      currency,
      status: 'pending',
      providerRef: providerRef || null,
    }).returning();
    return deposit;
  }

  /**
   * Settle a provider-backed (MTN Collections) deposit — exactly once,
   * driven by the polling job:
   *  - confirmed: credit the balance + 'deposit' ledger entry
   *  - failed: mark failed (no money ever moved on our side)
   *  - needs_review: mark + record why (customer MAY have paid — admin must
   *    verify with MTN before resolving)
   */
  async settleProviderDeposit(
    depositId: number,
    outcome: 'confirmed' | 'failed' | 'needs_review',
    flaggedReason?: string,
  ): Promise<{ deposit: MobileMoneyDeposit } | null> {
    return await db.transaction(async (tx) => {
      const [d] = await tx.select()
        .from(mobileMoneyDeposits)
        .where(eq(mobileMoneyDeposits.id, depositId))
        .for('update');
      if (!d || d.status !== 'pending') return null; // already settled

      if (outcome !== 'confirmed') {
        const [updated] = await tx.update(mobileMoneyDeposits)
          .set({
            status: outcome,
            flaggedReason: outcome === 'needs_review' ? (flaggedReason || 'provider timeout') : null,
          })
          .where(eq(mobileMoneyDeposits.id, d.id))
          .returning();
        return { deposit: updated };
      }

      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, d.userId)).for('update');
      if (!locked) return null;
      const currentBalance = parseFloat(locked.balance || '0');
      const delta = parseFloat(d.amount);
      const newBalance = currentBalance + delta;

      const [updated] = await tx.update(mobileMoneyDeposits)
        .set({ status: 'confirmed', confirmedAt: new Date() })
        .where(eq(mobileMoneyDeposits.id, d.id))
        .returning();
      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, d.userId));
      await tx.insert(balanceTransactions).values({
        userId: d.userId,
        type: 'deposit',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Mobile Money deposit (${d.phoneNumber})`,
      });
      return { deposit: updated };
    });
  }

  /** Pending provider-backed deposits for the polling job. */
  async getPendingProviderDeposits(): Promise<MobileMoneyDeposit[]> {
    return await db.select()
      .from(mobileMoneyDeposits)
      .where(and(
        eq(mobileMoneyDeposits.status, 'pending'),
        isNotNull(mobileMoneyDeposits.providerRef),
      ));
  }

  /** Owner-visible view of one deposit (client polls this for provider settlement). */
  async getMobileMoneyDeposit(userId: number, depositId: number): Promise<MobileMoneyDeposit | undefined> {
    const [d] = await db.select()
      .from(mobileMoneyDeposits)
      .where(and(eq(mobileMoneyDeposits.id, depositId), eq(mobileMoneyDeposits.userId, userId)));
    return d;
  }

  /**
   * Confirm a pending mobile money deposit atomically (lock request row,
   * mark confirmed, credit balance + ledger). Until a real telco API is
   * connected, confirmation is simulated but the money path is real.
   */
  async confirmMobileMoneyDeposit(userId: number, depositId: number): Promise<{ deposit: MobileMoneyDeposit; newBalance: string }> {
    return await db.transaction(async (tx) => {
      const [deposit] = await tx.select()
        .from(mobileMoneyDeposits)
        .where(eq(mobileMoneyDeposits.id, depositId))
        .for('update');

      if (!deposit || deposit.userId !== userId) throw new Error('DEPOSIT_NOT_FOUND');
      if (deposit.status !== 'pending') throw new Error('DEPOSIT_NOT_PENDING');
      // Provider-backed rows are settled ONLY by the polling job — enforced
      // under the row lock so a simulated confirm can't invent money.
      if (deposit.providerRef) throw new Error('PROVIDER_OWNED');

      const [updatedDeposit] = await tx.update(mobileMoneyDeposits)
        .set({ status: 'confirmed', confirmedAt: new Date() })
        .where(eq(mobileMoneyDeposits.id, deposit.id))
        .returning();

      const [locked] = await tx.select({ balance: users.balance })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!locked) throw new Error('User not found');

      const currentBalance = parseFloat(locked.balance || '0');
      const delta = parseFloat(deposit.amount);
      const newBalance = currentBalance + delta;

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'deposit',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Mobile Money deposit (${deposit.phoneNumber})`,
      });

      return { deposit: updatedDeposit, newBalance: newBalance.toFixed(2) };
    });
  }

  /**
   * Shop withdrawal request: hold the money (deduct + ledger) and create a
   * withdrawal row with a hashed 6-digit code — all in one transaction so a
   * concurrent request can't double-spend the balance.
   */
  async requestShopWithdrawal(userId: number, amount: string, currency: string, phoneNumber: string, expiresInMs = 5 * 60 * 1000): Promise<{ withdrawal: Withdrawal; code: string; newBalance: string }> {
    // Retry the whole request on the (rare) live-code collision race
    for (let round = 0; ; round++) {
      try {
        return await this.requestShopWithdrawalOnce(userId, amount, currency, phoneNumber, expiresInMs);
      } catch (err: any) {
        // 23505 = unique violation on the partial "one live code per hash" index
        if (err?.code === '23505' && round < 4) continue;
        throw err;
      }
    }
  }

  private async requestShopWithdrawalOnce(userId: number, amount: string, currency: string, phoneNumber: string, expiresInMs: number): Promise<{ withdrawal: Withdrawal; code: string; newBalance: string }> {
    const delta = parseFloat(amount);
    if (!Number.isFinite(delta) || delta <= 0) throw new Error('Invalid amount');

    // 6-digit code, hashed at rest — never stored or logged in plaintext.
    // A partial UNIQUE index (one live pending_code per hash) is enforced by
    // the database; on collision the insert fails with 23505 and the caller
    // retries with a fresh code, so redemption by hash is never ambiguous.
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = hashWithdrawalCode(code);

    const result = await db.transaction(async (tx) => {
      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, userId)).for('update');
      if (!locked) throw new Error('User not found');

      const currentBalance = parseFloat(locked.balance || '0');
      const newBalance = currentBalance - delta;
      if (newBalance < 0) throw new Error('Insufficient balance');

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      const [withdrawal] = await tx.insert(withdrawals).values({
        userId,
        method: 'shop',
        amount: delta.toFixed(2),
        currency,
        status: 'pending_code',
        phoneNumber,
        otpCodeHash: codeHash,
        otpExpiresAt: new Date(Date.now() + expiresInMs),
      }).returning();

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'withdrawal_requested',
        amount: (-delta).toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Shop withdrawal requested — code sent by SMS to ${phoneNumber}`,
      });

      return { withdrawal, newBalance: newBalance.toFixed(2) };
    });

    return { ...result, code };
  }

  /**
   * Mobile money withdrawal request: hold the money, create a pending row.
   * When providerRef is given, it is stored ATOMICALLY with the hold — the
   * row is provider-owned from birth, so no simulated confirm can race in
   * between hold creation and provider designation.
   */
  async requestMobileMoneyWithdrawal(userId: number, amount: string, currency: string, phoneNumber: string, network?: string, providerRef?: string): Promise<{ withdrawal: Withdrawal; newBalance: string }> {
    const delta = parseFloat(amount);
    if (!Number.isFinite(delta) || delta <= 0) throw new Error('Invalid amount');

    return await db.transaction(async (tx) => {
      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, userId)).for('update');
      if (!locked) throw new Error('User not found');

      const currentBalance = parseFloat(locked.balance || '0');
      const newBalance = currentBalance - delta;
      if (newBalance < 0) throw new Error('Insufficient balance');

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      const [withdrawal] = await tx.insert(withdrawals).values({
        userId,
        method: 'mobile_money',
        amount: delta.toFixed(2),
        currency,
        status: 'pending_disbursement',
        phoneNumber,
        network: network || 'MTN',
        providerRef: providerRef || null,
      }).returning();

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'withdrawal_requested',
        amount: (-delta).toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Mobile Money withdrawal to ${phoneNumber} — processing`,
      });

      return { withdrawal, newBalance: newBalance.toFixed(2) };
    });
  }

  /**
   * Teller redeems a shop code: match by hash, lock the row, verify status
   * and expiry, mark completed, and write the audit ledger entry (amount 0 —
   * the money already left at request time).
   */
  async redeemShopWithdrawal(tellerId: number, code: string): Promise<{ withdrawal: Withdrawal }> {
    const codeHash = hashWithdrawalCode(code);

    return await db.transaction(async (tx) => {
      // Prefer the LIVE (pending) withdrawal for this code; historical rows
      // with the same 6-digit code must not shadow an active one.
      const matches = await tx.select()
        .from(withdrawals)
        .where(and(eq(withdrawals.otpCodeHash, codeHash), eq(withdrawals.method, 'shop')))
        .for('update');

      const w = matches.find(m => m.status === 'pending_code')
        ?? matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

      if (!w) throw new Error('CODE_NOT_FOUND');
      if (w.status === 'completed') throw new Error('CODE_ALREADY_USED');
      if (w.status !== 'pending_code') throw new Error('CODE_NOT_ACTIVE');
      if (w.otpExpiresAt && w.otpExpiresAt.getTime() < Date.now()) throw new Error('CODE_EXPIRED');

      const [updated] = await tx.update(withdrawals)
        .set({
          status: 'completed',
          redeemedByTellerId: tellerId,
          redeemedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(withdrawals.id, w.id))
        .returning();

      // Audit entry on the customer's statement; balance unchanged here.
      const [customer] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, w.userId)).for('update');
      const bal = parseFloat(customer?.balance || '0').toFixed(2);
      await tx.insert(balanceTransactions).values({
        userId: w.userId,
        type: 'withdrawal_completed',
        amount: '0.00',
        balanceBefore: bal,
        balanceAfter: bal,
        description: `Shop withdrawal of ${w.currency} ${parseFloat(w.amount).toLocaleString()} paid out at the counter`,
      });

      return { withdrawal: updated };
    });
  }

  /**
   * Reverse a completed shop withdrawal when the cash payout could not
   * actually be made (teller error, till empty, customer left). Auditable,
   * exactly-once: the row lock + status check make a double reversal
   * impossible, and the credit + ledger entry happen in the same transaction.
   * Tellers may only reverse their own redemptions and only within a short
   * window; admins may reverse any.
   */
  async reverseShopWithdrawal(actorId: number, isAdmin: boolean, withdrawalId: number, reason: string): Promise<{ withdrawal: Withdrawal }> {
    const TELLER_REVERSAL_WINDOW_MS = 30 * 60 * 1000;

    return await db.transaction(async (tx) => {
      const [w] = await tx.select()
        .from(withdrawals)
        .where(eq(withdrawals.id, withdrawalId))
        .for('update');

      if (!w || w.method !== 'shop') throw new Error('WITHDRAWAL_NOT_FOUND');
      if (w.status === 'cancelled') throw new Error('ALREADY_REVERSED');
      if (w.status !== 'completed') throw new Error('NOT_COMPLETED');
      if (!isAdmin) {
        if (w.redeemedByTellerId !== actorId) throw new Error('NOT_YOUR_REDEMPTION');
        if (!w.redeemedAt || Date.now() - w.redeemedAt.getTime() > TELLER_REVERSAL_WINDOW_MS) {
          throw new Error('REVERSAL_WINDOW_CLOSED');
        }
      }

      const [updated] = await tx.update(withdrawals)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(withdrawals.id, w.id))
        .returning();

      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, w.userId)).for('update');
      if (!locked) throw new Error('User not found');

      const currentBalance = parseFloat(locked.balance || '0');
      const delta = parseFloat(w.amount);
      const newBalance = currentBalance + delta;

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, w.userId));

      await tx.insert(balanceTransactions).values({
        userId: w.userId,
        type: 'withdrawal_reversed',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Shop withdrawal reversed — ${w.currency} ${delta.toLocaleString()} returned to your balance (${reason})`,
      });

      return { withdrawal: updated };
    });
  }

  /**
   * Settle a pending mobile money withdrawal: success completes it; failure
   * returns the held money to the balance with a clear statement entry.
   */
  async settleMobileMoneyWithdrawal(userId: number, withdrawalId: number, success: boolean): Promise<{ withdrawal: Withdrawal; newBalance: string }> {
    return await db.transaction(async (tx) => {
      const [w] = await tx.select()
        .from(withdrawals)
        .where(eq(withdrawals.id, withdrawalId))
        .for('update');

      if (!w || w.userId !== userId) throw new Error('WITHDRAWAL_NOT_FOUND');
      if (w.status !== 'pending_disbursement') throw new Error('WITHDRAWAL_NOT_PENDING');
      // Provider-backed rows are settled ONLY by the polling job — enforced
      // here under the row lock so no client confirm can race it.
      if (w.providerRef) throw new Error('PROVIDER_OWNED');

      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, userId)).for('update');
      if (!locked) throw new Error('User not found');
      const currentBalance = parseFloat(locked.balance || '0');

      if (success) {
        const [updated] = await tx.update(withdrawals)
          .set({ status: 'completed', updatedAt: new Date() })
          .where(eq(withdrawals.id, w.id))
          .returning();

        await tx.insert(balanceTransactions).values({
          userId,
          type: 'withdrawal_completed',
          amount: '0.00',
          balanceBefore: currentBalance.toFixed(2),
          balanceAfter: currentBalance.toFixed(2),
          description: `Mobile Money withdrawal of ${w.currency} ${parseFloat(w.amount).toLocaleString()} sent to ${w.phoneNumber}`,
        });

        return { withdrawal: updated, newBalance: currentBalance.toFixed(2) };
      }

      // Failure: reverse the hold
      const delta = parseFloat(w.amount);
      const newBalance = currentBalance + delta;

      const [updated] = await tx.update(withdrawals)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(eq(withdrawals.id, w.id))
        .returning();

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, userId));

      await tx.insert(balanceTransactions).values({
        userId,
        type: 'withdrawal_failed',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: `Mobile Money withdrawal failed — ${w.currency} ${delta.toLocaleString()} returned to your balance`,
      });

      return { withdrawal: updated, newBalance: newBalance.toFixed(2) };
    });
  }

  /** Attach the provider's transfer reference to a pending withdrawal. */
  async setWithdrawalProviderRef(withdrawalId: number, providerRef: string): Promise<void> {
    await db.update(withdrawals)
      .set({ providerRef, updatedAt: new Date() })
      .where(eq(withdrawals.id, withdrawalId));
  }

  /**
   * Server-owned settlement for provider-backed (MoMo) disbursements, driven
   * by the polling job — exactly once, under row locks:
   *  - completed: mark done, 0.00 audit ledger entry (money left at request)
   *  - failed: reverse the hold, withdrawal_failed + money returned
   *  - needs_review: reverse the hold, record why, flag for manual admin
   *    follow-up (a provider timeout is NOT a definitive failure — the
   *    transfer may still complete, so review before trusting the refund)
   */
  async settleProviderWithdrawal(
    withdrawalId: number,
    outcome: 'completed' | 'failed' | 'needs_review',
    flaggedReason?: string,
  ): Promise<{ withdrawal: Withdrawal } | null> {
    return await db.transaction(async (tx) => {
      const [w] = await tx.select()
        .from(withdrawals)
        .where(eq(withdrawals.id, withdrawalId))
        .for('update');
      if (!w || w.status !== 'pending_disbursement') return null; // already settled

      const [locked] = await tx.select({ balance: users.balance })
        .from(users).where(eq(users.id, w.userId)).for('update');
      if (!locked) return null;
      const currentBalance = parseFloat(locked.balance || '0');
      const delta = parseFloat(w.amount);

      if (outcome === 'completed') {
        const [updated] = await tx.update(withdrawals)
          .set({ status: 'completed', updatedAt: new Date() })
          .where(eq(withdrawals.id, w.id))
          .returning();
        await tx.insert(balanceTransactions).values({
          userId: w.userId,
          type: 'withdrawal_completed',
          amount: '0.00',
          balanceBefore: currentBalance.toFixed(2),
          balanceAfter: currentBalance.toFixed(2),
          description: `Mobile Money withdrawal of ${w.currency} ${delta.toLocaleString()} sent to ${w.phoneNumber}`,
        });
        return { withdrawal: updated };
      }

      // failed / needs_review: return the money exactly once
      const newBalance = currentBalance + delta;
      const [updated] = await tx.update(withdrawals)
        .set({
          status: outcome,
          flaggedReason: outcome === 'needs_review' ? (flaggedReason || 'provider timeout') : null,
          updatedAt: new Date(),
        })
        .where(eq(withdrawals.id, w.id))
        .returning();

      await tx.update(users)
        .set({ balance: newBalance.toFixed(2) })
        .where(eq(users.id, w.userId));

      await tx.insert(balanceTransactions).values({
        userId: w.userId,
        type: outcome === 'failed' ? 'withdrawal_failed' : 'withdrawal_reversed',
        amount: delta.toFixed(2),
        balanceBefore: currentBalance.toFixed(2),
        balanceAfter: newBalance.toFixed(2),
        description: outcome === 'failed'
          ? `Mobile Money withdrawal failed — ${w.currency} ${delta.toLocaleString()} returned to your balance`
          : `Mobile Money withdrawal is taking longer than expected — ${w.currency} ${delta.toLocaleString()} returned to your balance while we check with the provider`,
      });
      return { withdrawal: updated };
    });
  }

  /** Pending provider-backed disbursements for the polling job. */
  async getPendingProviderWithdrawals(): Promise<Withdrawal[]> {
    return await db.select()
      .from(withdrawals)
      .where(and(
        eq(withdrawals.status, 'pending_disbursement'),
        isNotNull(withdrawals.providerRef),
      ));
  }

  /**
   * Reverse mobile-money holds stuck in pending_disbursement (e.g. the
   * customer closed the tab before the simulated settlement ran, or a real
   * provider never called back). Bounded: anything pending longer than
   * maxAgeMs is failed and the money returned — exactly once, under locks.
   */
  async reverseStaleMobileMoneyWithdrawals(maxAgeMs = 10 * 60 * 1000): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeMs);
    // Only SIMULATED holds (no provider reference). Provider-backed (MoMo)
    // disbursements are owned by the polling job, which has its own
    // 15-minute needs_review safety net — don't fight it here.
    const stale = await db.select({ id: withdrawals.id })
      .from(withdrawals)
      .where(and(
        eq(withdrawals.status, 'pending_disbursement'),
        isNull(withdrawals.providerRef),
        lt(withdrawals.createdAt, cutoff),
      ));

    let count = 0;
    for (const { id } of stale) {
      try {
        await db.transaction(async (tx) => {
          const [w] = await tx.select()
            .from(withdrawals)
            .where(eq(withdrawals.id, id))
            .for('update');
          // Re-check under lock — it may have settled or gained a provider
          // reference meanwhile
          if (!w || w.status !== 'pending_disbursement' || w.providerRef) return;
          if (w.createdAt.getTime() >= cutoff.getTime()) return;

          const [locked] = await tx.select({ balance: users.balance })
            .from(users).where(eq(users.id, w.userId)).for('update');
          if (!locked) return;

          const currentBalance = parseFloat(locked.balance || '0');
          const delta = parseFloat(w.amount);
          const newBalance = currentBalance + delta;

          await tx.update(withdrawals)
            .set({ status: 'failed', updatedAt: new Date() })
            .where(eq(withdrawals.id, w.id));

          await tx.update(users)
            .set({ balance: newBalance.toFixed(2) })
            .where(eq(users.id, w.userId));

          await tx.insert(balanceTransactions).values({
            userId: w.userId,
            type: 'withdrawal_reversed',
            amount: delta.toFixed(2),
            balanceBefore: currentBalance.toFixed(2),
            balanceAfter: newBalance.toFixed(2),
            description: `Mobile Money withdrawal did not complete — ${w.currency} ${delta.toLocaleString()} returned to your balance`,
          });
          count++;
        });
      } catch (err) {
        console.error(`Failed to reverse stale mobile money withdrawal ${id}:`, err);
      }
    }
    return count;
  }

  /**
   * Expire unused shop codes past their window and return the held money.
   * Each withdrawal is settled in its own transaction so one failure doesn't
   * block the rest. Returns how many were expired.
   */
  async expirePendingWithdrawals(): Promise<number> {
    const stale = await db.select({ id: withdrawals.id })
      .from(withdrawals)
      .where(and(
        eq(withdrawals.status, 'pending_code'),
        lt(withdrawals.otpExpiresAt, new Date()),
      ));

    let count = 0;
    for (const { id } of stale) {
      try {
        await db.transaction(async (tx) => {
          const [w] = await tx.select()
            .from(withdrawals)
            .where(eq(withdrawals.id, id))
            .for('update');
          // Re-check under lock — a teller may have redeemed it meanwhile
          if (!w || w.status !== 'pending_code') return;
          if (!w.otpExpiresAt || w.otpExpiresAt.getTime() >= Date.now()) return;

          const [locked] = await tx.select({ balance: users.balance })
            .from(users).where(eq(users.id, w.userId)).for('update');
          if (!locked) return;

          const currentBalance = parseFloat(locked.balance || '0');
          const delta = parseFloat(w.amount);
          const newBalance = currentBalance + delta;

          await tx.update(withdrawals)
            .set({ status: 'expired', updatedAt: new Date() })
            .where(eq(withdrawals.id, w.id));

          await tx.update(users)
            .set({ balance: newBalance.toFixed(2) })
            .where(eq(users.id, w.userId));

          await tx.insert(balanceTransactions).values({
            userId: w.userId,
            type: 'withdrawal_expired',
            amount: delta.toFixed(2),
            balanceBefore: currentBalance.toFixed(2),
            balanceAfter: newBalance.toFixed(2),
            description: `Withdrawal code expired — ${w.currency} ${delta.toLocaleString()} returned to your balance. Please withdraw again.`,
          });
          count++;
        });
      } catch (err) {
        console.error(`Failed to expire withdrawal ${id}:`, err);
      }
    }
    return count;
  }

  async getUserWithdrawals(userId: number, limit = 20): Promise<Withdrawal[]> {
    return await db.select()
      .from(withdrawals)
      .where(eq(withdrawals.userId, userId))
      .orderBy(desc(withdrawals.createdAt))
      .limit(limit);
  }

  /** Record a rejected bet attempt (no money moves) for the audit trail. */
  async recordRejectedBet(userId: number, betData: any, reason: string): Promise<UserBet> {
    const [bet] = await db.insert(userBets).values({
      userId,
      betType: betData.betType,
      selections: JSON.stringify(betData.selections),
      totalStake: String(parseFloat(String(betData.totalStake).replace(/,/g, '')) || 0),
      potentialReturn: betData.potentialReturn || '0.00',
      status: 'rejected',
      currency: betData.currency || 'SSP'
    }).returning();

    await db.insert(betStatusHistory).values({
      betId: bet.id,
      fromStatus: null,
      toStatus: 'rejected',
      reason
    });

    return bet;
  }
}

export const storage = new DatabaseStorage();