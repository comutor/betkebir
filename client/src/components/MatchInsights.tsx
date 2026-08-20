// Match Insights: compact, reusable H2H / Form / Team Stats / Matches panel.
// Purely presentational — all data comes from /api/events/:id/insights.
// Datasets the provider can't supply arrive as null and are hidden.

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart2, ChevronDown } from 'lucide-react';

interface InsightMatch {
  fixtureId: number;
  date: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  result: 'W' | 'D' | 'L';
  opponent: string;
  isHome: boolean;
}

interface MatchInsightsData {
  homeTeam: { id: number; name: string };
  awayTeam: { id: number; name: string };
  h2h: {
    homeWins: number;
    draws: number;
    awayWins: number;
    recent: Array<{
      fixtureId: number;
      date: string;
      homeTeam: string;
      awayTeam: string;
      homeScore: number;
      awayScore: number;
    }>;
  } | null;
  form: { home: Array<'W' | 'D' | 'L'>; away: Array<'W' | 'D' | 'L'> } | null;
  teamStats: Array<{ label: string; home: string; away: string }> | null;
  recentMatches: { home: InsightMatch[]; away: InsightMatch[] } | null;
  predictions: { home: number; draw: number; away: number } | null;
}

const TABS = [
  { id: 'h2h', label: 'Head to Head' },
  { id: 'form', label: 'Form' },
  { id: 'stats', label: 'Team Stats' },
  { id: 'matches', label: 'Matches' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function ResultChip({ r }: { r: 'W' | 'D' | 'L' }) {
  const cls =
    r === 'W'
      ? 'bg-success text-white'
      : r === 'L'
        ? 'bg-destructive text-white'
        : 'bg-muted text-muted-foreground';
  return (
    <span
      className={`inline-grid h-5 w-5 place-items-center rounded-[6px] text-[10px] font-black ${cls}`}
    >
      {r}
    </span>
  );
}

export function MatchInsights({
  externalEventId,
  defaultOpen = false,
}: {
  externalEventId: string;
  /** Start expanded — used where the panel is already behind another toggle (e.g. live stats). */
  defaultOpen?: boolean;
}) {
  const [tab, setTab] = useState<TabId>('h2h');
  const [matchesTeam, setMatchesTeam] = useState<'home' | 'away'>('home');
  const [open, setOpen] = useState(defaultOpen);

  const { data, isLoading, isError } = useQuery<MatchInsightsData>({
    queryKey: [`/api/events/${externalEventId}/insights`],
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="mx-3 sm:mx-4 mt-2 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="h-4 w-16 animate-pulse rounded bg-muted" />
      </div>
    );
  }
  // Nothing real to show → show nothing.
  if (isError || !data) return null;
  const hasAnything =
    data.h2h || data.form || data.teamStats || data.recentMatches || data.predictions;
  if (!hasAnything) return null;

  const availableTabs = TABS.filter((t) =>
    t.id === 'h2h' ? !!data.h2h || !!data.predictions
    : t.id === 'form' ? !!data.form
    : t.id === 'stats' ? !!data.teamStats
    : !!data.recentMatches
  );
  if (availableTabs.length === 0) return null;
  const activeTab = availableTabs.some((t) => t.id === tab) ? tab : availableTabs[0].id;

  const h2hTotal = data.h2h ? data.h2h.homeWins + data.h2h.draws + data.h2h.awayWins : 0;
  const matches =
    data.recentMatches?.[matchesTeam] ?? [];

  return (
    <div className="mx-3 sm:mx-4 mt-2 rounded-2xl border border-border bg-card">
      {/* Stats toggle — panel is collapsed by default */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-[11px] font-semibold">
          <BarChart2 className="h-4 w-4" />
          Stats
        </span>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
      <>
      {/* Tabs — same treatment as the home filter bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-y border-border px-3 pt-1.5 scrollbar-hide">
        {availableTabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded-md px-2.5 py-2 mb-1.5 text-[11px] transition-colors shrink-0 ${
                active
                  ? 'bg-[#191919] text-white font-semibold'
                  : 'text-muted-foreground hover:text-foreground font-medium'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-4">
        {activeTab === 'h2h' && (
          <div className="space-y-4">
            {data.h2h && h2hTotal > 0 && (
              <>
                <div className="grid grid-cols-3 text-center">
                  <div>
                    <div className="text-lg font-black">{data.h2h.homeWins}</div>
                    <div className="truncate text-[10px] font-semibold text-muted-foreground">
                      {data.homeTeam.name}
                    </div>
                  </div>
                  <div>
                    <div className="text-lg font-black">{data.h2h.draws}</div>
                    <div className="text-[10px] font-semibold text-muted-foreground">Draws</div>
                  </div>
                  <div>
                    <div className="text-lg font-black">{data.h2h.awayWins}</div>
                    <div className="truncate text-[10px] font-semibold text-muted-foreground">
                      {data.awayTeam.name}
                    </div>
                  </div>
                </div>
                {/* Proportional H2H bar */}
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="bg-success"
                    style={{ width: `${(data.h2h.homeWins / h2hTotal) * 100}%` }}
                  />
                  <div
                    className="bg-muted-foreground/40"
                    style={{ width: `${(data.h2h.draws / h2hTotal) * 100}%` }}
                  />
                  <div
                    className="bg-foreground"
                    style={{ width: `${(data.h2h.awayWins / h2hTotal) * 100}%` }}
                  />
                </div>
                {data.h2h.recent.length > 0 && (
                  <div className="space-y-1.5">
                    {data.h2h.recent.map((m) => (
                      <div
                        key={m.fixtureId}
                        className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-1.5 text-[11px]"
                      >
                        <span className="w-16 shrink-0 text-muted-foreground">{m.date}</span>
                        <span className="min-w-0 flex-1 truncate text-right font-semibold">
                          {m.homeTeam}
                        </span>
                        <span className="mx-2 shrink-0 rounded bg-background px-1.5 py-0.5 font-black tabular-nums">
                          {m.homeScore}–{m.awayScore}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-semibold">{m.awayTeam}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {data.predictions && (
              <div>
                <div className="mb-1 flex justify-between text-[11px] font-bold">
                  <span>{data.predictions.home}%</span>
                  <span className="text-muted-foreground">{data.predictions.draw}%</span>
                  <span>{data.predictions.away}%</span>
                </div>
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="bg-success" style={{ width: `${data.predictions.home}%` }} />
                  <div
                    className="bg-muted-foreground/40"
                    style={{ width: `${data.predictions.draw}%` }}
                  />
                  <div className="bg-foreground" style={{ width: `${data.predictions.away}%` }} />
                </div>
                <div className="mt-1 text-[10px] text-muted-foreground">
                  Provider win probabilities
                </div>
              </div>
            )}
            {!data.h2h && !data.predictions && (
              <div className="text-center text-xs text-muted-foreground">Data unavailable</div>
            )}
          </div>
        )}

        {activeTab === 'form' && data.form && (
          <div className="space-y-3">
            {(['home', 'away'] as const).map((side) => (
              <div key={side} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-xs font-bold">
                  {side === 'home' ? data.homeTeam.name : data.awayTeam.name}
                </span>
                <span className="flex shrink-0 gap-1">
                  {data.form![side].map((r, i) => (
                    <ResultChip key={i} r={r} />
                  ))}
                </span>
              </div>
            ))}
            <div className="text-[10px] text-muted-foreground">Most recent first</div>
          </div>
        )}

        {activeTab === 'stats' && data.teamStats && (
          <div>
            <div className="mb-2 flex justify-between text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground">
              <span className="max-w-[38%] truncate">{data.homeTeam.name}</span>
              <span className="max-w-[38%] truncate text-right">{data.awayTeam.name}</span>
            </div>
            <div className="space-y-1">
              {data.teamStats.map((s) => (
                <div
                  key={s.label}
                  className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-1.5 text-[11px]"
                >
                  <span className="w-10 shrink-0 font-black tabular-nums">{s.home}</span>
                  <span className="flex-1 text-center text-muted-foreground">{s.label}</span>
                  <span className="w-10 shrink-0 text-right font-black tabular-nums">{s.away}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 text-[10px] text-muted-foreground">
              From each team's recent results
            </div>
          </div>
        )}

        {activeTab === 'matches' && data.recentMatches && (
          <div>
            <div className="mb-3 flex gap-1">
              {(['home', 'away'] as const).map((side) => (
                <button
                  key={side}
                  onClick={() => setMatchesTeam(side)}
                  className={`min-w-0 truncate rounded-md px-2.5 py-1.5 text-[11px] transition-colors ${
                    matchesTeam === side
                      ? 'bg-[#191919] text-white font-semibold'
                      : 'text-muted-foreground hover:text-foreground font-medium'
                  }`}
                >
                  {side === 'home' ? data.homeTeam.name : data.awayTeam.name}
                </button>
              ))}
            </div>
            {matches.length === 0 ? (
              <div className="text-center text-xs text-muted-foreground">Data unavailable</div>
            ) : (
              <div className="space-y-1.5">
                {matches.slice(0, 6).map((m) => (
                  <div
                    key={m.fixtureId}
                    className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-1.5 text-[11px]"
                  >
                    <ResultChip r={m.result} />
                    <span className="w-16 shrink-0 text-muted-foreground">{m.date}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {m.isHome ? 'vs' : '@'} {m.opponent}
                    </span>
                    <span className="shrink-0 rounded bg-background px-1.5 py-0.5 font-black tabular-nums">
                      {m.homeScore}–{m.awayScore}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}
