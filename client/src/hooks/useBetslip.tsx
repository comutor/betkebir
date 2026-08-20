import { useState, useCallback, useEffect, useRef } from 'react';
import { useLiveOdds } from './useLiveOdds';
import { toast } from './use-toast';

// BETTING RULE: ONE EVENT = ONE ACTIVE SELECTION — the pure rule lives in
// @shared/betslipRules (single source of truth, unit-tested). This hook applies
// it on every add and when loading persisted slips. All surfaces — home
// cards, hero, more-markets, live — add through addToBetslip below.
import {
  isSameBetslipEvent,
  normalizeOnePerEvent,
  applySelection,
  type BetslipEventRef,
} from '@shared/betslipRules';

export { isSameBetslipEvent, type BetslipEventRef };

export interface BetslipItem {
  id: string;
  eventName: string;
  selection: string;
  odds: string;
  externalEventId?: string; // provider event id — enables odds validation at placement
  marketType?: string; // e.g. '1x2'
  // Customer-facing label when the raw selection is ambiguous (e.g. "1 (-1.5)"
  // for handicaps). The raw `selection` stays the canonical outcome name used
  // for validation/settlement.
  displayLabel?: string;
  /** Market display name (e.g. "Clean Sheet Yes") — feeds formatBetSelection. */
  marketName?: string;
  stake: number;
  potentialReturn: number;
  homeTeam?: string;
  awayTeam?: string;
  league?: string;
  commenceTime?: string;
  isLive?: boolean;
  homeScore?: number;
  awayScore?: number;
  matchTime?: string;
  status?: 'upcoming' | 'live' | 'finished';
}

export function useBetslip() {
  const [items, setItems] = useState<BetslipItem[]>([]);
  const itemsRef = useRef<BetslipItem[]>([]);
  useEffect(() => { itemsRef.current = items; }, [items]);
  const [isOpen, setIsOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [liveMatchData, setLiveMatchData] = useState<any[]>([]);

  // Load betslip from localStorage on mount
  useEffect(() => {
    const savedBetslip = localStorage.getItem('betslip');
    if (savedBetslip) {
      try {
        const parsedItems = JSON.parse(savedBetslip);
        // Normalize old persisted state that may contain multiple
        // selections for the same event (pre-rule slips).
        setItems(Array.isArray(parsedItems) ? normalizeOnePerEvent(parsedItems) : []);
      } catch (error) {
        console.error('Error loading betslip from localStorage:', error);
      }
    }
  }, []);

  // Save betslip to localStorage whenever items change
  useEffect(() => {
    try {
      localStorage.setItem('betslip', JSON.stringify(items));
    } catch (error) {
      console.error('Error saving betslip to localStorage:', error);
    }
  }, [items]);

  // Live odds via WebSocket (with built-in polling fallback): keep betslip
  // selection prices current so placement isn't rejected for stale odds.
  useLiveOdds({
    enabled: items.length > 0,
    onUpdate: (update) => {
      setItems(prev => prev.map(item => {
        if (
          item.externalEventId === update.externalEventId &&
          (item.marketType || '1x2') === update.marketType
        ) {
          const outcome = update.outcomes.find(o => o.name === item.selection);
          if (outcome) {
            return {
              ...item,
              odds: outcome.price.toFixed(2),
              potentialReturn: item.stake * outcome.price,
            };
          }
        }
        return item;
      }));
    },
  });

  // Fetch live match data every 30 seconds for betslip updates
  useEffect(() => {
    const fetchLiveMatches = async () => {
      try {
        const response = await fetch('/api/live-matches');
        if (response.ok) {
          const liveMatches = await response.json();
          setLiveMatchData(liveMatches);
          
          // Update betslip items with live match information
          setItems(prev => prev.map(item => {
            const liveMatch = liveMatches.find((match: any) => 
              match.homeTeam === item.homeTeam && match.awayTeam === item.awayTeam
            );
            
            if (liveMatch) {
              return {
                ...item,
                isLive: true,
                homeScore: liveMatch.homeScore,
                awayScore: liveMatch.awayScore,
                matchTime: liveMatch.matchTime,
                status: 'live'
              };
            }
            
            return item;
          }));
        }
      } catch (error) {
        console.error('Error fetching live matches:', error);
      }
    };

    // Initial fetch
    fetchLiveMatches();
    
    // Set up polling interval
    const interval = setInterval(fetchLiveMatches, 30000);
    
    return () => clearInterval(interval);
  }, []);

  const addToBetslip = useCallback((item: Omit<BetslipItem, 'id' | 'stake' | 'potentialReturn'>) => {
    // Lightweight, non-blocking feedback when this pick replaces a different
    // selection for the same event (detected outside the pure updater).
    const preview = applySelection(itemsRef.current, {
      ...item,
      id: 'preview', stake: 0, potentialReturn: 0,
    } as BetslipItem);
    if (preview.action === 'replaced') {
      toast({ title: 'Selection updated', duration: 1500 });
    }

    setItems(prev => {
      const newItem: BetslipItem = {
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        stake: 100, // Default stake in SSP
        potentialReturn: 100 * parseFloat(item.odds),
        isLive: item.isLive || false,
        status: item.status || 'upcoming'
      };
      // ONE EVENT = ONE ACTIVE SELECTION: exact re-tap toggles off, another
      // market on the same event replaces, other events are untouched.
      return applySelection(prev, newItem).items;
    });
  }, []);

  const removeFromBetslip = useCallback((id: string) => {
    setItems(prev => prev.filter(item => item.id !== id));
  }, []);

  const updateStake = useCallback((id: string, stake: number) => {
    setItems(prev => prev.map(item => 
      item.id === id 
        ? { ...item, stake, potentialReturn: stake * parseFloat(item.odds) }
        : item
    ));
  }, []);

  const clearBetslip = useCallback(() => {
    setItems([]);
  }, []);

  const isInBetslip = useCallback((eventName: string, selection: string, marketType?: string, externalEventId?: string) => {
    return items.some(item =>
      isSameBetslipEvent(item, { eventName, externalEventId }) &&
      item.selection.trim() === selection.trim() &&
      (marketType === undefined || (item.marketType || '1x2') === marketType)
    );
  }, [items]);

  const hasSelectionForEvent = useCallback((ref: BetslipEventRef) => {
    return items.some(item => isSameBetslipEvent(item, ref));
  }, [items]);

  const getSelectionForEvent = useCallback((ref: BetslipEventRef) => {
    return items.find(item => isSameBetslipEvent(item, ref));
  }, [items]);

  const totalStake = items.reduce((sum, item) => sum + item.stake, 0);
  const totalPotentialReturn = items.reduce((sum, item) => sum + item.potentialReturn, 0);

  return {
    items,
    isOpen,
    setIsOpen,
    addToBetslip,
    removeFromBetslip,
    updateStake,
    clearBetslip,
    isInBetslip,
    hasSelectionForEvent,
    getSelectionForEvent,
    totalStake,
    totalPotentialReturn,
    count: items.length,
    refreshTrigger,
    liveMatchData
  };
}
