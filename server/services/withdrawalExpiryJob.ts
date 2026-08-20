import { storage } from '../storage';

/**
 * Expires unused shop withdrawal codes (5-minute window) and returns the
 * held money to the customer's balance. Runs every 30 seconds so expiry
 * happens promptly relative to the short code window.
 */
export class WithdrawalExpiryJob {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(private intervalMs = 30 * 1000) {}

  start() {
    if (this.intervalId) return;
    console.log(`Starting withdrawal expiry job (every ${this.intervalMs / 1000}s)`);
    this.intervalId = setInterval(() => this.run(), this.intervalMs);
    this.run();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private async run() {
    if (this.isRunning) return;
    this.isRunning = true;
    try {
      const expired = await storage.expirePendingWithdrawals();
      if (expired > 0) {
        console.log(`Withdrawal expiry job: expired ${expired} code(s), money returned to balance`);
      }
      // Safety net for abandoned mobile-money holds (client never confirmed,
      // or a future provider never called back): bounded auto-reversal.
      const reversed = await storage.reverseStaleMobileMoneyWithdrawals();
      if (reversed > 0) {
        console.log(`Withdrawal expiry job: reversed ${reversed} stale mobile money hold(s)`);
      }
    } catch (err) {
      console.error('Withdrawal expiry job error:', err);
    } finally {
      this.isRunning = false;
    }
  }
}

export const withdrawalExpiryJob = new WithdrawalExpiryJob();
