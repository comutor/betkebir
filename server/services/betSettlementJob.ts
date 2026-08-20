import { betResultService } from './betResultService';
import { db } from '../db';
import { sportsEvents } from '@shared/schema';
import { eq, inArray } from 'drizzle-orm';

export class BetSettlementJob {
  private isRunning = false;
  private intervalId: NodeJS.Timeout | null = null;

  constructor(private intervalMinutes = 5) {}

  start() {
    if (this.intervalId) {
      console.log('Bet settlement job already running');
      return;
    }

    console.log(`Starting bet settlement job (every ${this.intervalMinutes} minutes)`);
    this.intervalId = setInterval(() => {
      this.run();
    }, this.intervalMinutes * 60 * 1000);

    // Run immediately on start
    this.run();
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('Bet settlement job stopped');
    }
  }

  private async run() {
    if (this.isRunning) {
      console.log('Settlement job already running, skipping...');
      return;
    }

    this.isRunning = true;
    
    try {
      console.log('Running bet settlement job...');
      
      // Find all finished events that haven't been processed
      const finishedEvents = await db.select()
        .from(sportsEvents)
        .where(eq(sportsEvents.status, 'finished'));

      console.log(`Found ${finishedEvents.length} finished events to process`);

      for (const event of finishedEvents) {
        if (event.matchResults && (event.homeScore || event.homeScore === 0)) {
          await betResultService.processFinishedMatch(event.id, {
            homeScore: event.homeScore,
            awayScore: event.awayScore,
            status: 'finished',
            finalTime: event.finishedAt,
            ...event.matchResults
          });
        }
      }

      // Update match statuses based on external API data
      await this.updateMatchStatuses();

    } catch (error) {
      console.error('Error in bet settlement job:', error);
    } finally {
      this.isRunning = false;
    }
  }

  private async updateMatchStatuses() {
    // This method would typically check with odds API for match status updates
    // For now, we'll simulate some status changes for testing
    
    try {
      const inPlayEvents = await db.select()
        .from(sportsEvents)
        .where(inArray(sportsEvents.status, ['not_started', 'in_play']));

      for (const event of inPlayEvents) {
        // Check if match should be in play (started within last 2 hours)
        const now = new Date();
        const matchStart = new Date(event.startTime);
        const timeDiff = now.getTime() - matchStart.getTime();
        const hoursAgo = timeDiff / (1000 * 60 * 60);

        if (hoursAgo > 0 && hoursAgo < 2 && event.status === 'not_started') {
          // Mark as in play
          await betResultService.updateMatchStatus(event.externalId || '', 'in_play');
          console.log(`Updated event ${event.id} to in-play`);
        }

        // NOTE: simulated finishes (random final scores) were REMOVED.
        // With the SportMonks ingestion pipeline live, final scores and
        // matchResults come exclusively from the provider — fabricating
        // results here would risk paying out on invented scores. A match
        // stuck in_play long after kickoff now simply waits for the
        // provider (or manual review) instead of being auto-finished.
      }
    } catch (error) {
      console.error('Error updating match statuses:', error);
    }
  }

  // Manual trigger for testing
  async settleBet(betId: number) {
    console.log(`Manually settling bet ${betId}`);
    // This would typically be called after a specific match finishes
    // Implementation would depend on bet structure
  }

  // Force settlement of a specific match
  async forceSettleMatch(eventId: number, homeScore: number, awayScore: number) {
    console.log(`Force settling match ${eventId}: ${homeScore}-${awayScore}`);
    
    await betResultService.processFinishedMatch(eventId, {
      homeScore,
      awayScore,
      status: 'finished',
      finalTime: '90:00'
    });
  }
}

export const betSettlementJob = new BetSettlementJob();