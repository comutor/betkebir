import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { format } from 'date-fns';
import { UnifiedMatchList } from './UnifiedMatchList';
import { byKickoff, isInactiveStatus, isLiveStatus, matchStatusOf } from '@/lib/matchStatus';

interface AllSectionProps {
  selectedDate: Date;
  sport?: string;
  onBetClick: (eventName: string, selection: string, odds: string, matchData?: any) => void;
}

export function AllSection({ selectedDate, sport, onBetClick }: AllSectionProps) {
  const [, setLocation] = useLocation();
  // Format date for API call
  const dateString = format(selectedDate, 'yyyy-MM-dd');
  
  // Fetch all events for the selected date
  const { data: allEvents = [], isLoading } = useQuery<any[]>({
    queryKey: ['/api/events/by-date', dateString],
    queryFn: () => fetch(`/api/events/by-date?date=${dateString}`).then(res => res.json()),
    enabled: !!selectedDate,
    refetchInterval: 60 * 1000, // pick up upcoming→live transitions without a manual reload
  });

  // Filter events by sport if sport is specified
  const events = sport ? allEvents.filter(event => {
    const eventSport = event.sport?.toLowerCase();
    const selectedSport = sport.toLowerCase();
    
    // Handle sport name mappings
    if (selectedSport === 'football' && eventSport === 'football') return true;
    if (selectedSport === 'basketball' && eventSport === 'basketball') return true;
    if (selectedSport === 'tennis' && eventSport === 'tennis') return true;
    if ((selectedSport === 'ice-hockey' || selectedSport === 'hockey') && eventSport === 'ice hockey') return true;
    if (selectedSport === 'american-football' && eventSport === 'american football') return true;
    if (selectedSport === 'baseball' && eventSport === 'baseball') return true;
    
    return false;
  }) : allEvents;

  const formatDate = (date: Date) => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === tomorrow.toDateString()) {
      return 'Tomorrow';
    } else {
      return format(date, 'EEEE, MMMM d');
    }
  };

  if (isLoading) {
    return (
      <div className="py-4">
        <div className="flex items-center justify-center">
          <div className="animate-spin rounded-full h-7 w-7 border-2 border-border border-t-foreground"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-4">
      {/* Date Header */}
      <div className="px-4 mb-6">
        <h2 className="text-lg font-bold text-foreground mb-1">
          All {sport ? sport.charAt(0).toUpperCase() + sport.slice(1).replace('-', ' ') : ''} Matches
        </h2>
        <p className="text-sm text-muted-foreground">
          {formatDate(selectedDate)}
        </p>
      </div>

      {/* Events by Sport */}
      {events.length === 0 ? (
        <div className="px-4 py-4 text-center">
          <p className="text-muted-foreground">No events found for {formatDate(selectedDate)}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Group events by sport */}
          {Object.entries(
            events.reduce((groups: any, event: any) => {
              const sportTitle = event.sport || 'Other';
              if (!groups[sportTitle]) {
                groups[sportTitle] = [];
              }
              groups[sportTitle].push(event);
              return groups;
            }, {})
          ).map(([sportTitle, sportEvents]: [string, any]) => (
            <div key={sportTitle} className="mb-6">
              {/* Sport Header */}
              <div className="px-4 mb-3">
                <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground"></span>
                  {sportTitle}
                  <span className="text-xs text-muted-foreground">({(sportEvents as any[]).length})</span>
                </h3>
              </div>

              {/* Sport Events — live first, then upcoming by kickoff; finished/cancelled drop out */}
              <UnifiedMatchList
                matches={(sportEvents as any[])
                  .map((e: any) => ({ ...e, commenceTime: e.startTime }))
                  .filter((e: any) => !isInactiveStatus(matchStatusOf(e)))
                  .sort((a: any, b: any) => {
                    const al = isLiveStatus(matchStatusOf(a)) ? 0 : 1;
                    const bl = isLiveStatus(matchStatusOf(b)) ? 0 : 1;
                    return al - bl || byKickoff(a, b);
                  })
                  .map((event: any) => ({
                  id: event.id?.toString() || `${event.homeTeam}-${event.awayTeam}`,
                  homeTeam: event.homeTeam,
                  awayTeam: event.awayTeam,
                  league: event.league,
                  commenceTime: event.startTime,
                  homeOdds: event.odds?.home ? parseFloat(event.odds.home.toString()).toFixed(2) : '0.00',
                  drawOdds: event.odds?.draw ? parseFloat(event.odds.draw.toString()).toFixed(2) : undefined,
                  awayOdds: event.odds?.away ? parseFloat(event.odds.away.toString()).toFixed(2) : '0.00',
                  status: event.status,
                  liveMinute: event.currentTime,
                  homeScore: event.homeScore ?? undefined,
                  awayScore: event.awayScore ?? undefined,
                  eventId: event.id?.toString(),
                  externalEventId: event.externalEventId != null ? String(event.externalEventId) : undefined,
                  homeLogo: event.homeTeamLogo,
                  awayLogo: event.awayTeamLogo
                }))}
                onBetClick={(matchId, team, odds, matchData) => onBetClick(matchId, team, odds, matchData)}
                onMoreMarketsClick={(matchId) => {
                  const event = (sportEvents as any[]).find((e: any) => e.id?.toString() === matchId);
                  if (event) {
                    const queryParams = new URLSearchParams({
                      homeTeam: encodeURIComponent(event.homeTeam),
                      awayTeam: encodeURIComponent(event.awayTeam),
                      league: encodeURIComponent(event.league),
                      commenceTime: event.startTime || new Date().toISOString(),
                      sport: event.sport || sport || 'Football'
                    });
                    // The markets API expects the provider (external) event ID
                    const marketsId = event.externalEventId != null ? String(event.externalEventId) : event.id;
                    setLocation(`/more-markets/${marketsId}?${queryParams.toString()}`);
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