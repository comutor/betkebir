import { useQuery } from "@tanstack/react-query";
import { Loader2, Clock } from "lucide-react";
import { useLocation } from "wouter";
import { UnifiedMatchList } from "./UnifiedMatchList";

interface UpcomingMatch {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  sport: string;
  status?: string;
  commence_time?: string;
  home_team_logo?: string;
  away_team_logo?: string;
  odds: {
    home: string;
    draw?: string;
    away: string;
  };
}

interface FeaturedMatchesProps {
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}

/** Upcoming-matches shelf: earliest kickoff first, upcoming fixtures only. */
export function FeaturedMatches({ onBetClick }: FeaturedMatchesProps) {
  const [, setLocation] = useLocation();
  const { data: upcomingMatches, isLoading } = useQuery<UpcomingMatch[]>({
    queryKey: ['/api/featured-matches'],
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000, // drop matches from the shelf soon after kickoff
  });

  if (isLoading) {
    return (
      <div className="w-full py-2">
        <h2 className="text-xl font-black tracking-tight text-foreground mb-4">Upcoming Matches</h2>
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-foreground" />
          <span className="ml-2 text-muted-foreground">Loading upcoming matches...</span>
        </div>
      </div>
    );
  }

  if (!upcomingMatches || upcomingMatches.length === 0) {
    return null;
  }

  return (
    <div className="w-full py-2">
      <h2 className="text-xl font-black tracking-tight text-foreground mb-4 flex items-center gap-2">
        <Clock size={20} className="text-foreground" />
        Upcoming Matches
      </h2>

      <UnifiedMatchList
        upcomingOnly
        matches={upcomingMatches.map((match) => ({
          id: match.id,
          homeTeam: match.homeTeam,
          awayTeam: match.awayTeam,
          league: match.league,
          commenceTime: match.commence_time || '',
          homeOdds: match.odds.home,
          drawOdds: match.odds.draw,
          awayOdds: match.odds.away,
          status: match.status,
          eventId: match.id,
          externalEventId: match.id,
          homeLogo: match.home_team_logo,
          awayLogo: match.away_team_logo
        }))}
        onBetClick={(matchId, team, odds, matchData) => onBetClick(matchId, team, odds, matchData)}
        onMoreMarketsClick={(matchId) => {
          const match = upcomingMatches.find(m => m.id === matchId);
          if (match) {
            const params = new URLSearchParams({
              homeTeam: match.homeTeam,
              awayTeam: match.awayTeam,
              league: match.league,
              sport: match.sport.toLowerCase(),
              commenceTime: match.commence_time || ''
            });
            setLocation(`/more-markets/${match.id}?${params.toString()}`);
          }
        }}
      />
    </div>
  );
}
