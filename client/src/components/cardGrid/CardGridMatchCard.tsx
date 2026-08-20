import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { Plus, CircleDot } from 'lucide-react';
import { formatOdds } from './teamVisuals';
import { TeamBadge } from './TeamBadge';
import { formatKickoff, formatLiveMinute, isLiveStatus, matchStatusOf } from '@/lib/matchStatus';

export interface CardGridMatchCardProps {
  homeTeam: string;
  awayTeam: string;
  /** Real crest URLs from the provider, when available */
  homeLogo?: string;
  awayLogo?: string;
  league?: string;
  showLeague?: boolean;
  commenceTime?: string;
  timeLabel?: string;
  homeOdds?: string | number;
  drawOdds?: string | number;
  awayOdds?: string | number;
  isLive?: boolean;
  liveMinute?: string;
  /** Raw status from the API ("not_started"/"in_play"/"live"/"upcoming"...) — normalized centrally */
  status?: string;
  homeScore?: number | string;
  awayScore?: number | string;
  eventId: string;
  sport?: string;
  marketCount?: number;
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
  onMoreMarkets?: () => void;
  /** Single source of truth for the green highlight — derived from the betslip */
  isInBetslip?: (eventName: string, selection: string, marketType?: string, externalEventId?: string) => boolean;
}

function detectSport(sport: string | undefined, league: string): string {
  if (sport) return sport;
  const l = league.toLowerCase();
  if (l.includes('nba') || l.includes('basketball') || l.includes('euroleague') || l.includes('wnba')) return 'Basketball';
  if (l.includes('tennis') || l.includes('atp') || l.includes('wta')) return 'Tennis';
  if (l.includes('hockey') || l.includes('nhl') || l.includes('khl')) return 'Ice Hockey';
  if (l.includes('baseball') || l.includes('mlb')) return 'Baseball';
  return 'Football';
}

export function CardGridMatchCard({
  homeTeam,
  awayTeam,
  homeLogo,
  awayLogo,
  league = '',
  showLeague = true,
  commenceTime,
  timeLabel,
  homeOdds,
  drawOdds,
  awayOdds,
  isLive = false,
  liveMinute,
  status,
  homeScore,
  awayScore,
  eventId,
  sport,
  marketCount,
  onBetClick,
  onMoreMarkets,
  isInBetslip,
}: CardGridMatchCardProps) {
  const [, setLocation] = useLocation();

  const eventName = `${homeTeam} vs ${awayTeam}`;
  // One source of truth: normalized status decides the card's treatment.
  const normalized = matchStatusOf({ status, isLive, commenceTime });
  const live = isLiveStatus(normalized);
  const minuteLabel = normalized === 'HALF_TIME' ? 'HT' : formatLiveMinute(liveMinute);
  // Kickoff always comes from the fixture timestamp, formatted at the UI
  // layer in the viewer's local timezone — never a hand-entered string.
  const time = formatKickoff(commenceTime) || timeLabel || '';

  // Clean up the old per-match highlight key — the betslip is now the
  // single source of truth, so a stale key can't desync the green state.
  useEffect(() => {
    localStorage.removeItem(`match_${eventId}`);
  }, [eventId]);

  const handleSelect = (selection: string, value?: string | number) => {
    if (value === undefined || value === null || value === '') return;
    onBetClick(eventName, selection, formatOdds(value), { league, commenceTime, eventId, externalEventId: eventId });
  };

  const handleMore = () => {
    if (onMoreMarkets) return onMoreMarkets();
    const params = new URLSearchParams({
      homeTeam: encodeURIComponent(homeTeam),
      awayTeam: encodeURIComponent(awayTeam),
      league: encodeURIComponent(league),
      commenceTime: commenceTime || new Date().toISOString(),
      sport: detectSport(sport, league),
    });
    setLocation(`/more-markets/${eventId}?${params.toString()}`);
  };

  // Only show a market count when a real one is supplied — never fabricate.
  const count = marketCount;

  const pills: Array<{ key: 'home' | 'draw' | 'away'; label: string; selection: string; value?: string | number }> = [
    { key: 'home', label: 'Home', selection: homeTeam, value: homeOdds },
    ...(drawOdds !== undefined ? [{ key: 'draw' as const, label: 'Draw', selection: 'Draw', value: drawOdds }] : []),
    { key: 'away', label: 'Away', selection: awayTeam, value: awayOdds },
  ];

  const TeamRow = ({ name, logo, score }: { name: string; logo?: string; score?: number | string }) => (
    <div className="flex items-center gap-2.5 min-w-0">
      <TeamBadge name={name} logo={logo} />
      <span className="text-sm font-bold text-foreground truncate">{name}</span>
      {live && score !== undefined && (
        <span className="ml-auto text-base font-black text-foreground tabular-nums pl-2">{score}</span>
      )}
    </div>
  );

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open match ${eventName}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleMore(); }
      }}
      className="bg-card rounded-2xl border border-border p-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
      onClick={handleMore}
    >
      {/* Header — only when there's a league label or live state to show */}
      {(showLeague || live) && (
        <div className="flex items-center justify-between mb-2">
          {showLeague ? (
            <span className="text-[10px] font-semibold text-muted-foreground truncate pr-2">{league}</span>
          ) : <span />}
          {live && (
            <span className="flex flex-col items-end shrink-0 gap-1">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-[.05em] text-destructive">
                <CircleDot size={10} className="animate-pulse" />
                {minuteLabel}
              </span>
              <span className="kickoff-indicator" aria-hidden="true" />
            </span>
          )}
        </div>
      )}

      {/* Teams + kickoff time */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0 space-y-2">
          <TeamRow name={homeTeam} logo={homeLogo} score={homeScore} />
          <TeamRow name={awayTeam} logo={awayLogo} score={awayScore} />
        </div>
        {!live && (
          <span className="shrink-0 flex flex-col items-end gap-1 pt-0.5">
            <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">{time}</span>
          </span>
        )}
        {/* Live label renders once, in the header row above — never duplicated here. */}
      </div>

      {/* Odds buttons — the primary betting controls on the card */}
      <div className={`grid gap-1.5 ${pills.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {pills.map(pill => {
          const active = isInBetslip ? isInBetslip(eventName, pill.selection, '1x2', eventId ? String(eventId) : undefined) : false;
          const disabled = pill.value === undefined || pill.value === null || pill.value === '';
          return (
            <button
              key={pill.key}
              onClick={(e) => { e.stopPropagation(); handleSelect(pill.selection, pill.value); }}
              disabled={disabled}
              aria-pressed={active}
              aria-label={`${pill.label} ${pill.selection === 'Draw' ? '' : pill.selection} odds ${formatOdds(pill.value)}`}
              className={`min-h-[44px] rounded-[10px] border flex flex-col items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 ${
                active
                  ? 'bg-success border-success text-white'
                  : disabled
                    ? 'bg-muted border-border cursor-not-allowed opacity-40'
                    : 'bg-card border-border text-foreground hover:border-foreground/40 active:bg-muted'
              }`}
            >
              <span className={`text-[10px] font-medium leading-none mb-1 ${active ? 'text-white/80' : 'text-muted-foreground'}`}>
                {pill.label}
              </span>
              <span className={`text-[15px] font-extrabold leading-none tabular-nums ${active ? 'text-white' : 'text-foreground'}`}>
                {formatOdds(pill.value)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Additional markets */}
      <div className="mt-1.5 flex justify-end">
        <button
          onClick={(e) => { e.stopPropagation(); handleMore(); }}
          aria-label={count ? `${count} more markets` : 'More markets'}
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-border bg-muted/50 text-[11px] font-semibold text-foreground/70 hover:text-foreground hover:border-foreground/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span className="tabular-nums">{count != null ? `${count} markets` : 'More markets'}</span>
        </button>
      </div>
    </div>
  );
}
