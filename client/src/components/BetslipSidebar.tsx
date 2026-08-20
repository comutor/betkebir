import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { usePlaceBet, type BetData } from '@/hooks/useBets';
import { hasDuplicateEventSelections } from '@shared/betslipRules';
import { formatBetSelection } from '@/lib/formatBetSelection';
import { useQuery } from '@tanstack/react-query';
import { X, Trash2, Clock, Play, Target, Receipt } from 'lucide-react';

export interface BetslipItem {
  id: string;
  eventName: string;
  selection: string;
  odds: string;
  externalEventId?: string;
  marketType?: string;
  displayLabel?: string;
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

interface BetslipSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  items: BetslipItem[];
  onRemoveItem: (id: string) => void;
  onUpdateStake: (id: string, stake: number) => void;
  onClearBetslip: () => void;
  totalStake: number;
  totalPotentialReturn: number;
  isLoggedIn: boolean;
  userBalance: number;
  onLoginClick: () => void;
  onDepositClick: () => void;
  onPlaceBet: (betData: any) => void;
  userCountry?: string;
}

export function BetslipSidebar({
  isOpen,
  onClose,
  items,
  onRemoveItem,
  onUpdateStake,
  onClearBetslip,
  totalStake,
  totalPotentialReturn,
  isLoggedIn,
  userBalance,
  onLoginClick,
  onDepositClick,
  onPlaceBet,
  userCountry
}: BetslipSidebarProps) {
  const { toast } = useToast();
  const placeBetMutation = usePlaceBet();

  // Get current user data for balance validation
  const { data: currentUser } = useQuery({
    queryKey: ['/api/auth/me'],
    enabled: isLoggedIn,
  });

  // Query for live match updates
  const { data: liveMatches } = useQuery({
    queryKey: ['/api/live-matches'],
    queryFn: async () => {
      const response = await fetch('/api/live-matches');
      if (!response.ok) throw new Error('Failed to fetch live matches');
      return response.json();
    },
    refetchInterval: 30000, // Update every 30 seconds
    enabled: items.length > 0
  });

  const [betType, setBetType] = useState<'single' | 'accumulator'>('accumulator');
  const [accumulatorStake, setAccumulatorStake] = useState(0);

  // Function to check if a match is live and update betslip items
  const updateLiveMatchInfo = (item: BetslipItem): BetslipItem => {
    if (!liveMatches || !Array.isArray(liveMatches)) return item;

    const liveMatch = liveMatches.find((match: any) =>
      (match.homeTeam === item.homeTeam && match.awayTeam === item.awayTeam) ||
      item.eventName.includes(match.homeTeam) && item.eventName.includes(match.awayTeam)
    );

    if (liveMatch) {
      return {
        ...item,
        isLive: true,
        homeScore: liveMatch.homeScore,
        awayScore: liveMatch.awayScore,
        matchTime: liveMatch.matchTime,
        status: 'live',
        homeTeam: liveMatch.homeTeam,
        awayTeam: liveMatch.awayTeam,
        league: liveMatch.league || item.league
      };
    }

    return item;
  };

  const getCurrency = () => {
    return userCountry === 'UG' ? 'UGX' : 'SSP';
  };

  const accumulatorOdds = items.length > 0 ? parseFloat(items.reduce((acc, item) => acc * parseFloat(item.odds), 1).toFixed(2)) : 0;
  const accumulatorReturn = accumulatorStake * accumulatorOdds;

  // Server-authoritative win bonus quote — the server owns the tier table
  // and threshold logic; we only display what it returns.
  const { data: bonusQuote } = useQuery({
    queryKey: ['bonus-quote', items.map(i => `${i.id}:${i.odds}`).join(','), accumulatorStake],
    queryFn: async () => {
      const response = await fetch('/api/user/bets/bonus-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          selections: items.map(i => ({ selection: i.selection, odds: i.odds })),
          stake: accumulatorStake.toString(),
          currency: getCurrency()
        })
      });
      if (!response.ok) throw new Error('Failed to fetch bonus quote');
      return response.json() as Promise<{ bonusPercent: number; bonusAmount: string; qualifyingLegCount: number }>;
    },
    enabled: betType === 'accumulator' && items.length > 0 && accumulatorStake > 0,
    staleTime: 5000,
  });

  const bonusAmount = betType === 'accumulator' ? parseFloat(bonusQuote?.bonusAmount || '0') : 0;
  const bonusPercent = betType === 'accumulator' ? (bonusQuote?.bonusPercent || 0) : 0;
  const accumulatorPayout = accumulatorReturn + bonusAmount;

  const getButtonConfig = () => {
    if (!isLoggedIn) {
      return {
        text: 'Login to Place Bet',
        onClick: onLoginClick,
        className: 'w-full bg-foreground hover:bg-foreground/90 text-background font-black rounded-full py-3 text-sm active:scale-[0.99] transition'
      };
    }

    if (totalStake > userBalance) {
      return {
        text: 'Insufficient Balance - Deposit',
        onClick: onDepositClick,
        className: 'w-full bg-foreground hover:bg-foreground/90 text-background font-black rounded-full py-3 text-sm active:scale-[0.99] transition'
      };
    }

    return {
      text: betType === 'single' ? `Place ${items.length} Bet${items.length > 1 ? 's' : ''}` : 'Place Accumulator Bet',
      onClick: () => handlePlaceBet(),
      className: 'w-full bg-success hover:bg-success/90 text-white font-black rounded-full py-3 text-sm active:scale-[0.99] transition'
    };
  };

  const handlePlaceBet = async () => {
    if (!isLoggedIn) {
      onLoginClick();
      return;
    }

    const currentBalance = (currentUser as any)?.user?.balance ?? userBalance;
    const requiredAmount = betType === 'single' ? totalStake : accumulatorStake;

    if (requiredAmount > currentBalance) {
      onDepositClick();
      return;
    }

    // SAFETY NET: a bet may contain at most ONE selection per event.
    // State normally prevents this, but never submit an invalid slip.
    if (hasDuplicateEventSelections(items)) {
      toast({
        title: "Invalid Bet Slip",
        description: "Only one selection per match is allowed. Please remove the extra selection.",
        variant: "destructive",
      });
      return;
    }

    try {
      if (betType === 'single') {
        // Place individual bets
        for (const item of items) {
          if (item.stake > 0) {
            const betData: BetData = {
              betType: 'single',
              selections: [{
                eventName: item.eventName,
                selection: item.selection,
                odds: item.odds,
                externalEventId: item.externalEventId,
                marketType: item.marketType,
                marketName: item.marketName,
                homeTeam: item.homeTeam,
                awayTeam: item.awayTeam
              }],
              totalStake: item.stake.toString(),
              potentialReturn: item.potentialReturn.toString(),
              currency: getCurrency()
            };

            await placeBetMutation.mutateAsync(betData);
          }
        }

        toast({
          title: "Bets Placed Successfully!",
          description: `${items.filter(item => item.stake > 0).length} bet(s) placed for ${getCurrency()} ${totalStake.toFixed(2)}`,
        });
      } else {
        // Place accumulator bet
        const betData: BetData = {
          betType: 'accumulator',
          selections: items.map(item => ({
            eventName: item.eventName,
            selection: item.selection,
            odds: item.odds,
            externalEventId: item.externalEventId,
            marketType: item.marketType,
            marketName: item.marketName,
            homeTeam: item.homeTeam,
            awayTeam: item.awayTeam
          })),
          totalStake: accumulatorStake.toString(),
          potentialReturn: accumulatorReturn.toString(),
          currency: getCurrency()
        };

        await placeBetMutation.mutateAsync(betData);

        toast({
          title: "Accumulator Bet Placed!",
          description: `Accumulator bet placed for ${getCurrency()} ${accumulatorStake.toFixed(2)}`,
        });
      }

      onClearBetslip();
    } catch (error: any) {
      toast({
        title: "Bet Failed",
        description: error.message || "Failed to place bet. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleRemoveItem = (id: string) => {
    onRemoveItem(id);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-background text-foreground z-50 animate-slide-in-up antialiased"
      onClick={(e) => {
        // Prevent closing when clicking inside the betslip
        e.stopPropagation();
      }}
    >
      <div className="w-full h-full overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-background">
              <Target className="w-4 h-4" />
            </span>
            <h2 className="text-lg font-black tracking-[-0.02em]">
              Betslip{' '}
              {items.length > 0 && (
                <span className="text-muted-foreground">{items.length}</span>
              )}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {isLoggedIn && (currentUser as any)?.user?.balance != null && (
              <span className="mr-1 rounded-full bg-[#111] px-3 py-1.5 text-xs font-bold tabular-nums text-white">
                {getCurrency()}{' '}
                {parseFloat(String((currentUser as any).user.balance)).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            )}
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearBetslip}
                aria-label="Clear betslip"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:border-foreground hover:text-foreground"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label="Close betslip"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  onClose();
                } catch (error) {
                  console.error('Error in betslip close handler:', error);
                }
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:bg-foreground hover:text-background hover:border-foreground"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Bet Type Selection */}
        {items.length > 1 && (
           <div className="mx-4 my-4 flex rounded-full bg-[#111] p-1.5">
            <button
              onClick={() => setBetType('single')}
                 className={`flex-1 rounded-full py-2 px-4 text-xs font-bold transition-colors ${
                betType === 'single'
                  ? 'bg-[#333333] text-white'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              Single Bets
            </button>
            <button
              onClick={() => setBetType('accumulator')}
                 className={`flex-1 rounded-full py-2 px-4 text-xs font-bold transition-colors ${
                betType === 'accumulator'
                  ? 'bg-[#333333] text-white'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              Accumulator
            </button>
          </div>
        )}

        {/* Betslip Items */}
        <div className="flex-1 overflow-y-auto space-y-3 px-4 pt-2 overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
          {items.length === 0 ? (
             <div className="mt-4 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-foreground text-background">
                <Receipt className="w-5 h-5" />
              </div>
              <h3 className="mt-4 text-lg font-black">Your betslip is empty</h3>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">Add some bets to get started!</p>
            </div>
          ) : betType === 'single' ? (
            items.map((item) => {
              const updatedItem = updateLiveMatchInfo(item);
              return (
                 <div key={updatedItem.id} className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_8px_rgba(0,0,0,0.025)]">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-black text-sm truncate">{updatedItem.eventName}</span>
                        {updatedItem.isLive && (
                          <div className="flex items-center gap-1 shrink-0">
                            <div className="w-1.5 h-1.5 bg-destructive rounded-full animate-pulse"></div>
                            <span className="text-[10px] font-black uppercase tracking-[0.12em] text-destructive">LIVE</span>
                          </div>
                        )}
                      </div>

                      {/* Live Match Info */}
                      {updatedItem.isLive && updatedItem.homeTeam && updatedItem.awayTeam && (
                         <div className="rounded-xl bg-muted p-3 mb-2">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              <Play className="w-3 h-3 text-destructive" />
                              <span className="text-destructive font-bold">
                                {updatedItem.matchTime || 'LIVE'}
                              </span>
                            </div>
                            {updatedItem.league && (
                              <span className="text-muted-foreground truncate max-w-[200px]" title={updatedItem.league}>
                                {updatedItem.league.length > 30 ? updatedItem.league.substring(0, 30) + '...' : updatedItem.league}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between mt-1.5">
                            <div className="flex-1">
                              <div className="flex items-center justify-between">
                                <span className="text-foreground text-sm">{updatedItem.homeTeam}</span>
                                <span className="text-foreground font-black text-sm tabular-nums">
                                  {updatedItem.homeScore !== undefined ? updatedItem.homeScore : '-'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="text-foreground text-sm">{updatedItem.awayTeam}</span>
                                <span className="text-foreground font-black text-sm tabular-nums">
                                  {updatedItem.awayScore !== undefined ? updatedItem.awayScore : '-'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Upcoming Match Info */}
                      {!updatedItem.isLive && (
                         <div className="rounded-xl bg-muted p-3 mb-2">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3 h-3 text-muted-foreground" />
                              <span className="text-muted-foreground">
                                {updatedItem.commenceTime ? (() => {
                                  try {
                                    const date = new Date(updatedItem.commenceTime);
                                    if (isNaN(date.getTime())) return 'TBD';
                                    return date.toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                      hour12: true
                                    });
                                  } catch (error) {
                                    console.error('Error formatting date:', error);
                                    return 'TBD';
                                  }
                                })() : 'TBD'}
                              </span>
                            </div>
                            {updatedItem.league && (
                              <span className="text-muted-foreground truncate max-w-[200px]" title={updatedItem.league}>
                                {updatedItem.league.length > 30 ? updatedItem.league.substring(0, 30) + '...' : updatedItem.league}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-label="Remove selection"
                      onClick={() => handleRemoveItem(updatedItem.id)}
                      className="rounded-full p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                   <div className="mt-3 flex items-center justify-between rounded-xl bg-muted px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Your pick</p>
                      <p className="mt-0.5 text-sm font-black truncate">{formatBetSelection(updatedItem)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Odds</p>
                      <p className="mt-0.5 text-sm font-black tabular-nums betslip-odds">{parseFloat(updatedItem.odds).toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <label className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                      <span>Stake</span>
                      <span>{getCurrency()}</span>
                    </label>
                    <div className="mt-1.5 flex items-center rounded-[10px] border border-border bg-background focus-within:border-foreground">
                      <Input
                        type="number"
                        value={updatedItem.stake === 0 ? '' : updatedItem.stake}
                        onChange={(e) => onUpdateStake(updatedItem.id, e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                        className="min-w-0 flex-1 border-0 bg-transparent px-3.5 py-3 text-sm font-bold outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                        min="0"
                        step="1"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  <div className="mt-2 text-right text-sm font-bold text-success">
                    Returns: {getCurrency()} {updatedItem.potentialReturn.toFixed(2)}
                  </div>
                </div>
              );
            })
          ) : (
            // Accumulator view
             <div className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_8px_rgba(0,0,0,0.025)]">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-black text-foreground">Accumulator Bet</h3>
                <span className="rounded-full bg-foreground px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-background">{items.length} selection{items.length === 1 ? '' : 's'}</span>
              </div>

              {items.map((item, index) => {
                const updatedItem = updateLiveMatchInfo(item);
                return (
                  <div key={updatedItem.id} className="border-b border-border pb-2 mb-2 last:border-b-0 last:pb-0 last:mb-0">
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-black text-sm truncate">{updatedItem.eventName}</span>
                          {updatedItem.isLive && (
                            <div className="flex items-center gap-1 shrink-0">
                              <div className="w-1.5 h-1.5 bg-destructive rounded-full animate-pulse"></div>
                              <span className="text-[10px] font-black uppercase tracking-[0.12em] text-destructive">LIVE</span>
                            </div>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{formatBetSelection(updatedItem)}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-black text-foreground tabular-nums betslip-odds">{parseFloat(updatedItem.odds).toFixed(2)}</span>
                        <button
                          type="button"
                          aria-label="Remove selection"
                          onClick={() => handleRemoveItem(updatedItem.id)}
                          className="rounded-full p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Accumulator Stake Box */}
               <div className="mt-6 rounded-[14px] bg-[#202020] px-5 pt-3.5 pb-4 text-white">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">Stake</span>
                  <Input
                    type="number"
                    value={accumulatorStake === 0 ? '' : accumulatorStake}
                    onChange={(e) => setAccumulatorStake(e.target.value === '' ? 0 : parseFloat(e.target.value) || 0)}
                    className="w-32 h-9 rounded-xl border-white/15 bg-white/10 text-right text-white font-bold py-1.5 px-3 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-white/40 placeholder:text-white/40"
                    min="0"
                    step="1"
                    placeholder="Enter stake"
                  />
                </div>
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between text-white/55">
                    <span>Accumulator Stake</span>
                    <strong className="text-white">{getCurrency()} {accumulatorStake.toFixed(2)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-white/55">
                    <span>Combined Odds</span>
                    <strong className="text-white tabular-nums betslip-odds">{accumulatorOdds.toFixed(2)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-white/55">
                    <span>Potential Returns</span>
                    <strong className="text-white">{getCurrency()} {accumulatorReturn.toFixed(2)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-white/55">
                    <span>Win Bonus{bonusPercent > 0 ? ` (${bonusPercent}%)` : ''}</span>
                    <strong className="text-white">{getCurrency()} {bonusAmount.toFixed(2)}</strong>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-white/55">
                    <span>Payout</span>
                    <strong className="text-lg text-success">{getCurrency()} {accumulatorPayout.toFixed(2)}</strong>
                  </div>
                </div>

                <Button
                  className={`mt-3 ${getButtonConfig().className}`}
                  onClick={getButtonConfig().onClick}
                >
                  {getButtonConfig().text}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Betslip Summary - Only for Single Bets */}
        {betType === 'single' && items.length > 0 && (
           <div className="mx-4 my-4 rounded-[14px] bg-[#202020] px-5 pt-3.5 pb-4 text-white">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-white/55">
                <span>Bet Slips</span>
                <strong className="text-white">{items.length}</strong>
              </div>
              <div className="flex items-center justify-between text-white/55">
                <span>Total Stake</span>
                <strong className="text-white">{getCurrency()} {totalStake.toFixed(2)}</strong>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-white/55">
                <span>Payout</span>
                <strong className="text-lg text-success">{getCurrency()} {totalPotentialReturn.toFixed(2)}</strong>
              </div>
            </div>

            <Button
              className={`mt-3 ${getButtonConfig().className}`}
              onClick={getButtonConfig().onClick}
            >
              {getButtonConfig().text}
            </Button>
          </div>
        )}

        {items.length === 0 && (
          <div className="mx-4 my-4 rounded-[22px] bg-[#111] p-5 text-center text-white">
            <p className="text-white/55 text-sm mb-4">Add bets to see totals</p>
            <Button
              className={getButtonConfig().className}
              onClick={getButtonConfig().onClick}
            >
              {getButtonConfig().text}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
