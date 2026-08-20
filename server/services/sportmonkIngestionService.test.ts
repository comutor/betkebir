import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '../db';
import { sportsEvents, bettingMarkets, oddsSnapshots } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { sportmonkIngestionService } from './sportmonkIngestionService';

/**
 * Integration test against the dev database: proves that a fixture served by
 * the store-backed listing is placeable — its game id resolves to a real odds
 * snapshot whose canonical prices match what was displayed, and the client's
 * team-name selection maps onto the snapshot's side labels.
 */
const EXT_ID = `test-${Date.now()}`;
let eventId: number;

beforeAll(async () => {
  const [event] = await db.insert(sportsEvents).values({
    externalId: EXT_ID,
    homeTeam: 'Test Silkeborg',
    awayTeam: 'Test Odense',
    sport: 'football',
    league: 'Superliga',
    status: 'not_started',
    startTime: new Date(Date.now() + 24 * 3600 * 1000),
  }).returning();
  eventId = event.id;

  await db.insert(bettingMarkets).values({
    eventId,
    marketType: '1x2',
    marketName: 'Match Winner',
    homeOdds: '2.65',
    drawOdds: '3.70',
    awayOdds: '2.48',
  });

  await db.insert(oddsSnapshots).values({
    eventId,
    externalEventId: EXT_ID,
    sport: 'football',
    marketType: '1x2',
    outcomes: [
      { name: 'away', price: 2.48 },
      { name: 'draw', price: 3.7 },
      { name: 'home', price: 2.65 },
    ],
    source: 'sportmonks',
  });
});

afterAll(async () => {
  await db.delete(oddsSnapshots).where(eq(oddsSnapshots.externalEventId, EXT_ID));
  await db.delete(bettingMarkets).where(eq(bettingMarkets.eventId, eventId));
  await db.delete(sportsEvents).where(eq(sportsEvents.id, eventId));
});

describe('ingestion-store backed fixtures are placeable', () => {
  it('lists the fixture with the snapshot-keyed id and real odds', async () => {
    const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
    const denmark = countries.find((c: any) => c.country === 'Denmark');
    expect(denmark).toBeTruthy();
    const game = denmark.games.find((g: any) => g.id === EXT_ID);
    expect(game).toBeTruthy();
    expect(game.home_team).toBe('Test Silkeborg');
    expect(game.bookmakers[0].markets[0].outcomes).toEqual([
      { name: 'Test Silkeborg', price: 2.65 },
      { name: 'Draw', price: 3.7 },
      { name: 'Test Odense', price: 2.48 },
    ]);
  });

  it('placement validation finds the snapshot by the displayed game id and matches the displayed price', async () => {
    const snapshot = await sportmonkIngestionService.getLatestSnapshot(EXT_ID, '1x2');
    expect(snapshot).toBeTruthy();

    // Client submits the team name; server maps it to the snapshot side label
    const side = await sportmonkIngestionService.resolveSelectionSide(EXT_ID, 'Test Silkeborg');
    expect(side).toBe('home');

    const outcomes = snapshot!.outcomes as { name: string; price: number }[];
    const current = outcomes.find(o => o.name === side);
    expect(current).toBeTruthy();
    // Canonical snapshot price equals the displayed price -> within tolerance, accepted
    expect(current!.price).toBe(2.65);

    const drawSide = await sportmonkIngestionService.resolveSelectionSide(EXT_ID, 'Draw');
    expect(drawSide).toBe('draw');
    const awaySide = await sportmonkIngestionService.resolveSelectionSide(EXT_ID, 'Test Odense');
    expect(awaySide).toBe('away');

    // Unknown selection is rejected
    const bogus = await sportmonkIngestionService.resolveSelectionSide(EXT_ID, 'Arsenal');
    expect(bogus).toBeNull();
  });

  it('More Markets endpoint serves only snapshot-backed markets for the event', async () => {
    // Known event: only the real 1x2 market, with placement-acceptable ids/names
    const details = await sportmonkIngestionService.getEventMarkets(EXT_ID);
    expect(details).toBeTruthy();
    expect(details!.event.externalEventId).toBe(EXT_ID);
    expect(details!.markets).toHaveLength(1);
    const market = details!.markets[0];
    expect(market.marketType).toBe('1x2');
    // Every offered outcome must be accepted by placement validation
    const snapshot = await sportmonkIngestionService.getLatestSnapshot(EXT_ID, market.marketType);
    expect(snapshot).toBeTruthy();
    for (const outcome of market.outcomes) {
      const side = await sportmonkIngestionService.resolveSelectionSide(EXT_ID, outcome.name);
      expect(side).not.toBeNull();
      const snap = (snapshot!.outcomes as { name: string; price: number }[]).find(o => o.name === side);
      expect(snap).toBeTruthy();
      expect(snap!.price).toBe(outcome.price);
    }
    // Unknown event: no markets at all — nothing fabricated
    expect(await sportmonkIngestionService.getEventMarkets('nope')).toBeNull();
  });

  it('polling fallback (recent snapshots) carries the same provider event ids and prices the pipeline ingested', async () => {
    const recent = await sportmonkIngestionService.getRecentSnapshots();
    const mine = recent.find(s => s.externalEventId === EXT_ID && s.marketType === '1x2');
    expect(mine).toBeTruthy();
    // Identical to the snapshot placement validates against
    const latest = await sportmonkIngestionService.getLatestSnapshot(EXT_ID, '1x2');
    expect(mine!.id).toBe(latest!.id);
    expect(mine!.outcomes).toEqual(latest!.outcomes);
  });

  it('live-card selections are placeable: the live listing id, stripped of its live- prefix, validates at displayed odds', async () => {
    const LIVE_EXT = `${EXT_ID}-live`;
    const [liveEvent] = await db.insert(sportsEvents).values({
      externalId: LIVE_EXT,
      homeTeam: 'Test Hearts',
      awayTeam: 'Test Hibs',
      sport: 'football',
      league: 'Premiership',
      status: 'in_play',
      homeScore: 1,
      awayScore: 0,
      currentTime: "37'",
      startTime: new Date(Date.now() - 40 * 60 * 1000),
    }).returning();
    try {
      await db.insert(bettingMarkets).values({
        eventId: liveEvent.id,
        marketType: '1x2',
        marketName: 'Match Winner',
        homeOdds: '1.85',
        drawOdds: '3.40',
        awayOdds: '4.20',
      });
      await db.insert(oddsSnapshots).values({
        eventId: liveEvent.id,
        externalEventId: LIVE_EXT,
        sport: 'football',
        marketType: '1x2',
        outcomes: [
          { name: 'home', price: 1.85 },
          { name: 'draw', price: 3.4 },
          { name: 'away', price: 4.2 },
        ],
        source: 'sportmonks',
      });

      // /api/live-events lists it with a display id of live-<provider id>
      const live = await sportmonkIngestionService.getLiveEvents();
      const mine = live.find((e: any) => e.id === `live-${LIVE_EXT}`);
      expect(mine).toBeTruthy();
      expect(mine!.odds.home).toBe(1.85);

      // The client strips the live- prefix before betslip insertion
      // (LiveSection passes externalId to the card); the stripped id must
      // resolve to the snapshot placement validates against, at the same price
      const externalId = mine!.id.replace(/^live-/, '');
      expect(externalId).toBe(LIVE_EXT);
      const snapshot = await sportmonkIngestionService.getLatestSnapshot(externalId, '1x2');
      expect(snapshot).toBeTruthy();
      const side = await sportmonkIngestionService.resolveSelectionSide(externalId, 'Test Hearts');
      expect(side).toBe('home');
      const price = (snapshot!.outcomes as { name: string; price: number }[]).find(o => o.name === side)!.price;
      expect(price).toBe(mine!.odds.home);

      // The unstripped display id must NOT validate — fail closed
      expect(await sportmonkIngestionService.getLatestSnapshot(mine!.id, '1x2')).toBeNull();
    } finally {
      await db.delete(oddsSnapshots).where(eq(oddsSnapshots.externalEventId, LIVE_EXT));
      await db.delete(bettingMarkets).where(eq(bettingMarkets.eventId, liveEvent.id));
      await db.delete(sportsEvents).where(eq(sportsEvents.id, liveEvent.id));
    }
  });

  it('returns null snapshot for unknown events (fail closed)', async () => {
    const missing = await sportmonkIngestionService.getLatestSnapshot('does-not-exist', '1x2');
    expect(missing).toBeNull();
  });
});
