import { storage } from "../storage";
import { getTransferStatus, getRequestToPayStatus, isMomoConfigured, isMomoCollectionConfigured } from "./momoService";

/**
 * Polls MTN MoMo for the outcome of every pending provider-backed
 * disbursement (withdrawals in pending_disbursement WITH a provider_ref):
 *  - SUCCESSFUL → completed (+ withdrawal_completed ledger entry)
 *  - FAILED     → failed, hold reversed (+ withdrawal_failed entry)
 *  - PENDING > 15 min → needs_review, hold reversed (+ withdrawal_reversed
 *    entry) and flagged for manual admin follow-up: a timeout is NOT a
 *    definitive failure — MTN may still pay out, so an admin must verify
 *    against MTN's records before trusting the refund.
 * Every poll result is logged for sandbox debugging.
 */

const POLL_INTERVAL_MS = 45_000;
const REVIEW_AFTER_MS = 15 * 60 * 1000;

let timer: NodeJS.Timeout | null = null;
let running = false;

// Deposits get a longer net than withdrawals: no customer money is held on
// our side while pending, and a premature "expired" could mean the customer
// paid without being credited. After 30 min unresolved → needs_review.
const DEPOSIT_REVIEW_AFTER_MS = 30 * 60 * 1000;

async function pollDepositsOnce(): Promise<void> {
  if (!isMomoCollectionConfigured()) return;
  const pending = await storage.getPendingProviderDeposits();
  for (const d of pending) {
    const elapsedMs = Date.now() - d.createdAt.getTime();
    try {
      const status = await getRequestToPayStatus(d.providerRef!);
      console.log(`[momo-poll:deposit] ref=${d.providerRef} status=${status} elapsed=${Math.round(elapsedMs / 1000)}s at=${new Date().toISOString()}`);
      if (status === "SUCCESSFUL") {
        await storage.settleProviderDeposit(d.id, "confirmed");
      } else if (status === "FAILED") {
        await storage.settleProviderDeposit(d.id, "failed");
      } else if (elapsedMs > DEPOSIT_REVIEW_AFTER_MS) {
        await storage.settleProviderDeposit(
          d.id,
          "needs_review",
          `MoMo request-to-pay ${d.providerRef} still PENDING after ${Math.round(elapsedMs / 60000)} min — customer may have paid; verify with MTN before resolving`,
        );
      }
    } catch (err) {
      console.error(`[momo-poll:deposit] ref=${d.providerRef} status check failed (elapsed=${Math.round(elapsedMs / 1000)}s):`, err);
      if (elapsedMs > DEPOSIT_REVIEW_AFTER_MS) {
        await storage.settleProviderDeposit(
          d.id,
          "needs_review",
          `MoMo deposit status checks failing for ${d.providerRef} after ${Math.round(elapsedMs / 60000)} min — customer may have paid; verify with MTN before resolving`,
        ).catch(() => {});
      }
    }
  }
}

export async function runMomoPollOnce(): Promise<void> {
  await pollDepositsOnce();
  if (!isMomoConfigured()) return;
  const pending = await storage.getPendingProviderWithdrawals();
  for (const w of pending) {
    const elapsedMs = Date.now() - w.createdAt.getTime();
    try {
      const status = await getTransferStatus(w.providerRef!);
      console.log(`[momo-poll] ref=${w.providerRef} status=${status} elapsed=${Math.round(elapsedMs / 1000)}s at=${new Date().toISOString()}`);

      if (status === "SUCCESSFUL") {
        await storage.settleProviderWithdrawal(w.id, "completed");
      } else if (status === "FAILED") {
        await storage.settleProviderWithdrawal(w.id, "failed");
      } else if (elapsedMs > REVIEW_AFTER_MS) {
        await storage.settleProviderWithdrawal(
          w.id,
          "needs_review",
          `MoMo transfer ${w.providerRef} still PENDING after ${Math.round(elapsedMs / 60000)} min — verify with MTN before trusting the refund`,
        );
        console.warn(`[momo-poll] ref=${w.providerRef} flagged needs_review after ${Math.round(elapsedMs / 60000)} min`);
      }
    } catch (err) {
      console.error(`[momo-poll] ref=${w.providerRef} status check failed (elapsed=${Math.round(elapsedMs / 1000)}s):`, err);
      // Leave the row pending; the 15-minute needs_review net still applies
      if (elapsedMs > REVIEW_AFTER_MS) {
        await storage.settleProviderWithdrawal(
          w.id,
          "needs_review",
          `MoMo status checks failing for ${w.providerRef} after ${Math.round(elapsedMs / 60000)} min — verify with MTN before trusting the refund`,
        ).catch(() => {});
      }
    }
  }
}

export function startMomoPollingJob(): void {
  if (!isMomoConfigured() && !isMomoCollectionConfigured()) {
    console.log("MoMo polling job not started — MTN MoMo credentials not configured");
    return;
  }
  console.log(`Starting MoMo polling job (disbursements=${isMomoConfigured()}, collections=${isMomoCollectionConfigured()}, every ${POLL_INTERVAL_MS / 1000}s)`);
  timer = setInterval(async () => {
    if (running) return; // don't overlap slow polls
    running = true;
    try { await runMomoPollOnce(); }
    catch (err) { console.error("MoMo polling job error:", err); }
    finally { running = false; }
  }, POLL_INTERVAL_MS);
}

export function stopMomoPollingJob(): void {
  if (timer) { clearInterval(timer); timer = null; }
}
