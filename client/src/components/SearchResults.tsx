import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { MatchCard } from './MatchCard';

/**
 * Global search results — real matches from the store-backed catalog only
 * (same data bet placement validates against). Matches missing a complete
 * 1X2 set of odds are skipped, never padded with fabricated prices.
 */

interface FootballGame {
  id: string;
  home_team: string;
  away_team: string;
  league_name: string;
  commence_time: string;
  home_team_logo?: string;
  away_team_logo?: string;
  bookmakers?: Array<{ markets?: Array<{ outcomes?: Array<{ name: string; price: number }> }> }>;
}

interface CountryGames {
  country: string;
  games?: FootballGame[];
}

export function SearchResults({
  searchQuery,
  enabled = true,
  onBetClick,
}: {
  searchQuery: string;
  enabled?: boolean;
  onBetClick?: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}) {
  const active = enabled && searchQuery.trim().length >= 2;

  const { data: countries = [], isLoading } = useQuery<CountryGames[]>({
    queryKey: ['/api/football/countries'],
    queryFn: async () => {
      const response = await fetch('/api/football/countries');
      if (!response.ok) throw new Error('Unable to load matches');
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    enabled: active,
  });

  const results = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (needle.length < 2) return [];
    return countries
      .flatMap((country) =>
        (country.games ?? []).filter((game) =>
          `${game.home_team} ${game.away_team} ${game.league_name}`.toLowerCase().includes(needle)
        )
      )
      .map((game) => {
        const outcomes = game.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
        const find = (name: string) =>
          outcomes.find((outcome) => outcome.name.toLowerCase() === name.toLowerCase())?.price;
        const homeOdds = find(game.home_team);
        const awayOdds = find(game.away_team);
        const drawOdds = find('Draw');
        // Require the complete 1X2 set — never render partial/fabricated odds
        if (
          !Number.isFinite(homeOdds) ||
          !Number.isFinite(drawOdds) ||
          !Number.isFinite(awayOdds)
        ) {
          return null;
        }
        return { game, homeOdds: homeOdds!, drawOdds: drawOdds!, awayOdds: awayOdds! };
      })
      .filter((result): result is NonNullable<typeof result> => result !== null);
  }, [countries, searchQuery]);

  const groupedResults = useMemo(
    () =>
      results.reduce<Record<string, typeof results>>((groups, result) => {
        const league = result.game.league_name || 'Football';
        (groups[league] ||= []).push(result);
        return groups;
      }, {}),
    [results]
  );

  if (!active) return null;

  return (
    <div className="bg-card rounded-2xl border border-border max-h-[65vh] overflow-y-auto">
      {isLoading ? (
        <div className="p-4 space-y-3" aria-label="Loading search results">
          <div className="h-3 w-28 rounded bg-muted animate-pulse" />
          <div className="h-16 rounded-lg bg-muted animate-pulse" />
        </div>
      ) : results.length === 0 ? (
        <div className="p-6 flex items-center justify-center gap-2 text-muted-foreground text-sm">
          <Search className="w-4 h-4" />
          No matches found
        </div>
      ) : (
        Object.entries(groupedResults).map(([league, matches]) => (
          <section key={league}>
            <div className="px-4 py-2 border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
              {league}
            </div>
            <div className="p-2 space-y-2">
              {matches.map(({ game, homeOdds, drawOdds, awayOdds }) => (
                <MatchCard
                  key={game.id}
                  homeTeam={game.home_team}
                  awayTeam={game.away_team}
                  homeLogo={game.home_team_logo}
                  awayLogo={game.away_team_logo}
                  league={game.league_name}
                  commenceTime={game.commence_time}
                  time=""
                  homeOdds={homeOdds.toFixed(2)}
                  drawOdds={drawOdds.toFixed(2)}
                  awayOdds={awayOdds.toFixed(2)}
                  eventId={game.id}
                  sport="football"
                  onBetClick={onBetClick ?? (() => undefined)}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
