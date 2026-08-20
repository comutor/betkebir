import { CardGridMatchCard } from './cardGrid/CardGridMatchCard';
import { upcomingSorted } from '@/lib/matchStatus';

interface Match {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  commenceTime: string;
  homeOdds: string;
  awayOdds: string;
  drawOdds?: string;
  status?: string;
  isLive?: boolean;
  liveMinute?: string;
  homeScore?: number | string;
  awayScore?: number | string;
  eventId?: string;
  externalEventId?: string;
  homeLogo?: string;
  awayLogo?: string;
}

interface UnifiedMatchListProps {
  matches: Match[];
  /**
   * Upcoming shelf mode: only UPCOMING fixtures, sorted by kickoff time
   * ascending. Live/finished matches drop out of the shelf automatically
   * (live ones belong to the Live feed).
   */
  upcomingOnly?: boolean;
  onBetClick?: (matchId: string, team: string, odds: string, matchData?: any) => void;
  onMoreMarketsClick?: (matchId: string) => void;
}

export function UnifiedMatchList({ matches = [], upcomingOnly = false, onBetClick, onMoreMarketsClick }: UnifiedMatchListProps) {
  let valid = matches.filter(match => match && match.id);
  if (upcomingOnly) valid = upcomingSorted(valid);

  if (valid.length === 0) {
    return (
      <div className="bg-muted rounded-2xl p-8 text-center mx-4">
        <p className="text-muted-foreground">No matches available at the moment</p>
      </div>
    );
  }

  return (
    <div className="px-4 space-y-2.5">
      {valid.map((match) => (
        <CardGridMatchCard
          key={match.id}
          homeTeam={match.homeTeam}
          awayTeam={match.awayTeam}
          league={match.league}
          commenceTime={match.commenceTime}
          homeOdds={match.homeOdds}
          drawOdds={match.drawOdds}
          awayOdds={match.awayOdds}
          homeLogo={match.homeLogo}
          awayLogo={match.awayLogo}
          status={match.status}
          isLive={match.isLive}
          liveMinute={match.liveMinute}
          homeScore={match.homeScore}
          awayScore={match.awayScore}
          eventId={match.externalEventId != null ? String(match.externalEventId) : String(match.id)}
          onBetClick={(eventName, team, odds, matchData) => onBetClick?.(eventName, team, odds, matchData)}
          onMoreMarkets={onMoreMarketsClick ? () => onMoreMarketsClick(match.id) : undefined}
        />
      ))}
    </div>
  );
}
