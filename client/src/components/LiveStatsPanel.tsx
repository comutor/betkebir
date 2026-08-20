import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";

interface StatRow {
  name: string;
  home: number | string | null;
  away: number | string | null;
}

/** Home-vs-away match statistics for one live event (corners, shots, ...). */
export function LiveStatsPanel({ externalEventId }: { externalEventId: string }) {
  const { data: stats = [], isLoading } = useQuery<StatRow[]>({
    queryKey: [`/api/live-events/${externalEventId}/stats`],
    queryFn: () =>
      fetch(`/api/live-events/${externalEventId}/stats`).then((res) =>
        res.ok ? res.json() : []
      ),
    refetchInterval: 15000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-3 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading stats...
      </div>
    );
  }

  if (stats.length === 0) {
    return (
      <div className="py-3 text-center text-sm text-muted-foreground">
        No stats available yet for this match.
      </div>
    );
  }

  return (
    <div className="px-3 py-2 space-y-1.5" data-testid="live-stats-panel">
      {stats.map((s) => (
        <div key={s.name} className="flex items-center text-sm">
          <span className="w-12 text-left font-medium text-foreground">
            {s.home ?? "–"}
          </span>
          <span className="flex-1 text-center text-muted-foreground">{s.name}</span>
          <span className="w-12 text-right font-medium text-foreground">
            {s.away ?? "–"}
          </span>
        </div>
      ))}
    </div>
  );
}
