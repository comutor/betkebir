import { db } from "../db";
import { userBets, betSelections, sportsEvents, balanceTransactions, users, betStatusHistory } from "@shared/schema";
import { eq, and, or, inArray } from "drizzle-orm";
import { winBonusService, countryCodeForCurrency } from "./winBonusService";
import { checkGenericMarket } from "./marketSettlement";

export interface BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund';
}

// Market-specific result checkers
export class MatchWinnerChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const homeScore = eventResult.homeScore;
    const awayScore = eventResult.awayScore;
    
    if (homeScore === awayScore) {
      return selection.selection === 'draw' ? 'won' : 'lost';
    } else if (homeScore > awayScore) {
      return selection.selection === 'home' ? 'won' : 'lost';
    } else {
      return selection.selection === 'away' ? 'won' : 'lost';
    }
  }
}

export class OverUnderChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const totalGoals = eventResult.homeScore + eventResult.awayScore;
    const threshold = parseFloat(selection.marketName.match(/(\d+\.?\d*)/)?.[1] || '2.5');
    
    if (selection.selection === 'over') {
      return totalGoals > threshold ? 'won' : 'lost';
    } else {
      return totalGoals < threshold ? 'won' : 'lost';
    }
  }
}

export class BothTeamsScoreChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const bothScored = eventResult.homeScore > 0 && eventResult.awayScore > 0;
    
    if (selection.selection === 'yes') {
      return bothScored ? 'won' : 'lost';
    } else {
      return bothScored ? 'lost' : 'won';
    }
  }
}

export class CorrectScoreChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const predictedScore = selection.selection; // e.g., "2-1"
    const actualScore = `${eventResult.homeScore}-${eventResult.awayScore}`;
    
    return predictedScore === actualScore ? 'won' : 'lost';
  }
}

export class DoubleTwelveChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const homeScore = eventResult.homeScore;
    const awayScore = eventResult.awayScore;
    
    if (selection.selection === '1X') {
      return homeScore >= awayScore ? 'won' : 'lost';
    } else if (selection.selection === 'X2') {
      return awayScore >= homeScore ? 'won' : 'lost';
    } else if (selection.selection === '12') {
      return homeScore !== awayScore ? 'won' : 'lost';
    }
    
    return 'lost';
  }
}

export class DrawNoBetChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const homeScore = eventResult.homeScore;
    const awayScore = eventResult.awayScore;
    
    if (homeScore === awayScore) {
      return 'refund'; // Draw = refund
    } else if (homeScore > awayScore) {
      return selection.selection === 'home' ? 'won' : 'lost';
    } else {
      return selection.selection === 'away' ? 'won' : 'lost';
    }
  }
}

export class HandicapChecker implements BetResultChecker {
  checkResult(selection: any, eventResult: any): 'won' | 'lost' | 'void' | 'refund' {
    if (!eventResult.homeScore && eventResult.homeScore !== 0) return 'void';
    
    const handicap = parseFloat(selection.marketName.match(/([+-]\d+\.?\d*)/)?.[1] || '0');
    const adjustedHomeScore = eventResult.homeScore + (selection.selection === 'home' ? handicap : -handicap);
    
    if (adjustedHomeScore > eventResult.awayScore) {
      return selection.selection === 'home' ? 'won' : 'lost';
    } else if (adjustedHomeScore < eventResult.awayScore) {
      return selection.selection === 'away' ? 'won' : 'lost';
    } else {
      return 'refund'; // Tie with handicap = refund
    }
  }
}

export class BetResultService {
  private checkers: Map<string, BetResultChecker>;

  constructor() {
    this.checkers = new Map([
      ['1x2', new MatchWinnerChecker()],
      ['match_winner', new MatchWinnerChecker()],
      ['over_under', new OverUnderChecker()],
      ['both_teams_score', new BothTeamsScoreChecker()],
      ['correct_score', new CorrectScoreChecker()],
      ['double_chance', new DoubleTwelveChecker()],
      ['draw_no_bet', new DrawNoBetChecker()],
      ['handicap', new HandicapChecker()],
    ]);
  }

  async processFinishedMatch(eventId: number, matchResults: any) {
    try {
      console.log(`Processing finished match ${eventId}`);
      
      // Update event status and results
      await db.update(sportsEvents)
        .set({
          status: 'finished',
          finishedAt: new Date(),
          matchResults: matchResults,
          homeScore: matchResults.homeScore,
          awayScore: matchResults.awayScore
        })
        .where(eq(sportsEvents.id, eventId));

      // Load the event row up front — we need its externalId to match legacy
      // selections whose internal eventId was never populated at placement.
      const [eventRow] = await db.select().from(sportsEvents)
        .where(eq(sportsEvents.id, eventId)).limit(1);

      // Get all bet selections for this event. Match by internal eventId OR
      // by externalEventId: historically placement stored only the external
      // id (internal eventId was NULL), so external id is the reliable key.
      const eventMatch = eventRow?.externalId
        ? or(
            eq(betSelections.eventId, eventId),
            eq(betSelections.externalEventId, eventRow.externalId)
          )
        : eq(betSelections.eventId, eventId);

      const selections = await db.select({
        id: betSelections.id,
        betId: betSelections.betId,
        marketType: betSelections.marketType,
        marketName: betSelections.marketName,
        selection: betSelections.selection,
        odds: betSelections.odds,
        userId: userBets.userId,
        totalStake: userBets.totalStake,
        potentialReturn: userBets.potentialReturn,
        betType: userBets.betType
      })
      .from(betSelections)
      .innerJoin(userBets, eq(betSelections.betId, userBets.id))
      .where(and(
        eventMatch,
        eq(betSelections.status, 'in-play')
      ));

      console.log(`Found ${selections.length} selections to process`);

      // Matches decided after extra time / penalties: the stored score
      // includes extra-time goals, but football markets settle on the
      // 90-minute (regulation) score. Ingestion supplies it as
      // regHomeScore/regAwayScore; grade from that. If it's missing, never
      // grade from the wrong score — leave for manual review and alert.
      let gradeResults = matchResults;
      if (matchResults.extendedPlay) {
        if (
          matchResults.regHomeScore != null &&
          matchResults.regAwayScore != null
        ) {
          gradeResults = {
            ...matchResults,
            homeScore: matchResults.regHomeScore,
            awayScore: matchResults.regAwayScore,
          };
        } else if (selections.length > 0) {
          console.error(
            `[settlement] event ${eventId} finished after extra time/penalties — ` +
            `${selections.length} selection(s) left unsettled for manual review ` +
            `(regulation-time score not available)`
          );
          return;
        }
      }

      // Process each selection
      for (const selection of selections) {
        let result: 'won' | 'lost' | 'void' | 'refund' | 'half-won' | 'half-lost';
        if (selection.marketType?.startsWith('sm-')) {
          const generic = eventRow ? checkGenericMarket(
            { selection: selection.selection, marketName: selection.marketName, marketType: selection.marketType },
            {
              homeScore: gradeResults.homeScore ?? null,
              awayScore: gradeResults.awayScore ?? null,
              // Half-time scores: prefer the settlement payload, fall back to
              // the event row. Null = unknown -> half-scoped markets stay
              // unsettled (alert) instead of being guessed.
              htHomeScore: gradeResults.htHomeScore ?? eventRow.htHomeScore ?? null,
              htAwayScore: gradeResults.htAwayScore ?? eventRow.htAwayScore ?? null,
            },
            { homeTeam: eventRow.homeTeam, awayTeam: eventRow.awayTeam }
          ) : null;
          if (generic === null) {
            // Never guess a result — leave unsettled and alert loudly.
            console.error(`[settlement] no rule for generic market "${selection.marketName}" (selection ${selection.id}) — left unsettled`);
            continue;
          }
          result = generic;
        } else {
          const checker = this.checkers.get(selection.marketType);
          if (!checker) {
            console.warn(`No checker found for market type: ${selection.marketType}`);
            continue;
          }
          result = checker.checkResult(selection, gradeResults);
        }
        
        // Update selection status
        await db.update(betSelections)
          .set({
            status: result,
            resultValue: JSON.stringify(matchResults),
            settledAt: new Date()
          })
          .where(eq(betSelections.id, selection.id));

        console.log(`Selection ${selection.id} result: ${result}`);
      }

      // Group selections by bet and process bet outcomes
      const betGroups = new Map<number, typeof selections>();
      for (const selection of selections) {
        if (!betGroups.has(selection.betId)) {
          betGroups.set(selection.betId, []);
        }
        betGroups.get(selection.betId)!.push(selection);
      }

      // Process each bet
      for (const [betId, betSelections] of betGroups) {
        await this.settleBet(betId, betSelections);
      }

    } catch (error) {
      console.error('Error processing finished match:', error);
    }
  }

  private async settleBet(betId: number, selections: any[]) {
    try {
      // Get updated selection statuses
      const updatedSelections = await db.select()
        .from(betSelections)
        .where(eq(betSelections.betId, betId));

      const bet = await db.select()
        .from(userBets)
        .where(eq(userBets.id, betId))
        .limit(1);

      if (!bet[0]) return;

      // TERMINAL GUARD: never settle a parent bet while any leg is still
      // unresolved (pending/in-play/etc). Without this, an accumulator with
      // one won leg and one unresolved leg (e.g. HT score unknown, or a
      // different match not finished yet) would be paid out early on the
      // resolved legs alone.
      //
      // EXCEPTION — early accumulator loss: one fully lost leg makes the
      // accumulator mathematically lost regardless of the remaining legs, so
      // it settles LOST immediately (return 0, no payout risk). Half-lost
      // legs still multiply into a possible return, so they do NOT trigger
      // the early exit.
      const TERMINAL = ['won', 'lost', 'void', 'refund', 'half-won', 'half-lost'];
      const unresolved = updatedSelections.filter(s => !TERMINAL.includes(s.status));
      const anyFullyLost = updatedSelections.some(s => s.status === 'lost');
      if (unresolved.length > 0) {
        if (bet[0].betType === 'accumulator' && anyFullyLost) {
          console.log(`Bet ${betId}: lost leg with ${unresolved.length} leg(s) open — accumulator settles LOST immediately`);
        } else {
          console.log(`Bet ${betId}: ${unresolved.length} leg(s) still unresolved — settlement deferred`);
          return;
        }
      }

      const betData = bet[0];
      let finalStatus: string;
      let actualReturn = "0.00";
      let finalBonusAmount = "0.00";
      let finalBonusPercent = "0.00";
      let bonusNote = "";

      if (betData.betType === 'single') {
        // Single bet - status is same as the single selection
        const selection = updatedSelections[0];
        finalStatus = selection.status;

        if (finalStatus === 'won') {
          actualReturn = betData.potentialReturn;
        } else if (finalStatus === 'refund' || finalStatus === 'void') {
          actualReturn = betData.totalStake;
        } else if (finalStatus === 'half-won') {
          // Quarter-line Asian handicap: half stake wins at full odds,
          // the other half is refunded.
          const stake = parseFloat(betData.totalStake);
          const odds = parseFloat(selection.odds);
          actualReturn = ((stake / 2) * odds + stake / 2).toFixed(2);
        } else if (finalStatus === 'half-lost') {
          // Half stake refunded, half lost.
          actualReturn = (parseFloat(betData.totalStake) / 2).toFixed(2);
        }
      } else {
        // Accumulator: any lost leg loses the bet; void/refund legs are
        // NEUTRAL (treated as odds 1.00); if every leg is void/refund the
        // stake is returned; otherwise the bet wins at the reduced odds of
        // the winning legs only. Quarter-line Asian handicap legs contribute
        // their industry-standard multipliers: half-won = (odds + 1) / 2,
        // half-lost = 0.5.
        const hasLost = updatedSelections.some(s => s.status === 'lost');
        const neutralStatuses = ['void', 'refund'];
        const allNeutral = updatedSelections.every(s => neutralStatuses.includes(s.status));

        if (hasLost) {
          finalStatus = 'lost';
        } else if (allNeutral) {
          finalStatus = 'refund';
          actualReturn = betData.totalStake;
        } else {
          finalStatus = 'won';
          // Reduced odds: winning legs only; void/refund legs contribute 1.00
          let totalOdds = 1;
          const wonLegs: { selection: string; odds: string }[] = [];
          for (const selection of updatedSelections) {
            if (selection.status === 'won') {
              totalOdds *= parseFloat(selection.odds);
              wonLegs.push({ selection: selection.selection, odds: selection.odds });
            } else if (selection.status === 'half-won') {
              totalOdds *= (parseFloat(selection.odds) + 1) / 2;
            } else if (selection.status === 'half-lost') {
              totalOdds *= 0.5;
            }
          }
          // Integer-cent math — same rounding model as the bonus
          const stakeCents = Math.round(parseFloat(betData.totalStake) * 100);
          actualReturn = (Math.round(stakeCents * totalOdds) / 100).toFixed(2);

          // Recompute the win bonus at settlement: voided/refunded legs no
          // longer qualify, so the tier may drop from what was quoted at
          // placement. Log the before/after in bet_status_history.
          // POLICY: half-won/half-lost legs do NOT count as qualifying legs
          // for the win bonus (only fully-won legs do), even though half-won
          // legs still contribute their (odds+1)/2 multiplier to the return.
          // Conservative by design — avoids paying bonus tiers on partially
          // won quarter-line handicap legs.
          const countryCode = countryCodeForCurrency(betData.currency);
          const { count: qualifyingCount } = await winBonusService.getQualifyingLegs(wonLegs, countryCode);
          const bonus = await winBonusService.calculateWinBonus(
            parseFloat(betData.totalStake),
            totalOdds,
            qualifyingCount,
            countryCode
          );
          finalBonusAmount = bonus.bonusAmount;
          finalBonusPercent = bonus.bonusPercent.toFixed(2);
          const placedPercent = betData.bonusPercent ?? '0.00';
          if (parseFloat(placedPercent) !== bonus.bonusPercent) {
            bonusNote = `; bonus tier changed ${placedPercent}% -> ${finalBonusPercent}% (void legs excluded)`;
          } else if (bonus.bonusPercent > 0) {
            bonusNote = `; bonus ${finalBonusPercent}% = ${finalBonusAmount}`;
          }
        }
      }

      // Atomic + idempotent settlement: status transition, audit entry,
      // balance credit and ledger row commit or roll back together. The
      // guarded UPDATE (only open statuses) makes re-runs no-ops.
      const payout = ['won', 'refund', 'void', 'half-won', 'half-lost'].includes(finalStatus)
        ? parseFloat(actualReturn) + (finalStatus === 'won' ? parseFloat(finalBonusAmount) : 0)
        : 0;

      await db.transaction(async (tx) => {
        const [settled] = await tx.update(userBets)
          .set({
            status: finalStatus,
            actualReturn: actualReturn,
            bonusAmount: finalStatus === 'won' ? finalBonusAmount : '0.00',
            bonusPercent: finalStatus === 'won' ? finalBonusPercent : '0.00',
            settledAt: new Date()
          })
          .where(and(
            eq(userBets.id, betId),
            inArray(userBets.status, ['pending', 'accepted', 'in-play'])
          ))
          .returning({ id: userBets.id });

        if (!settled) return; // already settled — don't pay out twice

        await tx.insert(betStatusHistory).values({
          betId,
          fromStatus: betData.status,
          toStatus: finalStatus,
          reason: `Settled by result worker (return: ${actualReturn}${bonusNote})`
        });

        if (payout > 0) {
          const [locked] = await tx.select({ balance: users.balance })
            .from(users)
            .where(eq(users.id, betData.userId))
            .for('update');

          if (!locked) throw new Error(`User ${betData.userId} not found for payout`);

          const currentBalance = parseFloat(locked.balance ?? '0');
          const newBalance = currentBalance + payout;

          await tx.update(users)
            .set({ balance: newBalance.toFixed(2) })
            .where(eq(users.id, betData.userId));

          await tx.insert(balanceTransactions).values({
            userId: betData.userId,
            type: finalStatus === 'won' ? 'bet_won' : 'bet_refund',
            amount: payout.toFixed(2),
            balanceBefore: currentBalance.toFixed(2),
            balanceAfter: newBalance.toFixed(2),
            description: `${finalStatus === 'won' ? 'Bet win' : 'Bet refund'} payout`,
            relatedBetId: betId
          });
        }
      });

      console.log(`Bet ${betId} settled: ${finalStatus}, return: ${actualReturn}`);

    } catch (error) {
      console.error(`Error settling bet ${betId}:`, error);
    }
  }

  async updateMatchStatus(externalEventId: string, status: string) {
    try {
      await db.update(sportsEvents)
        .set({ status })
        .where(eq(sportsEvents.externalId, externalEventId));

      // Update bet selection statuses
      if (status === 'in_play') {
        const updated = await db.update(betSelections)
          .set({ status: 'in-play' })
          .where(and(
            eq(betSelections.externalEventId, externalEventId),
            eq(betSelections.status, 'pending')
          ))
          .returning({ betId: betSelections.betId });

        // Move the parent bets to in-play with an audit entry
        const betIds = Array.from(new Set(updated.map(u => u.betId)));
        if (betIds.length > 0) {
          const affected = await db.update(userBets)
            .set({ status: 'in-play' })
            .where(and(
              inArray(userBets.id, betIds),
              inArray(userBets.status, ['pending', 'accepted'])
            ))
            .returning({ id: userBets.id, status: userBets.status });

          for (const bet of affected) {
            await db.insert(betStatusHistory).values({
              betId: bet.id,
              fromStatus: 'accepted',
              toStatus: 'in-play',
              reason: `Event ${externalEventId} went in-play`
            });
          }
        }
      }

      console.log(`Updated match ${externalEventId} status to ${status}`);
    } catch (error) {
      console.error('Error updating match status:', error);
    }
  }

  async getUnprocessedEvents(): Promise<any[]> {
    return await db.select()
      .from(sportsEvents)
      .where(inArray(sportsEvents.status, ['finished']));
  }
}

export const betResultService = new BetResultService();