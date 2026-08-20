import { useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBetslip } from '@/hooks/useBetslip';
import { useOpenBetsCount } from '@/hooks/useOpenBetsCount';
import { formatBetSelection } from '@/lib/formatBetSelection';
import { TopNavigation } from '@/components/TopNavigation';
import { MatchInsights } from '@/components/MatchInsights';
import { BottomNavigation } from '@/components/BottomNavigation';
import { TeamBadge } from '@/components/cardGrid/TeamBadge';
import { OddsButton } from '@/components/markets/OddsButton';
import { MarketCategoryTabs } from '@/components/markets/MarketCategoryTabs';
import { MarketSection, MarketOddsGrid } from '@/components/markets/MarketSection';

/**
 * More Markets page — renders ONLY real, server-backed markets for an event
 * (fetched from the ingestion store, the same data bet placement validates
 * against). No fabricated odds: markets the provider doesn't supply are shown
 * as "coming soon" and cannot be added to the betslip.
 */

interface EventMarketsResponse {
  event: {
    externalEventId: string;
    homeTeam: string;
    awayTeam: string;
    homeTeamLogo?: string;
    awayTeamLogo?: string;
    league: string;
    sport: string;
    status: string;
    startTime: string;
  };
  markets: {
    marketType: string;
    marketName: string;
    displayCategory: string;
    outcomes: { name: string; price: number }[];
  }[];
}

export function MoreMarkets() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const eventId = params.eventId;
  const { addToBetslip, isInBetslip, count: betslipCount } = useBetslip();
  const [activeCategory, setActiveCategory] = useState('All');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  // Correct-score sections: compact grid (scores up to 4:4) by default
  const [showAllScores, setShowAllScores] = useState<Record<string, boolean>>({});

  // Same session as Home so the shared top/bottom navs show real state.
  const { data: authData } = useQuery<{ user?: any } | null>({
    queryKey: ['/api/auth/me', 'more-markets'],
    queryFn: async () => {
      const res = await fetch('/api/auth/me', { credentials: 'include' }).catch(() => null);
      if (!res || !res.ok) return null;
      return res.json().catch(() => null);
    },
    staleTime: 60_000,
  });
  const user = authData?.user;
  const isLoggedIn = !!user;
  const openBetsCount = useOpenBetsCount(isLoggedIn);

  // Nav actions can't run on this page — send the user back to Home with a
  // flag/tab so Home opens the right thing on arrival.
  const goHomeWithTab = (tab: string) => {
    sessionStorage.setItem('home:activeTab', tab);
    setLocation('/');
  };
  const goHomeWithFlag = (flag: string) => {
    sessionStorage.setItem(flag, '1');
    setLocation('/');
  };

  const { data, isLoading, isError } = useQuery<EventMarketsResponse>({
    queryKey: [`/api/events/${eventId}/markets`],
    enabled: !!eventId,
  });

  // Go back to wherever the user came from (preserves their tab/scroll);
  // fall back to home if the page was opened directly.
  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      setLocation('/');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-foreground">Loading match details...</div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <div className="text-foreground">Match not found</div>
        <Button variant="outline" onClick={handleBack}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to matches
        </Button>
      </div>
    );
  }

  const { event, markets } = data;
  const eventName = `${event.homeTeam} vs ${event.awayTeam}`;
  const matchDate = new Date(event.startTime);
  const dateStr = matchDate.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  const timeStr = matchDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const handleOddsClick = (
    market: EventMarketsResponse['markets'][number],
    outcome: { name: string; price: number },
    displayLabel?: string
  ) => {
    addToBetslip({
      eventName,
      selection: outcome.name,
      displayLabel: displayLabel && displayLabel !== outcome.name ? displayLabel : undefined,
      odds: outcome.price.toFixed(2),
      externalEventId: event.externalEventId,
      marketType: market.marketType,
      marketName: market.marketName,
      homeTeam: event.homeTeam,
      awayTeam: event.awayTeam,
      league: event.league,
      commenceTime: event.startTime,
    });
  };

  // Category tabs — computed purely from the markets the server returned;
  // categories with zero markets simply don't appear.
  const categories: string[] = [];
  const counts: Record<string, number> = {};
  for (const m of markets) {
    if (!counts[m.displayCategory]) {
      counts[m.displayCategory] = 0;
      categories.push(m.displayCategory);
    }
    counts[m.displayCategory]++;
  }
  const tabs = [
    { id: 'All', count: markets.length },
    ...categories.map((c) => ({ id: c, count: counts[c] })),
  ];
  const active = tabs.some((t) => t.id === activeCategory) ? activeCategory : 'All';

  const TeamLine = ({ name, logo }: { name: string; logo?: string }) => (
    <div className="flex items-center gap-2.5 min-w-0">
      <TeamBadge name={name} logo={logo} size={24} dark />
      <span className="min-w-0 truncate text-[22px] leading-tight font-extrabold tracking-[-.025em]">
        {name}
      </span>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-background pb-24">
      <TopNavigation
        activeTab=""
        onTabChange={goHomeWithTab}
        userBalance={user?.balance ?? '0.00'}
        userCountry={user?.country ?? ''}
        isLoggedIn={isLoggedIn}
        onMenuToggle={() => goHomeWithFlag('home:openMenu')}
        onSignupClick={() => goHomeWithFlag('home:openSignup')}
        onLoginClick={() => goHomeWithFlag('home:openLogin')}
        onDepositClick={() => goHomeWithFlag('home:openDeposit')}
        hideSportsRow
      />

      <div className="pt-[var(--top-nav-h,76px)]">
      {/* Header */}
      <div className="bg-[#151515] px-3 sm:px-4 pt-3 pb-4 text-white">
        <div className="flex items-center justify-between mb-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleBack}
            className="text-white/80 hover:bg-[#292929] hover:text-white p-2 -ml-2 focus-visible:ring-white/60"
          >
            <ArrowLeft className="w-5 h-5 mr-2" />
            Back
          </Button>
          <div className="text-white text-center">
            <div className="text-[13px] font-semibold tabular-nums">
              {timeStr} {dateStr}
            </div>
          </div>
          <div className="w-20" />
        </div>

        <div className="mb-3 space-y-1.5">
          <TeamLine name={event.homeTeam} logo={event.homeTeamLogo} />
          <TeamLine name={event.awayTeam} logo={event.awayTeamLogo} />
        </div>

        <div className="text-[#999] text-[11px]">
          <span className="capitalize">{event.sport} <span className="text-[#555]">/</span> </span>
          <span>{event.league}</span>
        </div>
      </div>

      {/* Match Insights — compact, above the betting markets */}
      <MatchInsights externalEventId={event.externalEventId} />

      {markets.length > 0 && (
        <MarketCategoryTabs tabs={tabs} active={active} onChange={setActiveCategory} />
      )}

      {/* Real markets only */}
      <div className="px-3 sm:px-4 pt-2 pb-6 space-y-2.5">
        {markets.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-6 text-center">
            <p className="text-foreground font-medium">Markets temporarily unavailable</p>
            <p className="text-sm text-muted-foreground mt-1">
              Odds for this match are not available right now. Please check back soon.
            </p>
          </div>
        ) : (
          (() => {
            type Market = EventMarketsResponse['markets'][number];
            const visible = markets.filter(
              (m) =>
                active === 'All' ||
                m.displayCategory === active ||
                !markets.some((x) => x.displayCategory === active)
            );

            // Group line-based markets ('sm-<id>-<line>') into one section
            // per market family, betPawa-style: rows of Over X.X / Under X.X.
            interface Section {
              key: string;
              title: string;
              category: string;
              rows: { market: Market; line: number | null }[];
            }
            const sections: Section[] = [];
            const byGroup = new Map<string, Section>();
            for (const m of visible) {
              const lineMatch = m.marketType.match(/^(sm-\d+)-([+-]?\d+(?:\.\d+)?)$/);
              if (lineMatch) {
                const groupKey = lineMatch[1];
                const line = parseFloat(lineMatch[2]);
                // Standard goal totals (family 80) present only .5 lines —
                // whole/quarter lines belong to the Alternative sections.
                // Presentation-only: we never invent lines the provider
                // didn't send.
                if (groupKey === 'sm-80' && Math.abs((line * 2) % 2) !== 1) {
                  continue;
                }
                let sec = byGroup.get(groupKey);
                if (!sec) {
                  sec = {
                    key: groupKey,
                    title: m.marketName.replace(/\s*[+-]?\d+(?:\.\d+)?\s*$/, '').trim(),
                    category: m.displayCategory,
                    rows: [],
                  };
                  byGroup.set(groupKey, sec);
                  sections.push(sec);
                }
                sec.rows.push({ market: m, line });
              } else {
                sections.push({
                  key: m.marketType,
                  title: m.marketName,
                  category: m.displayCategory,
                  rows: [{ market: m, line: null }],
                });
              }
            }
            for (const sec of sections) {
              sec.rows.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
            }

            const oddsButton = (
              market: Market,
              outcome: { name: string; price: number },
              label: string,
              layout: 'stacked' | 'row'
            ) => (
              <OddsButton
                key={`${market.marketType}:${outcome.name}`}
                label={label}
                odds={outcome.price.toFixed(2)}
                layout={layout}
                active={isInBetslip(eventName, outcome.name, market.marketType, event.externalEventId)}
                onClick={() => handleOddsClick(market, outcome, label)}
              />
            );

            return sections.map((sec) => (
              <MarketSection
                key={sec.key}
                title={sec.title}
                category={sec.category}
                collapsed={!!collapsed[sec.key]}
                onToggle={() =>
                  setCollapsed((c) => ({ ...c, [sec.key]: !c[sec.key] }))
                }
              >
                {sec.rows.map(({ market, line }) => {
                  const threeWay = line === null && market.outcomes.length === 3;
                  const layout: 'stacked' | 'row' = threeWay ? 'stacked' : 'row';

                  // Handicap families: the stored line is the HOME line;
                  // the away side's real line is its mirror.
                  const famMatch = market.marketType.match(/^sm-(\d+)/);
                  const famId = famMatch ? parseInt(famMatch[1], 10) : null;
                  // Asian (2-way): each side has a mirrored line — away shows
                  // the negated home line. European (3-way): ONE shared line
                  // applies to the home team for all outcomes — never mirror.
                  const isAsianH = famId !== null && [6, 26, 104, 106].includes(famId);
                  const isEuroH = famId !== null && [32, 56, 94, 96].includes(famId);
                  const isHandicap = isAsianH || isEuroH;
                  const fmtLine = (n: number) => (n > 0 ? `+${n}` : `${n}`);
                  const handicapLabel = (name: string) => {
                    if (isEuroH) return `${name} (${fmtLine(line as number)})`;
                    const l = name.trim().toLowerCase();
                    const isAway = l === '2' || l === 'away';
                    const sideLine = isAway ? -(line as number) : (line as number);
                    return `${name} (${fmtLine(sideLine)})`;
                  };

                  // Correct-score families: compact grid up to 4:4, with a
                  // toggle revealing the remaining provider scores.
                  const isCorrectScore =
                    famId !== null && [30, 57, 58, 59].includes(famId) &&
                    market.outcomes.every((o) => /^\d+:\d+$/.test(o.name.trim()));
                  if (isCorrectScore) {
                    const parsed = market.outcomes
                      .map((o) => {
                        const [h, a] = o.name.trim().split(':').map(Number);
                        return { o, h, a };
                      })
                      .sort((x, y) => x.h - y.h || x.a - y.a);
                    const main = parsed.filter((p) => p.h <= 4 && p.a <= 4);
                    const extra = parsed.filter((p) => p.h > 4 || p.a > 4);
                    const expanded = !!showAllScores[market.marketType];
                    const shown = expanded ? parsed : main;
                    return (
                      <div key={market.marketType}>
                        <MarketOddsGrid count={2}>
                          {shown.map(({ o }) => oddsButton(market, o, o.name, 'row'))}
                        </MarketOddsGrid>
                        {extra.length > 0 && (
                          <button
                            className="w-full mt-2 py-2 text-sm font-medium text-muted-foreground hover:text-foreground border border-border rounded-lg"
                            onClick={() =>
                              setShowAllScores((s) => ({
                                ...s,
                                [market.marketType]: !expanded,
                              }))
                            }
                          >
                            {expanded
                              ? 'Show fewer scores'
                              : `Other scores (${extra.length})`}
                          </button>
                        )}
                      </div>
                    );
                  }

                  return (
                    <MarketOddsGrid
                      key={market.marketType}
                      count={line !== null ? Math.min(market.outcomes.length, 3) : market.outcomes.length}
                    >
                      {market.outcomes.map((outcome) =>
                        oddsButton(
                          market,
                          outcome,
                          line !== null
                            ? isHandicap
                              ? handicapLabel(outcome.name)
                              : `${outcome.name} ${line}`
                            : formatBetSelection(
                                {
                                  selection: outcome.name,
                                  marketName: market.marketName,
                                  marketType: market.marketType,
                                  homeTeam: event.homeTeam,
                                  awayTeam: event.awayTeam,
                                },
                                { compact: true }
                              ),
                          layout
                        )
                      )}
                    </MarketOddsGrid>
                  );
                })}
              </MarketSection>
            ));
          })()
        )}
      </div>
      </div>

      <BottomNavigation
        activeTab=""
        onTabChange={goHomeWithTab}
        onBetslipOpen={() => goHomeWithFlag('home:openBetslip')}
        onMenuOpen={() => goHomeWithFlag('home:openMenu')}
        onSignupClick={() => goHomeWithFlag('home:openSignup')}
        betslipCount={betslipCount}
        openBetsCount={openBetsCount}
        isLoggedIn={isLoggedIn}
      />
    </div>
  );
}

export default MoreMarkets;
