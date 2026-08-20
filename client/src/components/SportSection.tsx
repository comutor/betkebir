import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { FilterBar } from "./FilterBar";
import { AllSection } from "./AllSection";
import { TopLeaguesSection } from "./TopLeaguesSection";
import { CompetitionsSection } from "./CompetitionsSection";
import { LiveSection } from "./LiveSection";
import { AdvertisementBanner } from "./AdvertisementBanner";
import { FeaturedMatches } from "./FeaturedMatches";
import { CardGridMatchCard } from "./cardGrid/CardGridMatchCard";

interface SportGame {
  id: string;
  home_team: string;
  away_team: string;
  commence_time: string;
  bookmakers?: {
    markets: {
      outcomes: {
        name: string;
        price: number;
      }[];
    }[];
  }[];
}

interface LeagueData {
  league: string;
  country?: string;
  flag?: string;
  matches: SportGame[];
}

interface SportSectionProps {
  sport: string;
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}

const sportConfigs = {
  basketball: {
    title: "Basketball",
    icon: "🏀",
    endpoint: "/api/sports/basketball"
  },
  cricket: {
    title: "Cricket",
    icon: "🏏",
    endpoint: "/api/sports/cricket"
  },
  tennis: {
    title: "Tennis",
    icon: "🎾",
    endpoint: "/api/sports/tennis"
  },
  hockey: {
    title: "Ice Hockey", 
    icon: "🏒",
    endpoint: "/api/sports/hockey"
  },
  baseball: {
    title: "Baseball",
    icon: "⚾",
    endpoint: "/api/sports/baseball"
  },
  volleyball: {
    title: "Volleyball",
    icon: "🏐",
    endpoint: "/api/sports/volleyball"
  },
  afl: {
    title: "AFL",
    icon: "🏉",
    endpoint: "/api/sports/afl"
  },
  "formula-1": {
    title: "Formula 1",
    icon: "🏎️",
    endpoint: "/api/sports/formula1"
  },
  handball: {
    title: "Handball",
    icon: "🤾",
    endpoint: "/api/sports/handball"
  },
  mma: {
    title: "MMA",
    icon: "🥊",
    endpoint: "/api/sports/mma"
  },
  nfl: {
    title: "NFL",
    icon: "🏈",
    endpoint: "/api/sports/nfl"
  },
  rugby: {
    title: "Rugby",
    icon: "🏉",
    endpoint: "/api/sports/rugby"
  }
};

export function SportSection({ sport, onBetClick }: SportSectionProps) {
  const [activeFilter, setActiveFilter] = useState("default");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [displayedLeagues, setDisplayedLeagues] = useState(6);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const handleLeagueClick = (leagueId: string, leagueName: string) => {
    // For now, this is a placeholder. Could be enhanced to navigate to league-specific view
    console.log('League clicked:', leagueId, leagueName);
  };

  const config = sportConfigs[sport as keyof typeof sportConfigs];

  const { data: sportData, isLoading, error } = useQuery<LeagueData[]>({
    queryKey: [config.endpoint],
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchInterval: 2 * 60 * 1000, // 2 minutes
  });

  const handleFilterChange = (filter: string) => {
    setActiveFilter(filter);
  };

  const handleDateChange = (date: Date) => {
    setSelectedDate(date);
  };

  const loadMoreLeagues = () => {
    if (!sportData || isLoadingMore || displayedLeagues >= sportData.length) return;
    
    setIsLoadingMore(true);
    setTimeout(() => {
      setDisplayedLeagues(prev => Math.min(prev + 2, sportData.length));
      setIsLoadingMore(false);
    }, 800);
  };

  const handleScroll = useCallback(() => {
    if (
      window.innerHeight + document.documentElement.scrollTop
      >= document.documentElement.offsetHeight - 1000
    ) {
      loadMoreLeagues();
    }
  }, []);

  useEffect(() => {
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  const renderFilteredContent = () => {
    switch (activeFilter) {
      case 'all':
        return <AllSection sport={sport} selectedDate={selectedDate} onBetClick={onBetClick} />;
      case 'top-leagues':
        return <TopLeaguesSection sport={sport} onBetClick={onBetClick} onLeagueClick={handleLeagueClick} />;
      case 'competitions':
        return <CompetitionsSection sport={sport} onBetClick={onBetClick} onLeagueClick={handleLeagueClick} />;
      case 'live':
        return <LiveSection sport={sport} onBetClick={onBetClick} />;
      default:
        return renderDefaultContent();
    }
  };

  const renderDefaultContent = () => {
    if (isLoading) {
      return (
        <div className="flex justify-center items-center py-8">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
          <span className="ml-2 text-muted-foreground">Loading {config.title.toLowerCase()} matches...</span>
        </div>
      );
    }

    if (error) {
      return (
        <div className="text-center py-4">
          <p className="text-destructive mb-4">Failed to load {config.title.toLowerCase()} matches</p>
          <Button onClick={() => window.location.reload()} variant="outline">
            Retry
          </Button>
        </div>
      );
    }

    if (!sportData || sportData.length === 0) {
      return (
        <div className="text-center py-4">
          <p className="text-muted-foreground">No {config.title.toLowerCase()} matches available at the moment</p>
        </div>
      );
    }

    return <DefaultSportContent 
      sport={sport}
      config={config}
      sportData={sportData}
      displayedLeagues={displayedLeagues}
      onBetClick={onBetClick}
      isLoadingMore={isLoadingMore}
      loadMoreLeagues={loadMoreLeagues}
    />;
  };

  return (
    <div className="space-y-6">
      {/* Advertisement Banner */}
      <AdvertisementBanner />
      
      {/* Featured Matches */}
      <FeaturedMatches onBetClick={onBetClick} />
      
      {/* Filter Bar - Always show this */}
      <FilterBar 
        activeFilter={activeFilter}
        onFilterChange={handleFilterChange}
        selectedDate={selectedDate}
        onDateChange={handleDateChange}
      />

      {/* Render filtered content */}
      {renderFilteredContent()}
    </div>
  );
}

// Separate component for rendering the default sport content
function DefaultSportContent({ sport, config, sportData, displayedLeagues, onBetClick, isLoadingMore, loadMoreLeagues }: any) {
  const displayedData = sportData ? sportData.slice(0, displayedLeagues) : [];

  const getMatchOdds = (game: SportGame) => {
    const markets = game.bookmakers?.[0]?.markets || [];
    const h2hMarket = markets.find(m => m.outcomes?.length >= 2);
    const outcomes = h2hMarket?.outcomes || [];
    
    const homeOdds = outcomes.find(o => o.name === game.home_team)?.price;
    const awayOdds = outcomes.find(o => o.name === game.away_team)?.price;
    const drawOdds = outcomes.find(o => o.name === "Draw")?.price;
    
    return {
      home: homeOdds ? homeOdds.toFixed(2) : "N/A",
      away: awayOdds ? awayOdds.toFixed(2) : "N/A",
      draw: sport === 'basketball' || sport === 'hockey' ? undefined : (drawOdds ? drawOdds.toFixed(2) : "N/A")
    };
  };

  return (
    <div className="space-y-6">
      {/* Basketball Leagues Selection Box */}
      {sport === 'basketball' && (
        <div className="bg-card rounded-2xl border border-border p-4">
          <h3 className="text-lg font-semibold text-foreground mb-3">Top Leagues</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/nba.png" alt="NBA" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">NBA</span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/euroleague.png" alt="EuroLeague" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">EuroLeague</span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/pro-a.jpeg" alt="Pro A" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">Pro A</span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/liga-endesa.png" alt="Liga Endesa" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">Liga Endesa</span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/turkish-bsl.png" alt="Turkish BSL" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">Turkish BSL</span>
              </div>
            </Button>
            <Button
              variant="outline"
              className="h-16 border-border hover:border-foreground hover:bg-accent"
            >
              <div className="flex flex-col items-center gap-1">
                <img src="/assets/leagues/vtb-league.png" alt="VTB League" className="w-8 h-8 object-contain" />
                <span className="text-xs text-foreground">VTB League</span>
              </div>
            </Button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <span className="text-3xl">{config.icon}</span>
          {config.title} Matches
        </h2>
        <div className="text-sm text-muted-foreground">
          Showing {displayedData.length} of {sportData?.length || 0} leagues
        </div>
      </div>

      {/* Leagues */}
      <div className="space-y-5">
        {displayedData.map((league: LeagueData, index: number) => (
          <div key={index} className="space-y-2.5">
            <div className="flex items-center gap-2 px-1">
              {league.flag && <span className="text-lg">{league.flag}</span>}
              <h3 className="text-sm font-semibold text-foreground">{league.league}</h3>
              {league.country && (
                <span className="text-xs text-muted-foreground">({league.country})</span>
              )}
            </div>

            <div className="space-y-2.5">
              {league.matches.slice(0, 3).map((match: SportGame) => {
                const odds = getMatchOdds(match);
                const na = (v?: string) => (!v || v === 'N/A' ? undefined : v);
                return (
                  <CardGridMatchCard
                    key={match.id}
                    homeTeam={match.home_team}
                    awayTeam={match.away_team}
                    league={league.league}
                    showLeague={false}
                    commenceTime={match.commence_time}
                    homeOdds={na(odds.home)}
                    drawOdds={na(odds.draw)}
                    awayOdds={na(odds.away)}
                    eventId={match.id}
                    sport={config.title}
                    onBetClick={onBetClick}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Load More Button */}
      {sportData && displayedLeagues < sportData.length && (
        <div className="flex justify-center">
          <Button
            onClick={loadMoreLeagues}
            disabled={isLoadingMore}
            variant="outline"
            className="border-border text-foreground hover:bg-accent"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Loading...
              </>
            ) : (
              `Load More Leagues (${sportData.length - displayedLeagues} remaining)`
            )}
          </Button>
        </div>
      )}
    </div>
  );
}