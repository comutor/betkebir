import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Loader2, ChevronDown } from "lucide-react";
import { AdvertisementBanner } from "./AdvertisementBanner";
import { FeaturedMatches } from "./FeaturedMatches";
import { UnifiedMatchList } from "./UnifiedMatchList";
import { upcomingSorted } from "@/lib/matchStatus";

interface FootballGame {
  id: string;
  home_team: string;
  away_team: string;
  commence_time: string;
  country: string;
  league_name: string;
  country_flag: string;
  home_team_logo?: string;
  away_team_logo?: string;
  status?: string;
  isLive?: boolean;
  liveMinute?: string;
  liveScore?: string;
  bookmakers: Array<{
    markets: Array<{
      outcomes: Array<{
        name: string;
        price: number;
      }>;
    }>;
  }>;
}

interface CountryFootballData {
  country: string;
  flag: string;
  games: FootballGame[];
  isPopular: boolean;
}

interface FootballSectionProps {
  onBetClick: (eventName: string, selection: string, odds: string) => void;
  isInBetslip?: (eventName: string, selection: string, marketType?: string, externalEventId?: string) => boolean;
  isHomePage?: boolean;
}

export function FootballSection({ onBetClick, isInBetslip, isHomePage = false }: FootballSectionProps) {
  const [, setLocation] = useLocation();
  const [displayedCountries, setDisplayedCountries] = useState<number>(6);
  const [isLoadingMore, setIsLoadingMore] = useState(false);


  // Try real API first, fall back to mock data for development
  const { data: footballData, isLoading, error } = useQuery<CountryFootballData[]>({
    queryKey: ['/api/football/countries'],
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000, // shelves react within a minute of kickoff
  });





  const handleScroll = useCallback(() => {
    if (
      window.innerHeight + document.documentElement.scrollTop
      >= document.documentElement.offsetHeight - 1000
    ) {
      loadMoreCountries();
    }
  }, []);

  useEffect(() => {
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  const loadMoreCountries = () => {
    if (!footballData || isLoadingMore || displayedCountries >= footballData.length) return;
    
    setIsLoadingMore(true);
    setTimeout(() => {
      setDisplayedCountries(prev => Math.min(prev + 4, footballData.length));
      setIsLoadingMore(false);
    }, 800);
  };

  const formatMatchTime = (commence_time: string) => {
    const matchDate = new Date(commence_time);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    
    const isToday = matchDate.toDateString() === today.toDateString();
    const isTomorrow = matchDate.toDateString() === tomorrow.toDateString();
    
    let dateStr = '';
    if (isToday) {
      dateStr = 'Today';
    } else if (isTomorrow) {
      dateStr = 'Tomorrow';
    } else {
      dateStr = matchDate.toLocaleDateString('en-GB', { 
        weekday: 'short', 
        day: '2-digit',
        month: '2-digit'
      });
    }
    
    const timeStr = matchDate.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    
    return `${dateStr} ${timeStr}`;
  };

  const getOdds = (game: FootballGame) => {
    if (!game.bookmakers || game.bookmakers.length === 0) {
      return { home: "N/A", draw: "N/A", away: "N/A" };
    }
    
    const market = game.bookmakers[0]?.markets?.[0];
    if (!market || !market.outcomes) {
      return { home: "N/A", draw: "N/A", away: "N/A" };
    }
    
    const outcomes = market.outcomes;
    const homeOdds = outcomes.find(o => o.name === game.home_team)?.price;
    const awayOdds = outcomes.find(o => o.name === game.away_team)?.price;
    const drawOdds = outcomes.find(o => o.name === "Draw")?.price;
    
    return {
      home: homeOdds ? homeOdds.toFixed(2) : "N/A",
      draw: drawOdds ? drawOdds.toFixed(2) : "N/A",
      away: awayOdds ? awayOdds.toFixed(2) : "N/A"
    };
  };

  if (isLoading) {
    return (
      <div className="flex items-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-foreground" />
        <span className="ml-2 text-muted-foreground">Loading football matches...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12">
        <p className="text-destructive mb-4">Failed to load football matches</p>
        <Button onClick={() => window.location.reload()} variant="outline">
          Retry
        </Button>
      </div>
    );
  }



  if (!footballData || footballData.length === 0) {
    return (
      <div className="py-12">
        <p className="text-muted-foreground">No football matches available at the moment</p>
      </div>
    );
  }

  const displayedData = footballData.slice(0, displayedCountries);
  const popularCountries = displayedData.filter(country => country.isPopular);
  const otherCountries = displayedData.filter(country => !country.isPopular);

  return (
    <div className="space-y-6">
      {/* Advertisement Banner */}
      <AdvertisementBanner />
      
      {/* Featured Matches */}
      <FeaturedMatches onBetClick={onBetClick} />
      
      {!isHomePage && (
        <>
          {/* Header */}
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-foreground">All Football Matches</h2>
            <div className="text-sm text-muted-foreground">
              Showing {displayedData.length} of {footballData.length} countries
            </div>
          </div>

      {/* Popular Countries Section */}
      {popularCountries.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-foreground border-b border-border pb-2">
            Popular Leagues
          </h3>
          {popularCountries.map((countryData) => (
            <CountrySection
              key={countryData.country}
              countryData={countryData}
              onBetClick={onBetClick}
              formatMatchTime={formatMatchTime}
              getOdds={getOdds}
              isInBetslip={isInBetslip}
              setLocation={setLocation}
            />
          ))}
        </div>
      )}

      {/* Other Countries Section */}
      {otherCountries.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-foreground border-b border-border pb-2">
            All Countries A-Z
          </h3>
          {otherCountries.map((countryData) => (
            <CountrySection
              key={countryData.country}
              countryData={countryData}
              onBetClick={onBetClick}
              formatMatchTime={formatMatchTime}
              getOdds={getOdds}
              isInBetslip={isInBetslip}
              setLocation={setLocation}
            />
          ))}
        </div>
      )}

      {/* Load More Button/Indicator */}
      {displayedCountries < footballData.length && (
        <div className="py-6">
          {isLoadingMore ? (
            <div className="flex items-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Loading more countries...
            </div>
          ) : (
            <Button 
              onClick={loadMoreCountries}
              variant="outline"
              className="border-border text-foreground hover:bg-accent"
            >
              Load More Countries
            </Button>
          )}
        </div>
      )}

          {displayedCountries >= footballData.length && (
            <div className="py-4">
              <p className="text-muted-foreground">All countries loaded</p>
            </div>
          )}
        </>
      )}

      {isHomePage && (
        <div className="space-y-6">
          {/* Popular Countries Section with Unified Match List */}
          {popularCountries.length > 0 && popularCountries.map((countryData) => (
            <div key={countryData.country} className="space-y-4">
              <h3 className="text-lg font-semibold text-foreground border-b border-border pb-2">
                {countryData.flag} {countryData.country}
              </h3>
              <UnifiedMatchList
                matches={upcomingSorted(
                  countryData.games.map((game) => ({
                    id: game.id,
                    homeTeam: game.home_team,
                    awayTeam: game.away_team,
                    league: game.league_name,
                    commenceTime: game.commence_time,
                    homeOdds: getOdds(game).home,
                    drawOdds: getOdds(game).draw,
                    awayOdds: getOdds(game).away,
                    status: game.status,
                isLive: game.isLive,
                    eventId: game.id,
                    homeLogo: game.home_team_logo,
                    awayLogo: game.away_team_logo
                  }))
                ).slice(0, 6)}
                onBetClick={(matchId, team, odds) => onBetClick(matchId, team, odds)}
                onMoreMarketsClick={(matchId) => {
                  const game = countryData.games.find((g) => g.id === matchId);
                  if (game) {
                    const queryParams = new URLSearchParams({
                      homeTeam: encodeURIComponent(game.home_team),
                      awayTeam: encodeURIComponent(game.away_team),
                      league: encodeURIComponent(game.league_name),
                      commenceTime: game.commence_time,
                      sport: 'Football'
                    });
                    setLocation(`/more-markets/${game.id}?${queryParams.toString()}`);
                  }
                }}
              />
            </div>
          ))}
        </div>
      )}

    </div>
  );
}

interface CountrySectionProps {
  countryData: CountryFootballData;
  onBetClick: (eventName: string, selection: string, odds: string) => void;
  formatMatchTime: (time: string) => string;
  getOdds: (game: FootballGame) => { home: string; draw: string; away: string };
  isInBetslip?: (eventName: string, selection: string, marketType?: string, externalEventId?: string) => boolean;
  setLocation: (path: string) => void;
}



function CountrySection({ countryData, onBetClick, formatMatchTime, getOdds, isInBetslip, setLocation }: CountrySectionProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden">
      {/* Country Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-4 py-3 bg-card hover:bg-accent transition-colors flex items-center justify-between border-b border-border"
      >
        <div className="flex items-center gap-3">
          <span className="text-2xl">{countryData.flag}</span>
          <h4 className="font-semibold text-foreground">{countryData.country}</h4>
          <span className="text-sm text-muted-foreground">({countryData.games.length} matches)</span>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {/* Games List */}
      {expanded && (
        <div>
          <UnifiedMatchList
            matches={upcomingSorted(
              countryData.games.map((game) => ({
                id: game.id,
                homeTeam: game.home_team,
                awayTeam: game.away_team,
                league: game.league_name,
                commenceTime: game.commence_time,
                homeOdds: getOdds(game).home,
                drawOdds: getOdds(game).draw,
                awayOdds: getOdds(game).away,
                status: game.status,
                isLive: game.isLive,
                eventId: game.id,
                homeLogo: game.home_team_logo,
                awayLogo: game.away_team_logo
              }))
            ).slice(0, 8)}
            onBetClick={(matchId, team, odds) => onBetClick(matchId, team, odds)}
            onMoreMarketsClick={(matchId) => {
              const game = countryData.games.find((g) => g.id === matchId);
              if (game) {
                const queryParams = new URLSearchParams({
                  homeTeam: encodeURIComponent(game.home_team),
                  awayTeam: encodeURIComponent(game.away_team),
                  league: encodeURIComponent(game.league_name),
                  commenceTime: game.commence_time,
                  sport: 'Football'
                });
                setLocation(`/more-markets/${game.id}?${queryParams.toString()}`);
              }
            }}
          />
          
          {countryData.games.length > 8 && (
            <div className="py-4 px-4 border-t border-border">
              <button className="text-sm font-semibold text-foreground hover:opacity-70">
                View all {countryData.games.length} matches
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

