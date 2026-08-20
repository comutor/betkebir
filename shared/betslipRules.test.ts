import { describe, it, expect } from 'vitest';
import {
  applySelection,
  normalizeOnePerEvent,
  hasDuplicateEventSelections,
  isSameBetslipEvent,
  type BetslipSelectionLike,
} from './betslipRules';

// ONE EVENT = ONE ACTIVE SELECTION — the core betting rule.
// Test names follow the required acceptance test cases 1–9.

type Item = BetslipSelectionLike & { odds?: string };

const VIBORG_AGF = { eventName: 'Viborg FF vs AGF', externalEventId: 'ev-100' };
const BARCA_REAL = { eventName: 'Barcelona vs Real Madrid', externalEventId: 'ev-200' };

const agf: Item = { ...VIBORG_AGF, selection: 'AGF', marketType: '1x2', odds: '3.30' };
const drawAway: Item = { ...VIBORG_AGF, selection: 'Draw/Away', marketType: 'double_chance', odds: '1.77' };
const over05: Item = { ...VIBORG_AGF, selection: 'Over 0.5', marketType: 'totals', odds: '1.03' };
const barca: Item = { ...BARCA_REAL, selection: 'Barcelona', marketType: '1x2', odds: '2.10' };

const add = (prev: Item[], item: Item) => applySelection(prev, item).items;

describe('Test 1 — one selection', () => {
  it('selecting AGF yields exactly 1 selection', () => {
    const slip = add([], agf);
    expect(slip).toHaveLength(1);
    expect(slip[0].selection).toBe('AGF');
  });
});

describe('Test 2 — second market, same event replaces', () => {
  it('AGF then Over 0.5 leaves only Over 0.5', () => {
    const slip = add(add([], agf), over05);
    expect(slip).toHaveLength(1);
    expect(slip[0].selection).toBe('Over 0.5');
  });

  it('reports the action as a replacement (drives UI feedback)', () => {
    expect(applySelection([agf], over05).action).toBe('replaced');
  });
});

describe('Test 3 — three markets from the same event', () => {
  it('AGF → Draw/Away → Over 0.5 leaves only Over 0.5', () => {
    const slip = add(add(add([], agf), drawAway), over05);
    expect(slip).toHaveLength(1);
    expect(slip[0].selection).toBe('Over 0.5');
  });
});

describe('Test 4 — different events coexist', () => {
  it('AGF + Barcelona = 2 selections', () => {
    const slip = add(add([], agf), barca);
    expect(slip).toHaveLength(2);
  });
});

describe('Test 5 — replacing one event never touches others', () => {
  it('replacing the Viborg pick keeps Barcelona intact', () => {
    const slip = add(add(add([], agf), barca), over05);
    expect(slip).toHaveLength(2);
    expect(slip.map(s => s.selection).sort()).toEqual(['Barcelona', 'Over 0.5']);
  });
});

describe('Test 6 — rapid taps across markets of one event', () => {
  it('any sequence of taps ends with exactly one selection for the event', () => {
    let slip: Item[] = [];
    for (const tap of [agf, over05, drawAway, agf, over05, drawAway, agf]) {
      slip = add(slip, tap);
    }
    expect(slip).toHaveLength(1);
    expect(slip[0].selection).toBe('AGF'); // last tap wins
  });

  it('re-tapping the exact same selection toggles it off', () => {
    const once = add([], agf);
    const twice = add(once, agf);
    expect(twice).toHaveLength(0);
    expect(applySelection(once, agf).action).toBe('removed');
  });
});

describe('Tests 7 & 8 — persisted slips are normalized on load', () => {
  it('an old saved slip with 4 picks from one game loads as 1 pick (last wins)', () => {
    const corrupted = [drawAway, agf, { ...VIBORG_AGF, selection: '1', marketType: 'dnb' }, over05];
    const loaded = normalizeOnePerEvent(corrupted);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].selection).toBe('Over 0.5');
  });

  it('a valid multi-event slip survives reload unchanged', () => {
    expect(normalizeOnePerEvent([agf, barca])).toEqual([agf, barca]);
  });
});

describe('Test 9 — submission guard rejects corrupted lists', () => {
  it('flags two selections sharing an eventId', () => {
    expect(hasDuplicateEventSelections([agf, over05])).toBe(true);
  });

  it('flags mixed identity: one item with the provider id, one legacy item with only the name', () => {
    const legacy = { eventName: 'Viborg FF vs AGF', selection: 'Over 0.5' };
    expect(hasDuplicateEventSelections([agf, legacy])).toBe(true);
  });

  it('accepts one selection per event', () => {
    expect(hasDuplicateEventSelections([agf, barca])).toBe(false);
  });
});

describe('event identity', () => {
  it('same teams, different fixture ids = different events (rematches allowed)', () => {
    const leg1 = { eventName: 'Viborg FF vs AGF', externalEventId: 'ev-100' };
    const leg2 = { eventName: 'Viborg FF vs AGF', externalEventId: 'ev-999' };
    expect(isSameBetslipEvent(leg1, leg2)).toBe(false);
    expect(hasDuplicateEventSelections([leg1, leg2])).toBe(false);
  });

  it('never uses team names when both sides carry provider ids', () => {
    const a = { eventName: 'renamed display string', externalEventId: 'ev-100' };
    expect(isSameBetslipEvent(a, VIBORG_AGF)).toBe(true);
  });
});
