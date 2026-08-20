import { db } from "../db";
import { bonusTiers } from "@shared/schema";
import { and, eq, lte, gte } from "drizzle-orm";

/**
 * ACCA/Multi-bet Win Bonus — a tiered percentage that scales with the number
 * of qualifying selections in an accumulator, applied on top of NET winnings.
 *
 * All authoritative math lives here, server-side. The client only displays
 * what the server returns (via /api/user/bets/bonus-quote and the persisted
 * bet fields) so users can't manipulate the bonus client-side.
 *
 * Money math is done in integer cents to avoid float drift between the
 * betslip preview and what gets persisted at placement.
 */

export interface QualifyingLegsResult {
  legs: { selection: string; odds: string }[];
  count: number;
  minQualifyingOdds: number;
}

export interface WinBonusResult {
  qualifyingLegCount: number;
  bonusPercent: number; // e.g. 10 => 10%
  bonusAmount: string; // decimal string, e.g. "12.50"
  minQualifyingOdds: number;
  minLegs: number; // smallest leg count that earns any bonus for this country
}

// currency → country code used by bonus_tiers
export function countryCodeForCurrency(currency: string): string {
  return currency === "UGX" ? "UG" : "SS";
}

const DEFAULT_MIN_QUALIFYING_ODDS = "1.20";

// Seeded tier structure (same shape for both countries for now; edit rows in
// bonus_tiers to differentiate). bonus_percent applies to net winnings.
const SEED_TIERS: { minLegs: number; maxLegs: number; bonusPercent: string }[] = [
  { minLegs: 3, maxLegs: 3, bonusPercent: "5.00" },
  { minLegs: 4, maxLegs: 4, bonusPercent: "10.00" },
  { minLegs: 5, maxLegs: 5, bonusPercent: "15.00" },
  { minLegs: 6, maxLegs: 6, bonusPercent: "20.00" },
  { minLegs: 7, maxLegs: 7, bonusPercent: "25.00" },
  { minLegs: 8, maxLegs: 8, bonusPercent: "30.00" },
  { minLegs: 9, maxLegs: 9, bonusPercent: "35.00" },
  { minLegs: 10, maxLegs: 14, bonusPercent: "40.00" },
  { minLegs: 15, maxLegs: 19, bonusPercent: "50.00" },
  { minLegs: 20, maxLegs: 29, bonusPercent: "75.00" },
  { minLegs: 30, maxLegs: 99, bonusPercent: "100.00" },
];

class WinBonusService {
  private seeded = false;

  /** Seed bonus_tiers for SS and UG if the table is empty. */
  async ensureSeeded() {
    if (this.seeded) return;
    const existing = await db.select({ id: bonusTiers.id }).from(bonusTiers).limit(1);
    if (existing.length === 0) {
      const rows = ["SS", "UG"].flatMap((countryCode) =>
        SEED_TIERS.map((t) => ({
          countryCode,
          minLegs: t.minLegs,
          maxLegs: t.maxLegs,
          bonusPercent: t.bonusPercent,
          minQualifyingOdds: DEFAULT_MIN_QUALIFYING_ODDS,
        }))
      );
      await db.insert(bonusTiers).values(rows);
      console.log(`[win-bonus] seeded ${rows.length} bonus tiers`);
    }
    this.seeded = true;
  }

  /** Country's minimum qualifying odds threshold (from any tier row). */
  private async getMinQualifyingOdds(countryCode: string): Promise<number> {
    await this.ensureSeeded();
    const [row] = await db
      .select({ minQualifyingOdds: bonusTiers.minQualifyingOdds })
      .from(bonusTiers)
      .where(eq(bonusTiers.countryCode, countryCode))
      .limit(1);
    return row ? parseFloat(row.minQualifyingOdds) : parseFloat(DEFAULT_MIN_QUALIFYING_ODDS);
  }

  /**
   * Filters out selections whose odds are below the country's
   * min_qualifying_odds threshold. Returns the filtered list plus count.
   */
  async getQualifyingLegs(
    selections: { selection: string; odds: string }[],
    countryCode: string
  ): Promise<QualifyingLegsResult> {
    const minQualifyingOdds = await this.getMinQualifyingOdds(countryCode);
    const legs = selections.filter((s) => {
      const odds = parseFloat(s.odds);
      return Number.isFinite(odds) && odds >= minQualifyingOdds;
    });
    return { legs, count: legs.length, minQualifyingOdds };
  }

  /** Tier lookup for a qualifying leg count, or null when below minimum. */
  async getTier(countryCode: string, qualifyingLegCount: number) {
    await this.ensureSeeded();
    const [tier] = await db
      .select()
      .from(bonusTiers)
      .where(
        and(
          eq(bonusTiers.countryCode, countryCode),
          lte(bonusTiers.minLegs, qualifyingLegCount),
          gte(bonusTiers.maxLegs, qualifyingLegCount)
        )
      )
      .limit(1);
    return tier ?? null;
  }

  /**
   * calculateWinBonus: looks up the tier for qualifyingLegCount, computes
   * netWinnings = stake * totalOdds - stake, and returns
   * bonusAmount = netWinnings * tierPercent. Returns 0 below the minimum
   * leg count. Integer-cent math throughout.
   */
  async calculateWinBonus(
    stake: number,
    totalOdds: number,
    qualifyingLegCount: number,
    countryCode: string
  ): Promise<WinBonusResult> {
    const minQualifyingOdds = await this.getMinQualifyingOdds(countryCode);
    const [minTierRow] = await db
      .select({ minLegs: bonusTiers.minLegs })
      .from(bonusTiers)
      .where(eq(bonusTiers.countryCode, countryCode))
      .orderBy(bonusTiers.minLegs)
      .limit(1);
    const minLegs = minTierRow?.minLegs ?? 3;

    const tier = await this.getTier(countryCode, qualifyingLegCount);
    if (!tier || !Number.isFinite(stake) || stake <= 0 || totalOdds <= 1) {
      return { qualifyingLegCount, bonusPercent: 0, bonusAmount: "0.00", minQualifyingOdds, minLegs };
    }

    // Integer cents to avoid float drift between preview and persistence
    const stakeCents = Math.round(stake * 100);
    const grossCents = Math.round(stakeCents * totalOdds);
    const netWinningsCents = grossCents - stakeCents;
    if (netWinningsCents <= 0) {
      return { qualifyingLegCount, bonusPercent: 0, bonusAmount: "0.00", minQualifyingOdds, minLegs };
    }

    const percent = parseFloat(tier.bonusPercent);
    const bonusCents = Math.round((netWinningsCents * percent) / 100);

    return {
      qualifyingLegCount,
      bonusPercent: percent,
      bonusAmount: (bonusCents / 100).toFixed(2),
      minQualifyingOdds,
      minLegs,
    };
  }

  /**
   * Convenience: full quote from raw selections. Used by both the betslip
   * preview endpoint and bet placement so they can never disagree.
   */
  async quote(
    selections: { selection: string; odds: string }[],
    stake: number,
    currency: string
  ): Promise<WinBonusResult> {
    const countryCode = countryCodeForCurrency(currency);
    const { count } = await this.getQualifyingLegs(selections, countryCode);
    const totalOdds = selections.reduce((acc, s) => acc * (parseFloat(s.odds) || 1), 1);
    return this.calculateWinBonus(stake, totalOdds, count, countryCode);
  }
}

export const winBonusService = new WinBonusService();
