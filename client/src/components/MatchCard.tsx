import { CardGridMatchCard } from './cardGrid/CardGridMatchCard';

interface MatchCardProps {
  homeTeam: string;
  awayTeam: string;
  league: string;
  time?: string;
  date?: string;
  commenceTime?: string;
  status?: string;
  liveMinute?: string;
  homeScore?: number | string;
  awayScore?: number | string;
  homeOdds: string;
  drawOdds?: string;
  awayOdds: string;
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
  eventId: string;
  sport?: string;
  homeLogo?: string;
  awayLogo?: string;
}

export function MatchCard({
  homeTeam,
  awayTeam,
  league,
  time,
  date,
  commenceTime,
  status,
  liveMinute,
  homeScore,
  awayScore,
  homeOdds,
  drawOdds,
  awayOdds,
  onBetClick,
  eventId,
  sport,
  homeLogo,
  awayLogo,
}: MatchCardProps) {
  const timeLabel = commenceTime ? undefined : (date && time ? `${date} ${time}` : time);

  return (
    <CardGridMatchCard
      homeTeam={homeTeam}
      awayTeam={awayTeam}
      homeLogo={homeLogo}
      awayLogo={awayLogo}
      league={league}
      commenceTime={commenceTime}
      timeLabel={timeLabel}
      status={status}
      liveMinute={liveMinute}
      homeScore={homeScore}
      awayScore={awayScore}
      homeOdds={homeOdds}
      drawOdds={drawOdds}
      awayOdds={awayOdds}
      eventId={eventId}
      sport={sport}
      onBetClick={onBetClick}
    />
  );
}
