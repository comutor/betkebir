// ============================================================================
// BETTING RULE: ONE EVENT = ONE ACTIVE SELECTION
//
// A bet may contain at most one selection per event, regardless of market.
// Selecting another market/outcome from the same event REPLACES the
// currently active selection for that event. Events are identified by the
// provider's externalEventId (never by team-name strings, which are only a
// legacy fallback for items with no provider id).
//
// This module is the single, pure implementation of that rule. The betslip
// hook applies it on every add and when loading persisted slips; the server
// mirrors the same identity model when validating submissions.
// ============================================================================

export interface BetslipEventRef {
  eventName: string;
  externalEventId?: string;
}

export interface BetslipSelectionLike extends BetslipEventRef {
  selection: string;
  marketType?: string;
}

// Event identity: the provider event id is canonical. When BOTH sides carry
// an id, only the ids decide (same teams can meet twice — different ids =
// different fixtures). When either side lacks an id (legacy/virtual items),
// fall back to the trimmed event name so mixed id/no-id representations of
// the same match are still recognized as one event.
export function isSameBetslipEvent(a: BetslipEventRef, b: BetslipEventRef): boolean {
  if (a.externalEventId && b.externalEventId) {
    return String(a.externalEventId) === String(b.externalEventId);
  }
  return a.eventName.trim() === b.eventName.trim();
}

// Keeps the LAST selection for each event (used to clean persisted slips
// that predate the rule).
export function normalizeOnePerEvent<T extends BetslipEventRef>(items: T[]): T[] {
  const result: T[] = [];
  for (const item of items) {
    const dupIndex = result.findIndex(existing => isSameBetslipEvent(existing, item));
    if (dupIndex !== -1) result.splice(dupIndex, 1); // later entry wins
    result.push(item);
  }
  return result;
}

export function isSameSelection(a: BetslipSelectionLike, b: BetslipSelectionLike): boolean {
  return (
    isSameBetslipEvent(a, b) &&
    a.selection.trim() === b.selection.trim() &&
    (a.marketType || '1x2') === (b.marketType || '1x2')
  );
}

// Applies one tap atomically to the previous slip:
//  - exact same selection again → toggle it off
//  - different selection for the same event → replace it
//  - new event → append
// Returns the previous items untouched for other events.
export function applySelection<T extends BetslipSelectionLike>(
  prev: T[],
  item: T,
): { items: T[]; action: 'added' | 'replaced' | 'removed' } {
  const existingIndex = prev.findIndex(existing => isSameSelection(existing, item));
  if (existingIndex !== -1) {
    return { items: prev.filter((_, index) => index !== existingIndex), action: 'removed' };
  }
  const filtered = prev.filter(existing => !isSameBetslipEvent(existing, item));
  return {
    items: [...filtered, item],
    action: filtered.length < prev.length ? 'replaced' : 'added',
  };
}

// Safety net used before submission (client) — true when the list violates
// the one-selection-per-event rule.
export function hasDuplicateEventSelections(items: BetslipEventRef[]): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (isSameBetslipEvent(items[i], items[j])) return true;
    }
  }
  return false;
}
