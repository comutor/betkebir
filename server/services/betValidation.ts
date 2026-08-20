import { sportmonkIngestionService } from "./sportmonkIngestionService";
import { canSettleOutcome } from "./marketSettlement";

export const ODDS_TOLERANCE = 0.05; // reject if price moved more than 5%
const FEED_FRESHNESS_MS = 3 * 60 * 1000;

export type SelectionValidation =
  | { ok: true; canonicalOdds: number; marketName?: string }
  | { ok: false; status: number; message: string; currentOdds?: { selection: string; price: number } };

/**
 * FAIL-CLOSED validation for one sports bet selection.
 *
 * Every sports selection MUST reference a provider event (externalEventId)
 * backed by a server-side odds snapshot from a fresh feed. Client odds are
 * never authoritative — the snapshot price is canonical for payout math.
 */
export async function validateSportsSelection(selection: {
  externalEventId?: string;
  marketType?: string;
  selection: string;
  odds: string | number;
}): Promise<SelectionValidation> {
  const submittedOdds = parseFloat(String(selection.odds));
  if (isNaN(submittedOdds) || submittedOdds < 1) {
    return { ok: false, status: 400, message: "Invalid odds in selection" };
  }

  // No provider reference — never accept client-supplied odds for real money.
  if (!selection.externalEventId) {
    return {
      ok: false,
      status: 400,
      message: "This match cannot be bet on right now. Please refresh and pick a listed match.",
    };
  }

  const snapshot = await sportmonkIngestionService.getLatestSnapshot(
    selection.externalEventId,
    selection.marketType || "1x2"
  );
  if (!snapshot) {
    return {
      ok: false,
      status: 400,
      message: "Odds for this match are not available right now. Please refresh and try again.",
    };
  }

  const feedLast = sportmonkIngestionService.lastSuccessfulFetch;
  const feedFresh = feedLast && Date.now() - feedLast.getTime() <= FEED_FRESHNESS_MS;
  if (!feedFresh) {
    return {
      ok: false,
      status: 503,
      message: "Live odds are temporarily unavailable. Please try again in a moment.",
    };
  }

  // Snapshots store side labels (home/draw/away) while the client submits
  // team names — translate before matching.
  const side = await sportmonkIngestionService.resolveSelectionSide(
    selection.externalEventId,
    selection.selection
  );
  const outcomes = snapshot.outcomes as { name: string; price: number }[];
  const current = outcomes.find(
    (o) => o.name === selection.selection || (side !== null && o.name === side)
  );
  if (!current) {
    return { ok: false, status: 400, message: "Invalid selection for this market" };
  }

  const drift = Math.abs(current.price - submittedOdds) / current.price;
  if (drift > ODDS_TOLERANCE) {
    return {
      ok: false,
      status: 409,
      message: "Odds have changed. Please review the new odds and try again.",
      currentOdds: { selection: selection.selection, price: current.price },
    };
  }

  // Server-authoritative market name (settlement parses lines from it —
  // never trust the client's copy).
  const marketName = await sportmonkIngestionService.getMarketName(
    selection.externalEventId,
    selection.marketType || "1x2"
  );

  // FAIL-CLOSED settleability gate: the DB now stores the FULL provider
  // market catalog (including families we cannot grade yet), so a snapshot
  // existing is no longer proof the market is placeable. Never accept a
  // selection our settlement engine cannot deterministically grade.
  if ((selection.marketType || "").startsWith("sm-")) {
    const teams = await sportmonkIngestionService.getEventTeams(
      selection.externalEventId
    );
    if (
      !teams ||
      !canSettleOutcome(
        marketName ?? "",
        current.name,
        teams.homeTeam,
        teams.awayTeam,
        selection.marketType
      )
    ) {
      return {
        ok: false,
        status: 400,
        message: "This market is not available for betting right now.",
      };
    }
  }

  return { ok: true, canonicalOdds: current.price, marketName: marketName ?? undefined };
}
