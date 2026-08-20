import { useState, useEffect } from 'react';
import { ArrowLeft, FileText, Clock, CheckCircle, XCircle, Activity, ChevronDown, CircleDot, MinusCircle } from 'lucide-react';
import { useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { formatBetSelection, describeSelection } from '@/lib/formatBetSelection';

// Selections come from the server's single source of truth:
// Event → Market → Selection → Settlement → Selection Status → Bet Status.
// This component only DISPLAYS that state — it never derives its own.
interface BetSelection {
  eventName: string;
  selection: string;
  odds: string;
  marketType?: string;
  marketName?: string;
  homeTeam?: string;
  awayTeam?: string;
  displayLabel?: string;
  /** Description snapshotted at placement (authoritative when present). */
  displayText?: string | null;
  status?: string; // upcoming | live | finishing | won | lost | void | refund | half-won | half-lost | cancelled | pending
  homeScore?: number | null;
  awayScore?: number | null;
  kickoff?: string | null;
  liveMinute?: string | null;
}

interface UserBet {
  id: number;
  betRef?: string | null;
  betType: 'single' | 'accumulator';
  selections: BetSelection[];
  totalStake: string;
  potentialReturn: string;
  actualReturn?: string;
  status: string;
  /** Server-derived: upcoming | running | won | lost | void | refund | ... */
  displayStatus?: string;
  bonusPercent?: string;
  bonusAmount?: string;
  placedAt: string;
  settledAt?: string;
  currency: string;
}

interface MyBetsSectionProps {
  userId?: number;
  userCountry?: string;
  placedBets?: any[];
  onBack?: () => void;
}

const SETTLED_STATUSES = ['won', 'lost', 'half-won', 'half-lost', 'refund', 'void'];

/** Overall bet chip: label + classes, from the server's displayStatus. */
function betChip(status: string): { label: string; text: string; icon: JSX.Element } {
  switch (status) {
    case 'won':
    case 'half-won':
      return { label: status === 'won' ? 'Won' : 'Half Won', text: 'text-success', icon: <CheckCircle className="w-4 h-4 text-success" /> };
    case 'lost':
    case 'half-lost':
      return { label: status === 'lost' ? 'Lost' : 'Half Lost', text: 'text-destructive', icon: <XCircle className="w-4 h-4 text-destructive" /> };
    case 'running':
      return { label: 'Running', text: 'text-foreground', icon: <Activity className="w-4 h-4 text-destructive" /> };
    case 'void':
    case 'refund':
      return { label: status === 'void' ? 'Void' : 'Refunded', text: 'text-muted-foreground', icon: <MinusCircle className="w-4 h-4 text-muted-foreground" /> };
    case 'upcoming':
      return { label: 'Upcoming', text: 'text-muted-foreground', icon: <Clock className="w-4 h-4 text-muted-foreground" /> };
    default:
      return { label: status, text: 'text-muted-foreground', icon: <Clock className="w-4 h-4 text-muted-foreground" /> };
  }
}

/** Per-leg status chip. */
function legChip(status?: string): { label: string; cls: string } {
  switch (status) {
    case 'won': return { label: 'Won', cls: 'text-success' };
    case 'half-won': return { label: 'Half Won', cls: 'text-success' };
    case 'lost': return { label: 'Lost', cls: 'text-destructive' };
    case 'half-lost': return { label: 'Half Lost', cls: 'text-destructive' };
    case 'live': return { label: 'Live', cls: 'text-destructive' };
    case 'finishing': return { label: 'Settling', cls: 'text-muted-foreground' };
    case 'void':
    case 'refund': return { label: 'Void', cls: 'text-muted-foreground' };
    case 'cancelled': return { label: 'Cancelled', cls: 'text-muted-foreground' };
    default: return { label: 'Upcoming', cls: 'text-muted-foreground' };
  }
}

export function MyBetsSection({ userId, userCountry, placedBets = [], onBack }: MyBetsSectionProps) {
  const [, setLocation] = useLocation();
  const [activeTab, setActiveTab] = useState<'pending' | 'settled' | 'all'>('pending');
  const [bets, setBets] = useState<UserBet[]>([]);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({});

  const isSettled = (bet: UserBet) => SETTLED_STATUSES.includes(bet.status);
  const isExpanded = (bet: UserBet) => expandedOverrides[bet.id] ?? !isSettled(bet);
  const toggleExpanded = (bet: UserBet) =>
    setExpandedOverrides((prev) => ({ ...prev, [bet.id]: !isExpanded(bet) }));

  const getCurrency = () => (userCountry === 'Uganda' ? 'UGX' : 'SSP');

  // Open bets poll so leg statuses (upcoming → live → won/lost) move on screen
  const { data: userBets, isLoading } = useQuery({
    queryKey: ['/api/user/bets'],
    enabled: !!userId,
    staleTime: 30000,
    refetchInterval: 60000,
    retry: false,
  });

  useEffect(() => {
    if (userBets && Array.isArray(userBets)) {
      const formattedBets = userBets.map((bet: any) => ({
        id: bet.id,
        betRef: bet.betRef,
        betType: bet.betType,
        selections: typeof bet.selections === 'string' ? JSON.parse(bet.selections) : bet.selections,
        totalStake: bet.totalStake,
        potentialReturn: bet.potentialReturn,
        actualReturn: bet.actualReturn,
        status: bet.status,
        displayStatus: bet.displayStatus ?? bet.status,
        bonusPercent: bet.bonusPercent,
        bonusAmount: bet.bonusAmount,
        placedAt: bet.placedAt,
        settledAt: bet.settledAt,
        currency: bet.currency,
      }));
      setBets(formattedBets);
    } else if (placedBets.length > 0) {
      const formattedBets = placedBets.map((bet: any, index: number) => ({
        id: bet.id || index,
        betRef: bet.betRef,
        betType: bet.type || 'single',
        selections: bet.selections || [{
          eventName: bet.eventName || 'Unknown Event',
          selection: bet.selection || 'Unknown Selection',
          odds: bet.odds?.toString() || '1.00',
        }],
        totalStake: bet.stake?.toString() || '0',
        potentialReturn: bet.potentialReturn?.toString() || '0',
        status: bet.status || 'pending',
        displayStatus: bet.displayStatus || bet.status || 'upcoming',
        placedAt: bet.placedAt || new Date().toISOString(),
        currency: bet.currency || getCurrency(),
      }));
      setBets(formattedBets);
    }
  }, [userBets, placedBets, userCountry]);

  const getFilteredBets = () => {
    switch (activeTab) {
      case 'pending':
        return bets.filter((bet) => !isSettled(bet));
      case 'settled':
        return bets.filter((bet) => isSettled(bet));
      default:
        return bets;
    }
  };

  const filteredBets = getFilteredBets();

  const getTotalOdds = (bet: UserBet) => {
    const total = bet.selections.reduce((acc, s) => acc * (parseFloat(s.odds) || 1), 1);
    return total.toFixed(2);
  };

  const getBonus = (bet: UserBet) => parseFloat(bet.bonusAmount || '0');

  const getPayout = (bet: UserBet) => {
    if (bet.status === 'won') {
      return (parseFloat(bet.actualReturn || '0') + getBonus(bet)).toFixed(2);
    }
    if (SETTLED_STATUSES.includes(bet.status || '')) {
      return parseFloat(bet.actualReturn || '0').toFixed(2);
    }
    return (parseFloat(bet.potentialReturn) + getBonus(bet)).toFixed(2);
  };

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString('en-GB', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });

  const formatKickoff = (iso?: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return `${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}, ${d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit' })}`;
  };

  /** Description line: placement snapshot first, computed fallback for old bets. */
  const descriptionOf = (s: BetSelection) =>
    s.displayText || describeSelection(s).displayText || formatBetSelection(s);

  const getPendingCount = () => bets.filter((bet) => !isSettled(bet)).length;
  const getSettledCount = () => bets.filter((bet) => isSettled(bet)).length;

  const tabs: { key: 'pending' | 'settled' | 'all'; label: string; count: number }[] = [
    { key: 'pending', label: 'Open', count: getPendingCount() },
    { key: 'settled', label: 'Settled', count: getSettledCount() },
    { key: 'all', label: 'All', count: bets.length },
  ];

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 text-foreground antialiased">
      {/* Header */}
      <div className="flex items-center mb-6 gap-3">
        <button
          onClick={() => { onBack ? onBack() : setLocation('/'); }}
          aria-label="Back to home"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-border text-foreground transition hover:bg-foreground hover:text-background"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-black tracking-[-0.02em]">My Bets</h2>
      </div>

      {/* Tab Navigation */}
      <div className="mb-6 flex rounded-full bg-[#111] p-1.5">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 px-4 text-sm font-bold transition-colors ${
              activeTab === tab.key ? 'bg-[#333333] text-white' : 'text-white/50 hover:text-white'
            }`}
          >
            {tab.label}
            {tab.count > 0 && (
              <span className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                activeTab === tab.key ? 'bg-white/25 text-white' : 'bg-white/10 text-white/70'
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3 py-4" aria-label="Loading bets">
          {[1, 2].map((item) => (
            <div key={item} className="h-28 animate-pulse rounded-2xl border border-border bg-muted/60" />
          ))}
        </div>
      ) : filteredBets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-foreground text-background">
            <FileText className="w-5 h-5" />
          </div>
          <h3 className="mt-4 text-lg font-black">
            {activeTab === 'pending' && 'No Open Bets'}
            {activeTab === 'settled' && 'No Settled Bets'}
            {activeTab === 'all' && 'No Bets Yet'}
          </h3>
          <p className="mt-1 mb-6 text-sm leading-5 text-muted-foreground">
            {activeTab === 'pending' && 'You have no bets that are currently active or waiting to start.'}
            {activeTab === 'settled' && 'You have no completed bets to display.'}
            {activeTab === 'all' && "You haven't placed any bets yet. Start betting to see your bet history here!"}
          </p>
          <button
            onClick={() => { onBack ? onBack() : setLocation('/'); }}
            className="rounded-[10px] bg-foreground px-6 py-3 text-sm font-black text-background transition hover:bg-foreground/90 active:scale-[0.99]"
          >
            Browse matches
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBets.map((bet) => {
            const chip = betChip(bet.displayStatus || bet.status);
            return (
            <div key={bet.id} className="rounded-2xl border border-border bg-card p-4">
              {/* Bet Header (tap to collapse/expand) */}
              <button
                type="button"
                onClick={() => toggleExpanded(bet)}
                aria-expanded={isExpanded(bet)}
                className={`flex w-full min-h-[44px] items-center justify-between gap-3 text-left ${isExpanded(bet) ? 'mb-3' : ''}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {chip.icon}
                    <span className="font-black text-sm whitespace-nowrap uppercase tracking-[.02em]">
                      {bet.betType === 'accumulator' ? 'Accumulator' : 'Single'}
                    </span>
                    <span className="text-[11px] text-muted-foreground font-semibold whitespace-nowrap">
                      • {bet.selections.length} selection{bet.selections.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground truncate" data-testid={`bet-ref-${bet.id}`}>
                    Bet ID {bet.betRef || `#${bet.id}`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">{formatDate(bet.placedAt)}</div>
                    <div className={`inline-flex min-h-[24px] items-center rounded-full bg-muted px-2.5 text-xs font-bold ${chip.text}`}>
                      {chip.label}
                    </div>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${isExpanded(bet) ? 'rotate-180' : ''}`} />
                </div>
              </button>

              {!isExpanded(bet) && (
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    Stake {bet.currency} {parseFloat(bet.totalStake).toFixed(2)}
                  </span>
                  <span className={`font-black tabular-nums ${
                    ['lost', 'half-lost'].includes(bet.status) ? 'text-muted-foreground' : 'text-success'
                  }`}>
                    {bet.currency} {getPayout(bet)}
                  </span>
                </div>
              )}

              {isExpanded(bet) && (
              <>
              {/* Selections — each leg carries its own status, score, description */}
              <div className="space-y-2 mb-3">
                {bet.selections.map((selection, index) => {
                  const leg = legChip(selection.status);
                  const hasScore = selection.homeScore != null && selection.awayScore != null;
                  const kickoff = formatKickoff(selection.kickoff);
                  return (
                    <div key={index} className="rounded-xl bg-muted p-3" data-testid={`bet-leg-${bet.id}-${index}`}>
                      {kickoff && (
                        <div className="text-[10px] text-muted-foreground font-medium mb-1">{kickoff}</div>
                      )}
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <div className="font-black text-foreground text-sm truncate">{selection.eventName}</div>
                          <div className={`mt-1 flex items-center gap-1.5 text-xs font-bold ${leg.cls}`}>
                            {selection.status === 'live' && <CircleDot size={10} className="animate-pulse" />}
                            <span className="uppercase tracking-[.04em]">{leg.label}</span>
                            {hasScore && (
                              <span className="tabular-nums font-black">
                                {selection.homeScore}–{selection.awayScore}
                              </span>
                            )}
                            {selection.status === 'live' && selection.liveMinute && (
                              <span className="font-semibold">{selection.liveMinute}</span>
                            )}
                          </div>
                          <div className="text-muted-foreground text-sm mt-0.5 truncate">
                            {descriptionOf(selection)}
                          </div>
                        </div>
                        <div className="text-foreground font-black tabular-nums shrink-0">
                          {parseFloat(selection.odds).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bet Summary Box */}
              <div className="rounded-[14px] bg-[#202020] p-4 space-y-2.5">
                <div className="text-[10px] font-black uppercase tracking-[0.15em] text-white/40">Bet Summary</div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white/60">{bet.betType === 'accumulator' ? 'Combined Odds' : 'Odds'}</span>
                  <span className="font-bold text-white tabular-nums">{getTotalOdds(bet)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white/60">Stake</span>
                  <span className="font-bold text-white tabular-nums">
                    {bet.currency} {parseFloat(bet.totalStake).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white/60">Potential Winnings</span>
                  <span className="font-bold text-success tabular-nums">
                    {bet.currency} {parseFloat(bet.potentialReturn).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-white/60">
                    Win Bonus{parseFloat(bet.bonusPercent || '0') > 0 ? ` (${parseFloat(bet.bonusPercent!)}%)` : ''}
                  </span>
                  <span className="font-bold text-white/70 tabular-nums">
                    {bet.currency} {getBonus(bet).toFixed(2)}
                  </span>
                </div>
                <div className="border-t border-white/10 pt-2.5 flex items-center justify-between text-sm">
                  <span className="text-white/60">Payout</span>
                  <span className={`font-black tabular-nums ${
                    ['lost', 'half-lost'].includes(bet.status) ? 'text-muted-foreground' : 'text-success'
                  }`}>
                    {bet.currency} {getPayout(bet)}
                  </span>
                </div>
              </div>
              </>
              )}
            </div>
          );})}
        </div>
      )}
    </div>
  );
}
