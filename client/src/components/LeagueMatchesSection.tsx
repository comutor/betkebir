import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { MatchCard } from './MatchCard';
import { Button } from './ui/button';
import { byKickoff, isLiveStatus, matchStatusOf } from '@/lib/matchStatus';

interface LeagueMatchesSectionProps {
  leagueId: string;
  leagueName: string;
  onBetClick: (eventName: string, selection: string, odds: string) => void;
  onBack: () => void;
}

export function LeagueMatchesSection({ 
  leagueId, 
  leagueName, 
  onBetClick, 
  onBack 
}: LeagueMatchesSectionProps) {
  const [selectedDate, setSelectedDate] = useState(new Date());

  // League matches come from the store-backed catalog (the same data bet
  // placement validates against) — no fabricated fallback odds, ever.
  const { data: matches = [], isLoading, error } = useQuery<any[]>({
    queryKey: ['/api/football/countries', 'league', leagueId],
    queryFn: async () => {
      if (!leagueId) return [];

      const response = await fetch('/api/football/countries');
      if (!response.ok) {
        throw new Error('Failed to fetch league matches');
      }
      const countries = await response.json();

      const needle = (leagueName || leagueId).toLowerCase();
      const results: any[] = [];
      for (const country of countries) {
        for (const game of country.games ?? []) {
          const league = (game.league_name || game.sport_title || '').toLowerCase();
          if (!league || !(needle.includes(league) || league.includes(needle) ||
              leagueId.toLowerCase().includes(league) || leagueId.toLowerCase().includes(country.country?.toLowerCase() || '\u0000'))) {
            continue;
          }
          const outcomes = game.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
          const home = outcomes.find((o: any) => o.name === game.home_team)?.price;
          const draw = outcomes.find((o: any) => o.name === 'Draw')?.price;
          const away = outcomes.find((o: any) => o.name === game.away_team)?.price;
          if (!home || !draw || !away) continue;

          results.push({
            id: game.id,
            externalEventId: game.id,
            homeTeam: game.home_team,
            awayTeam: game.away_team,
            league: game.league_name || game.sport_title,
            homeTeamLogo: game.home_team_logo,
            awayTeamLogo: game.away_team_logo,
            homeOdds: home.toFixed(2),
            drawOdds: draw.toFixed(2),
            awayOdds: away.toFixed(2),
            commenceTime: game.commence_time,
            status: game.status ?? (game.isLive ? 'live' : 'upcoming'),
            liveMinute: game.liveMinute,
            homeScore: game.isLive && game.liveScore ? game.liveScore.split('-')[0]?.trim() : undefined,
            awayScore: game.isLive && game.liveScore ? game.liveScore.split('-')[1]?.trim() : undefined,
          });
        }
      }
      // Live first, then upcoming in kickoff order — same rules as every page.
      return results.sort((a, b) => {
        const al = isLiveStatus(matchStatusOf(a)) ? 0 : 1;
        const bl = isLiveStatus(matchStatusOf(b)) ? 0 : 1;
        return al - bl || byKickoff(a, b);
      });
    },
    enabled: !!leagueId,
    retry: false,
  });

  const formatDate = (date: Date) => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return 'Tomorrow';
    } else {
      return date.toLocaleDateString('en-US', { 
        weekday: 'long',
        month: 'long', 
        day: 'numeric' 
      });
    }
  };

  if (isLoading) {
    return (
      <div className="py-8">
        <div className="flex items-center justify-center">
          <div className="animate-spin rounded-full h-7 w-7 border-2 border-border border-t-foreground"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full bg-background">
        {/* Header with Back Button */}
        <div className="px-4 py-4 border-b border-border">
          <div className="flex items-center gap-3 mb-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="p-2 hover:bg-accent"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-2xl font-bold text-foreground">
              {leagueName}
            </h1>
          </div>
        </div>

        {/* Error Message */}
        <div className="px-4 py-8">
          <div className="text-center py-12">
            <div className="bg-card border border-border rounded-2xl p-6 mb-6">
              <h3 className="text-foreground font-semibold mb-2">League Not Available</h3>
              <p className="text-muted-foreground text-sm">
                {error.message}
              </p>
            </div>
            <Button 
              onClick={onBack}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              Back to Top Leagues
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-background">
      {/* Header with Back Button */}
       <div className="px-4 py-4 border-b border-border">
        <div className="flex items-center gap-3 mb-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="p-2 hover:bg-accent"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
           <h1 className="text-xl font-bold text-foreground">
            {leagueName}
          </h1>
        </div>
        <p className="text-muted-foreground">
          {Array.isArray(matches) ? matches.length : 0} matches available
        </p>
      </div>

      {/* Matches List */}
      <div className="px-4 py-4">
        {!Array.isArray(matches) || matches.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No matches available for {leagueName}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Group matches by date */}
            {Object.entries(
              (matches || []).reduce((groups: any, match: any) => {
                const matchDate = new Date(match.commenceTime);
                const dateKey = matchDate.toDateString();
                if (!groups[dateKey]) {
                  groups[dateKey] = [];
                }
                groups[dateKey].push(match);
                return groups;
              }, {})
            ).map(([dateKey, dayMatches]: [string, any]) => (
              <div key={dateKey} className="space-y-3">
                {/* Date Header */}
                <div className="px-2 py-2 border-b border-border">
                  <h3 className="text-base font-semibold text-foreground">
                    {formatDate(new Date(dateKey))}
                  </h3>
                </div>

                {/* Matches for this date */}
                <div className="space-y-3">
                  {(dayMatches as any[]).map((match, index) => (
                    <div key={match.id || index}>
                      <MatchCard
                        homeTeam={match.homeTeam}
                        awayTeam={match.awayTeam}
                        homeLogo={match.homeTeamLogo}
                        awayLogo={match.awayTeamLogo}
                        league={leagueName}
                        commenceTime={match.commenceTime}
                        status={match.status}
                        liveMinute={match.liveMinute}
                        homeScore={match.homeScore}
                        awayScore={match.awayScore}
                        homeOdds={match.homeOdds || '0.00'}
                        drawOdds={match.drawOdds}
                        awayOdds={match.awayOdds || '0.00'}
                        onBetClick={onBetClick}
                        eventId={match.id}
                        sport="Football"
                      />
                      {index < (dayMatches as any[]).length - 1 && (
                        <div className="mx-2 border-b border-border"></div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}