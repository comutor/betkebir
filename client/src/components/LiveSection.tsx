import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Loader2, Radio, WifiOff } from "lucide-react";
import { CardGridMatchCard } from "./cardGrid/CardGridMatchCard";
import { LiveStatsPanel } from "./LiveStatsPanel";
import { MatchInsights } from "./MatchInsights";
import { useLiveUpdates } from "@/hooks/useLiveUpdates";

interface LiveEvent {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  homeTeamLogo?: string;
  awayTeamLogo?: string;
  sport: string;
  league: string;
  status?: string;
  startTime?: string;
  currentTime: string;
  odds: {
    home: number;
    draw: number;
    away: number;
  };
}

interface LiveSectionProps {
  sport?: string;
  onBetClick: (eventName: string, selection: string, odds: string) => void;
}

export function LiveSection({ sport, onBetClick }: LiveSectionProps) {
  const queryClient = useQueryClient();
  const [providerStale, setProviderStale] = useState(false);
  const [openStatsId, setOpenStatsId] = useState<string | null>(null);

  // Instant score/odds pushes over WebSocket; HTTP polling is the fallback.
  const { connected } = useLiveUpdates({
    onScoreUpdate: (update) => {
      queryClient.setQueryData<LiveEvent[]>(['/api/live-events'], (prev) => {
        if (!prev) return prev;
        const id = `live-${update.externalEventId}`;
        if (update.status !== 'in_play') {
          return prev.filter((e) => e.id !== id); // finished/left play
        }
        let found = false;
        const next = prev.map((e) =>
          e.id === id
            ? ((found = true),
              { ...e, homeScore: update.homeScore, awayScore: update.awayScore, currentTime: update.currentTime })
            : e
        );
        return found ? next : prev;
      });
      if (update.status === 'in_play') {
        // A match may have just gone live — pick it up promptly
        queryClient.invalidateQueries({ queryKey: ['/api/live-events'] });
      }
    },
    onOddsUpdate: (update) => {
      queryClient.setQueryData<LiveEvent[]>(['/api/live-events'], (prev) => {
        if (!prev) return prev;
        const id = `live-${update.externalEventId}`;
        const byName = new Map(update.outcomes.map((o) => [o.name, o.price]));
        return prev.map((e) =>
          e.id === id
            ? {
                ...e,
                odds: {
                  home: byName.get('home') ?? e.odds?.home,
                  draw: byName.get('draw') ?? e.odds?.draw,
                  away: byName.get('away') ?? e.odds?.away,
                } as LiveEvent['odds'],
              }
            : e
        );
      });
    },
  });

  // HTTP fetch — fast fallback polling when the socket is down, relaxed
  // when connected. Also reads the provider freshness header.
  const { data: allLiveEvents = [], isLoading } = useQuery<LiveEvent[]>({
    queryKey: ['/api/live-events'],
    queryFn: async () => {
      const res = await fetch('/api/live-events');
      setProviderStale(res.headers.get('X-Provider-Status') === 'stale');
      return res.json();
    },
    refetchInterval: connected ? 30000 : 5000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  // Filter live events by sport if sport is specified
  const filteredEvents = sport ? allLiveEvents.filter(event => {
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
  }) : allLiveEvents;

  // Longest-running match first — earliest kickoff leads the live feed.
  const sortedEvents = [...filteredEvents].sort(
    (a, b) => new Date(a.startTime ?? 0).getTime() - new Date(b.startTime ?? 0).getTime()
  );

  if (isLoading) {
    return (
        <div className="flex justify-center items-center gap-2 py-8">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
        <span className="ml-2 text-muted-foreground">Loading live events...</span>
      </div>
    );
  }

  // Show message if no live events
  if (filteredEvents.length === 0) {
    return (
      <div className="text-center py-12">
         <div className="flex items-center justify-center gap-2 mb-4">
           <span className="w-1.5 h-1.5 bg-destructive rounded-full"></span>
           <span className="text-destructive font-semibold text-[11px] uppercase tracking-wide">Live</span>
        </div>
        <h3 className="text-xl font-medium mb-2 text-foreground">No Live Matches</h3>
        <p className="text-muted-foreground">
          {sport ? `No live ${sport} matches at the moment.` : 'No live matches currently in progress.'}
        </p>
        <p className="text-sm text-muted-foreground mt-2">Live matches will appear here during game time</p>
      </div>
    );
  }

  return (
    <div className="py-4">
      <div className="flex items-center justify-between mb-6">
         <h2 className="text-2xl font-bold flex items-center gap-3 text-foreground">
           <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 px-2 py-1 text-[10px] uppercase tracking-wide font-semibold text-destructive">
             <span className="w-1.5 h-1.5 bg-destructive rounded-full" /> Live
           </span>
           <span>{sport ? sport.charAt(0).toUpperCase() + sport.slice(1).replace('-', ' ') : ''} betting</span>
        </h2>
        <div className="text-sm text-muted-foreground flex items-center gap-1.5">
          <Radio className="w-4 h-4" />
          {filteredEvents.length} Live Events
        </div>
      </div>
      
      {providerStale && (
        <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-card border border-border text-sm text-muted-foreground" data-testid="live-feed-delayed">
          <WifiOff className="w-4 h-4" />
          Live feed is delayed — scores and odds may not be current.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {sortedEvents.map((event) => {
          const externalId = event.id.replace(/^live-/, '');
          return (
            <div key={event.id}>
              <CardGridMatchCard
                homeTeam={event.homeTeam}
                awayTeam={event.awayTeam}
                homeLogo={event.homeTeamLogo}
                awayLogo={event.awayTeamLogo}
                league={event.league}
                isLive
                status={event.status ?? 'in_play'}
                liveMinute={event.currentTime || 'LIVE'}
                homeScore={event.homeScore}
                awayScore={event.awayScore}
                homeOdds={event.odds?.home?.toFixed(2)}
                drawOdds={(event.sport?.toLowerCase() === 'basketball' || event.sport?.toLowerCase() === 'ice hockey') ? undefined : event.odds?.draw?.toFixed(2)}
                awayOdds={event.odds?.away?.toFixed(2)}
                eventId={externalId}
                sport={event.sport}
                onBetClick={onBetClick}
              />
              <button
                className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors px-1"
                onClick={() => setOpenStatsId(openStatsId === event.id ? null : event.id)}
                data-testid={`button-stats-${externalId}`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                {openStatsId === event.id ? 'Hide stats' : 'Match stats'}
              </button>
              {openStatsId === event.id && (
                <div className="mt-2 space-y-2">
                  <div className="rounded-xl border border-border bg-card">
                    <LiveStatsPanel externalEventId={externalId} />
                  </div>
                  <div className="-mx-3 sm:-mx-4">
                    <MatchInsights externalEventId={externalId} defaultOpen />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}