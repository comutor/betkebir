import { EventEmitter } from "events";
import { db } from "../db";
import { oddsSnapshots, sportsEvents } from "@shared/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { oddsApiService, type Event as OddsEvent } from "./oddsApi";

/**
 * Odds ingestion service.
 *
 * The upstream provider (The Odds API) is REST-only, so instead of a provider
 * WebSocket we poll on an interval, normalize each odds update into versioned
 * `odds_snapshots` rows, and publish changes on an in-process pub/sub channel
 * (Node EventEmitter — this deployment has no Redis; the emitter plays the
 * same role for the single-process server). routes.ts bridges the channel to
 * connected browsers over our own WebSocket at /ws/odds.
 *
 * A new snapshot row is appended only when prices actually changed, so the
 * table stays a compact version history rather than a duplicate log.
 */

export interface NormalizedOdds {
  externalEventId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketType: string; // '1x2' (h2h normalized)
  outcomes: { name: string; price: number }[]; // name: 'home' | 'draw' | 'away'
  snapshotId?: number;
  createdAt?: string;
}

const POLL_SPORT_KEYS = [
  "soccer_epl",
  "soccer_spain_la_liga",
  "soccer_germany_bundesliga",
  "soccer_italy_serie_a",
  "soccer_france_ligue_one",
];

const POLL_INTERVAL_MS = 60 * 1000;

class OddsIngestionService extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  // Cache of last published prices per event+market to skip no-op snapshots
  private lastPrices = new Map<string, string>();

  start() {
    if (this.timer) return;
    // First poll shortly after boot, then on an interval
    setTimeout(() => this.pollOnce(), 5_000);
    this.timer = setInterval(() => this.pollOnce(), POLL_INTERVAL_MS);
    console.log("[odds-ingestion] started, polling every", POLL_INTERVAL_MS / 1000, "s");
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async pollOnce() {
    if (this.running) return; // don't overlap slow polls
    this.running = true;
    try {
      for (const sportKey of POLL_SPORT_KEYS) {
        try {
          const events = await oddsApiService.getOdds(sportKey);
          if (!Array.isArray(events)) continue;
          for (const event of events) {
            await this.ingestEvent(sportKey, event);
          }
        } catch (err) {
          console.error(`[odds-ingestion] poll failed for ${sportKey}:`, err);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Normalize one provider event's h2h market and persist if changed. */
  private async ingestEvent(sportKey: string, event: OddsEvent) {
    const bookmaker = event.bookmakers?.[0];
    const h2h = bookmaker?.markets?.find((m) => m.key === "h2h");
    if (!h2h || !h2h.outcomes?.length) return;

    // Normalize outcome names to home/draw/away
    const outcomes = h2h.outcomes
      .map((o) => {
        let name: string;
        if (o.name === event.home_team) name = "home";
        else if (o.name === event.away_team) name = "away";
        else name = "draw";
        return { name, price: o.price };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const fingerprint = outcomes.map((o) => `${o.name}:${o.price}`).join("|");
    const cacheKey = `${event.id}:1x2`;
    if (this.lastPrices.get(cacheKey) === fingerprint) return; // unchanged

    // Link to internal event row if one exists
    let internalEventId: number | null = null;
    try {
      const [row] = await db
        .select({ id: sportsEvents.id })
        .from(sportsEvents)
        .where(eq(sportsEvents.externalId, event.id))
        .limit(1);
      internalEventId = row?.id ?? null;
    } catch {
      /* linking is best-effort */
    }

    const [snapshot] = await db
      .insert(oddsSnapshots)
      .values({
        eventId: internalEventId,
        externalEventId: event.id,
        sport: sportKey,
        marketType: "1x2",
        outcomes,
        source: "odds-api",
      })
      .returning();

    this.lastPrices.set(cacheKey, fingerprint);

    const update: NormalizedOdds = {
      externalEventId: event.id,
      sport: sportKey,
      league: event.sport_title,
      homeTeam: event.home_team,
      awayTeam: event.away_team,
      commenceTime: event.commence_time,
      marketType: "1x2",
      outcomes,
      snapshotId: snapshot.id,
      createdAt: snapshot.createdAt?.toISOString(),
    };

    // In-process pub/sub channel (Redis stand-in)
    this.emit("oddsUpdate", update);
  }

  /** Latest snapshot for an event+market, used to validate bets at placement. */
  async getLatestSnapshot(externalEventId: string, marketType: string) {
    const [snapshot] = await db
      .select()
      .from(oddsSnapshots)
      .where(
        and(
          eq(oddsSnapshots.externalEventId, externalEventId),
          eq(oddsSnapshots.marketType, marketType)
        )
      )
      .orderBy(desc(oddsSnapshots.createdAt))
      .limit(1);
    return snapshot ?? null;
  }

  /**
   * Latest snapshot per event+market from the recent window — polling
   * fallback data for clients without a live WebSocket connection.
   */
  async getRecentSnapshots(windowMs = 15 * 60 * 1000) {
    const since = new Date(Date.now() - windowMs);
    const rows = await db
      .select()
      .from(oddsSnapshots)
      .where(gte(oddsSnapshots.createdAt, since))
      .orderBy(desc(oddsSnapshots.createdAt))
      .limit(500);

    // Keep only the newest row per event+market
    const latest = new Map<string, typeof rows[number]>();
    for (const row of rows) {
      const key = `${row.externalEventId}:${row.marketType}`;
      if (!latest.has(key)) latest.set(key, row);
    }
    return Array.from(latest.values());
  }
}

export const oddsIngestionService = new OddsIngestionService();
