import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '../db';
import { sportsEvents, bettingMarkets, oddsSnapshots } from '@shared/schema';
import { eq } from 'drizzle-orm';
import { validateSportsSelection } from './betValidation';
import { sportmonkIngestionService } from './sportmonkIngestionService';

/**
 * Fail-closed placement validation:
 *  - selections without a provider event reference are rejected
 *  - selections referencing unknown events are rejected
 *  - selections on a listed fixture are accepted with the canonical price
 */
const EXT_ID = `valtest-${Date.now()}`;
let eventId: number;

beforeAll(async () => {
  const [event] = await db.insert(sportsEvents).values({
    externalId: EXT_ID,
    homeTeam: 'Val Home FC',
    awayTeam: 'Val Away FC',
    sport: 'football',
    league: 'Superliga',
    status: 'not_started',
    startTime: new Date(Date.now() + 24 * 3600 * 1000),
  }).returning();
  eventId = event.id;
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
  // Simulate a fresh feed
  (sportmonkIngestionService as any).lastSuccessfulFetch = new Date();
});

afterAll(async () => {
  await db.delete(oddsSnapshots).where(eq(oddsSnapshots.externalEventId, EXT_ID));
  await db.delete(sportsEvents).where(eq(sportsEvents.id, eventId));
});

describe('validateSportsSelection (fail closed)', () => {
  it('rejects a selection without externalEventId — client odds never accepted', async () => {
    const r = await validateSportsSelection({ selection: 'Arsenal', odds: '2.45' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(400);
  });

  it('rejects a selection referencing an unknown event', async () => {
    const r = await validateSportsSelection({
      externalEventId: 'no-such-event',
      selection: 'Val Home FC',
      odds: '2.65',
    });
    expect(r.ok).toBe(false);
  });

  it('accepts a listed fixture selection and returns the canonical snapshot price', async () => {
    const r = await validateSportsSelection({
      externalEventId: EXT_ID,
      selection: 'Val Home FC',
      odds: '2.65',
    });
    expect(r).toEqual({ ok: true, canonicalOdds: 2.65 });
  });

  it('accepts Draw and away-team selections via side mapping', async () => {
    const draw = await validateSportsSelection({ externalEventId: EXT_ID, selection: 'Draw', odds: '3.70' });
    expect(draw).toEqual({ ok: true, canonicalOdds: 3.7 });
    const away = await validateSportsSelection({ externalEventId: EXT_ID, selection: 'Val Away FC', odds: '2.48' });
    expect(away).toEqual({ ok: true, canonicalOdds: 2.48 });
  });

  it('rejects when submitted odds drift beyond tolerance', async () => {
    const r = await validateSportsSelection({
      externalEventId: EXT_ID,
      selection: 'Val Home FC',
      odds: '3.50',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(409);
  });

  it('every event/outcome served by the public catalog is placeable at its displayed odds', async () => {
    // Every public bettable listing route is a pure projection of
    // getUpcomingEventsByCountry: /api/football/countries,
    // /api/events/by-date, /api/top-leagues/football,
    // /api/featured-matches, and /api/league/:leagueKey/matches. Each drops
    // games without complete provider odds and carries the provider event id,
    // so proving the catalog placeable proves all of them.
    const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
    for (const country of countries) {
      for (const game of country.games) {
        // Skip synthetic fixtures inserted by concurrently-running test files
        // (real SportMonks ids are numeric); they may be cleaned up mid-run.
        if (!/^\d+$/.test(game.id)) continue;
        expect(game.id).toBeTruthy(); // provider event reference always present
        const outcomes = game.bookmakers[0].markets[0].outcomes as { name: string; price: number }[];
        expect(outcomes).toHaveLength(3);
        for (const outcome of outcomes) {
          const r = await validateSportsSelection({
            externalEventId: game.id,
            marketType: '1x2',
            selection: outcome.name,
            odds: String(outcome.price),
          });
          expect(r, `${game.id} ${outcome.name}`).toEqual({
            ok: true,
            canonicalOdds: outcome.price,
            marketName: 'Match Winner',
          });
        }
      }
    }
  });

  it('rejects a selection name that is not part of the market', async () => {
    const r = await validateSportsSelection({
      externalEventId: EXT_ID,
      selection: 'Some Other Team',
      odds: '2.00',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(400);
  });
});
