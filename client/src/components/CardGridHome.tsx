import { useState, useMemo } from 'react';
import { useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Flame, Zap, ArrowRight, CircleDot } from 'lucide-react';
import { CardGridMatchCard } from './cardGrid/CardGridMatchCard';
import { TeamBadge } from './cardGrid/TeamBadge';
import { formatLiveMinute, isLiveStatus, matchStatusOf, upcomingSorted } from '@/lib/matchStatus';

interface Outcome {
  name: string;
  price: number;
}

interface Game {
  id: string;
  home_team: string;
  away_team: string;
  home_team_logo?: string;
  away_team_logo?: string;
  commence_time: string;
  country: string;
  league_name: string;
  country_flag: string;
  status?: string;
  isLive?: boolean;
  liveScore?: string;
  liveMinute?: string;
  bookmakers: Array<{ markets: Array<{ outcomes: Outcome[] }> }>;
}

interface CardGridHomeProps {
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
  onBetslipOpen: () => void;
  isInBetslip?: (eventName: string, selection: string, marketType?: string, externalEventId?: string) => boolean;
  isLoggedIn?: boolean;
  onSignupClick?: () => void;
  onLoginClick?: () => void;
  /** Filter bar rendered below the hero (replaces the old duplicate sport tabs). */
  filterSlot?: React.ReactNode;
  /** When false (any filter other than "All"), only filterSlot renders; Home renders the filtered section. */
  showContent?: boolean;
}

interface LeagueGroup { name: string; flag: string; games: Game[] }

export function CardGridHome({
  onBetClick,
  onBetslipOpen,
  isInBetslip,
  isLoggedIn,
  onSignupClick,
  onLoginClick,
  filterSlot,
  showContent = true,
}: CardGridHomeProps) {
  // Sport switching now lives in the top navigation bar (Football,
  // Basketball, ... pills); home content itself shows football.
  const activeSport = 'football';
  const [selectedBets, setSelectedBets] = useState<Record<string, string>>({});
  const [, setLocation] = useLocation();

  const { data: footballData, isLoading: footballLoading } = useQuery<any[]>({
    queryKey: ['/api/football/countries'],
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000, // shelf reacts when a match crosses kickoff
  });

  const apiLeagueGroups = useMemo<LeagueGroup[]>(() => {
    if (!footballData?.length) return [];
    const groups: LeagueGroup[] = [];
    footballData.forEach(countryData => {
      if (!countryData.games?.length) return;
      const byLeague = new Map<string, Game[]>();
      countryData.games.forEach((game: Game) => {
        const key = game.league_name || countryData.country;
        if (!byLeague.has(key)) byLeague.set(key, []);
        byLeague.get(key)!.push(game);
      });
      byLeague.forEach((games, leagueName) => {
        // Upcoming shelf: UPCOMING fixtures only, earliest kickoff first —
        // decided by the shared status layer, never per-page logic. Live
        // matches leave the shelf and appear in the Live feed instead.
        const upcoming = upcomingSorted(
          games.map((g) => ({ ...g, commenceTime: g.commence_time }))
        );
        if (upcoming.length > 0) {
          groups.push({ name: leagueName, flag: countryData.flag || '', games: upcoming });
        }
      });
    });
    return groups;
  }, [footballData]);

  const dataUnavailable = !footballLoading && apiLeagueGroups.length === 0;

  const currentGroups = apiLeagueGroups;

  // Hero game: first live match from the full feed, otherwise the next kickoff
  const featuredGame = useMemo(() => {
    const all: Game[] = (footballData ?? []).flatMap((c: any) => c.games ?? []);
    const withTime = all.map((g) => ({ ...g, commenceTime: g.commence_time }));
    return (
      withTime.find((g) => isLiveStatus(matchStatusOf(g))) ??
      upcomingSorted(withTime)[0] ??
      null
    );
  }, [footballData]);

  const getOdds = (game: Game) => {
    const market = game.bookmakers?.[0]?.markets?.[0];
    if (!market) return { home: null, draw: null, away: null };
    const homeOdds = market.outcomes.find(o => o.name === game.home_team)?.price;
    const awayOdds = market.outcomes.find(o => o.name === game.away_team)?.price;
    const drawOdds = market.outcomes.find(o => o.name === 'Draw')?.price;
    return {
      home: homeOdds != null ? homeOdds.toFixed(2) : null,
      draw: drawOdds != null ? drawOdds.toFixed(2) : null,
      away: awayOdds != null ? awayOdds.toFixed(2) : null,
    };
  };

  const handleOddsClick = (game: Game, type: '1' | 'X' | '2', val: string | null) => {
    if (!val) return;
    const newBets = { ...selectedBets };
    const key = `${game.id}-${type}`;
    // Toggle: if same bet is active, deselect it
    const prevType = selectedBets[game.id];
    if (prevType === type) {
      delete newBets[game.id];
    } else {
      newBets[game.id] = type;
    }
    setSelectedBets(newBets);
    const selection = type === '1' ? game.home_team : type === '2' ? game.away_team : 'Draw';
    onBetClick(`${game.home_team} vs ${game.away_team}`, selection, val, {
      league: game.league_name || game.country,
      commenceTime: game.commence_time,
      eventId: game.id,
      externalEventId: game.id,
    });
  };

  // "View match" opens the full match page (same as tapping the card) —
  // it never places a bet selection.
  const handleViewMatch = () => {
    if (!featuredGame) return;
    const params = new URLSearchParams({
      homeTeam: encodeURIComponent(featuredGame.home_team),
      awayTeam: encodeURIComponent(featuredGame.away_team),
      league: encodeURIComponent(featuredGame.league_name || featuredGame.country || ''),
      commenceTime: featuredGame.commence_time || new Date().toISOString(),
      sport: 'football',
    });
    setLocation(`/more-markets/${featuredGame.id}?${params.toString()}`);
  };

  return (
    <div className={`bg-background text-foreground relative ${showContent ? 'min-h-[calc(100dvh_-_var(--top-nav-h,76px)_-_7rem)]' : ''}`}>

      {/* Filter bar (All / Top Leagues / Competitions / Live + calendar) —
          sits right under the top navigation, above the featured card. */}
      {filterSlot}

      {/* Hero / Featured Banner — compact, match-focused. Only shown on the
          "All" filter; Top leagues / Competitions / Live go straight to
          their own sections. */}
      {showContent && featuredGame && (() => {
        const odds = getOdds(featuredGame);
        const eventName = `${featuredGame.home_team} vs ${featuredGame.away_team}`;
        const kickoff = featuredGame.commence_time
          ? new Date(featuredGame.commence_time).toLocaleDateString('en-GB', {
              weekday: 'short', day: 'numeric', month: 'short',
            }) + ' · ' + new Date(featuredGame.commence_time).toLocaleTimeString('en-GB', {
              hour: '2-digit', minute: '2-digit',
            })
          : '';
        const heroPills: Array<{ key: string; label: string; selection: string; type: '1' | 'X' | '2'; value: string | null }> = [
          { key: '1', label: 'Home', selection: featuredGame.home_team, type: '1', value: odds.home },
          { key: 'X', label: 'Draw', selection: 'Draw', type: 'X', value: odds.draw },
          { key: '2', label: 'Away', selection: featuredGame.away_team, type: '2', value: odds.away },
        ];
        const hasOdds = heroPills.some(p => p.value);
        return (
        <div className="px-3 sm:px-4 pt-2 pb-1">
          <div
            role="button"
            tabIndex={0}
            aria-label={`View match ${eventName}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleViewMatch(); }
            }}
            className="rounded-[20px] bg-[#202020] text-white p-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            onClick={handleViewMatch}
          >
            {/* Label row */}
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#999]">
                {featuredGame.isLive
                  ? <><CircleDot size={12} className="text-destructive animate-pulse" />Live</>
                  : <><Flame size={12} fill="currentColor" />Featured</>}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#8a8a8a]">
                View match <ArrowRight size={11} />
              </span>
            </div>

            {/* Matchup row */}
            <div className="mt-2 flex items-center gap-2">
              <span className="flex-1 min-w-0 flex items-center justify-end gap-2">
                <TeamBadge name={featuredGame.home_team} logo={featuredGame.home_team_logo} size={28} dark />
                <span className="min-w-0 text-right text-[15px] sm:text-[17px] font-extrabold tracking-[-.03em] leading-tight truncate">
                  {featuredGame.home_team}
                </span>
              </span>
              {featuredGame.isLive && featuredGame.liveScore ? (
                <span className="shrink-0 px-1 text-center">
                  <span className="block text-lg font-black leading-none tabular-nums">{featuredGame.liveScore}</span>
                  {featuredGame.liveMinute && (
                    <span className="block text-[10px] text-destructive font-bold mt-0.5">{formatLiveMinute(featuredGame.liveMinute)}</span>
                  )}
                </span>
              ) : (
                <span className="shrink-0 px-1 text-[11px] font-medium text-[#777]">vs</span>
              )}
              <span className="flex-1 min-w-0 flex items-center justify-start gap-2">
                <span className="min-w-0 text-left text-[15px] sm:text-[17px] font-extrabold tracking-[-.03em] leading-tight truncate">
                  {featuredGame.away_team}
                </span>
                <TeamBadge name={featuredGame.away_team} logo={featuredGame.away_team_logo} size={28} dark />
              </span>
            </div>

            {/* League + kickoff */}
            <p className="mt-1.5 text-center text-[11px] text-[#a0a0a0] font-normal">
              {featuredGame.league_name || featuredGame.country}
              {featuredGame.isLive ? ' · Live now' : kickoff ? ` · ${kickoff}` : ''}
            </p>

            {/* Real odds (only when available from the feed) */}
            {hasOdds && (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {heroPills.map(pill => {
                  const active = isInBetslip ? isInBetslip(eventName, pill.selection, '1x2', featuredGame.id ? String(featuredGame.id) : undefined) : false;
                  const disabled = !pill.value;
                  return (
                    <button
                      key={pill.key}
                      onClick={(e) => { e.stopPropagation(); handleOddsClick(featuredGame, pill.type, pill.value); }}
                      disabled={disabled}
                      className={`min-h-[40px] rounded-lg flex flex-col items-center justify-center transition-colors ${
                        active
                          ? 'bg-success text-white'
                          : disabled
                            ? 'bg-[#292929] border border-white/5 opacity-40 cursor-not-allowed'
                            : 'bg-[#292929] border border-white/10 hover:bg-[#333333]'
                      }`}
                    >
                      <span className={`text-[10px] font-medium leading-none mb-0.5 ${active ? 'text-white/80' : 'text-[#999]'}`}>
                        {pill.label}
                      </span>
                      <span className="text-[13px] font-black leading-none tabular-nums">
                        {pill.value ?? '–'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Section heading */}
      {showContent && currentGroups.length > 0 && (
        <div className="px-4 pt-1.5 pb-0.5 flex items-end justify-between">
          <div>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-[.08em] leading-none">Next kickoffs</p>
            <h2 className="text-[18px] font-extrabold tracking-[-.04em] leading-tight">Upcoming matches</h2>
          </div>
        </div>
      )}

      {/* Match Cards */}
      {!showContent ? null : currentGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <Zap size={32} className="mb-3 opacity-40" />
          <p className="font-semibold text-sm">
            {dataUnavailable ? 'Matches temporarily unavailable' : 'Loading matches…'}
          </p>
          {dataUnavailable && (
            <p className="text-xs mt-2 opacity-70">Live match data is unavailable right now. Please check back soon.</p>
          )}
        </div>
      ) : (
        <div className="px-3 sm:px-4 pt-2 pb-3 flex flex-col gap-3">
          {currentGroups.map(league => (
            <div key={league.name}>
              {/* League header */}
              <div className="flex items-center gap-1.5 mb-1.5 px-1">
                <span className="text-sm">{league.flag}</span>
                <span className="text-[11px] font-medium text-muted-foreground">{league.name}</span>
                <div className="flex-1 h-px bg-border/60" />
              </div>

              {/* Cards */}
              <div className="flex flex-col gap-2">
                {league.games.map((game: Game) => {
                  const odds = getOdds(game);
                  let homeScore: string | undefined;
                  let awayScore: string | undefined;
                  if (game.isLive && game.liveScore) {
                    const parts = game.liveScore.split(/\s*-\s*/);
                    if (parts.length === 2) {
                      homeScore = parts[0].trim();
                      awayScore = parts[1].trim();
                    }
                  }

                  return (
                    <CardGridMatchCard
                      key={game.id}
                      homeTeam={game.home_team}
                      awayTeam={game.away_team}
                      homeLogo={game.home_team_logo}
                      awayLogo={game.away_team_logo}
                      league={game.league_name || game.country}
                      showLeague={false}
                      commenceTime={game.commence_time}
                      homeOdds={odds.home ?? undefined}
                      drawOdds={odds.draw ?? undefined}
                      awayOdds={odds.away ?? undefined}
                      status={game.status}
                      isLive={game.isLive}
                      liveMinute={game.liveMinute}
                      homeScore={homeScore}
                      awayScore={awayScore}
                      eventId={game.id}
                      sport={activeSport}
                      onBetClick={onBetClick}
                      isInBetslip={isInBetslip}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
}
