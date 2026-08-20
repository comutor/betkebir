import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Info, CircleDot, Crown, Goal, Trophy, ArrowLeft } from "lucide-react";
import { VirtualFootballSection } from "./VirtualFootballSection";
import { VirtualHorseRacingSection } from "./VirtualHorseRacingSection";
import { VirtualBasketballSection } from "./VirtualBasketballSection";
import { VirtualTennisSection } from "./VirtualTennisSection";

interface VirtualSectionProps {
  onBetClick: (eventName: string, selection: string, odds: string) => void;
  onBack?: () => void;
}

export function VirtualSection({ onBetClick, onBack }: VirtualSectionProps) {
  const [selectedGame, setSelectedGame] = useState('virtual-football');

  const virtualGames = [
    { 
      id: 'virtual-football', 
      name: 'Virtual Football', 
      icon: CircleDot,
      description: 'Fast-paced virtual football matches every 3 minutes',
      nextMatch: '2 min 30 sec'
    },
    { 
      id: 'virtual-horse-racing', 
      name: 'Virtual Horse Racing', 
      icon: Crown,
      description: 'Exciting horse races with realistic odds',
      nextMatch: '1 min 45 sec'
    },
    { 
      id: 'virtual-basketball', 
      name: 'Virtual Basketball', 
      icon: Goal,
      description: 'Non-stop basketball action',
      nextMatch: '3 min 15 sec'
    },
    { 
      id: 'virtual-tennis', 
      name: 'Virtual Tennis', 
      icon: Trophy,
      description: 'Quick tennis matches',
      nextMatch: '4 min 20 sec'
    }
  ];

  const sampleMatches = [
    {
      id: 1,
      homeTeam: "Virtual FC United",
      awayTeam: "Digital City FC",
      time: "Next: 2:30",
      odds: { home: "2.15", draw: "3.40", away: "2.85" }
    },
    {
      id: 2,
      homeTeam: "Cyber Rangers",
      awayTeam: "Tech Warriors",
      time: "Next: 5:30", 
      odds: { home: "1.95", draw: "3.20", away: "3.10" }
    }
  ];

  return (
    <div className="mx-auto max-w-[720px] space-y-6 px-4 text-foreground sm:px-6">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 border-b border-border pb-4 text-left">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              aria-label="Go back"
              onClick={onBack}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] border border-border text-foreground transition hover:bg-muted"
            >
              <ArrowLeft size={19} strokeWidth={2.1} />
            </button>
          )}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-muted-foreground">betKebir / games</div>
            <h2 className="mt-1 text-[22px] font-black tracking-[-.04em]">Virtual Sports</h2>
          </div>
        </div>
        <p className="max-w-[150px] text-right text-xs leading-4 text-muted-foreground">Fast-paced events, running all day.</p>
      </div>

      {/* Game Selection — same tab treatment as the home page filter bar */}
      <div className="flex w-full items-center border-b border-border">
        <div className="relative min-w-0 flex-1">
          <div className="overflow-x-auto scrollbar-hide">
            <div className="inline-flex items-center gap-1">
              {virtualGames.map((game) => {
                const active = selectedGame === game.id;
                return (
                  <button
                    key={game.id}
                    className={`whitespace-nowrap rounded-md px-2.5 sm:px-3 py-2.5 mb-1.5 text-[11px] sm:text-[12px] transition-colors shrink-0 ${
                      active
                        ? 'bg-[#191919] text-white font-semibold'
                        : 'text-muted-foreground hover:text-foreground font-medium'
                    }`}
                    onClick={() => setSelectedGame(game.id)}
                  >
                    <span className="flex items-center gap-1.5">
                      <game.icon size={12} strokeWidth={2} aria-hidden="true" />
                      {game.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Selected Game Info */}
      {selectedGame && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-semibold text-foreground">
                {virtualGames.find(g => g.id === selectedGame)?.name}
              </h3>
              <p className="text-sm text-muted-foreground">
                {virtualGames.find(g => g.id === selectedGame)?.description}
              </p>
            </div>
            <div className="text-right">
              <div className="text-sm text-muted-foreground">Next Match</div>
              <div className="text-lg font-bold text-foreground">
                {virtualGames.find(g => g.id === selectedGame)?.nextMatch}
              </div>
            </div>
          </div>

          {/* Live Indicator */}
          <div className="flex items-center gap-2 mb-4">
            <div className="h-2 w-2 rounded-full bg-secondary"></div>
            <span className="text-sm text-muted-foreground font-medium">Next event</span>
          </div>
        </div>
      )}

      {/* Virtual Game Content */}
      {selectedGame === 'virtual-football' && (
        <VirtualFootballSection onBetClick={onBetClick} />
      )}
      
      {selectedGame === 'virtual-horse-racing' && (
        <VirtualHorseRacingSection onBetClick={onBetClick} />
      )}
      
      {selectedGame === 'virtual-basketball' && (
        <VirtualBasketballSection onBetClick={onBetClick} />
      )}
      
      {selectedGame === 'virtual-tennis' && (
        <VirtualTennisSection onBetClick={onBetClick} />
      )}
      
      {selectedGame !== 'virtual-football' && selectedGame !== 'virtual-horse-racing' && selectedGame !== 'virtual-basketball' && selectedGame !== 'virtual-tennis' && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-foreground">Upcoming Matches</h3>
          {sampleMatches.map((match) => (
            <div key={match.id} className="bg-muted rounded-2xl border border-border p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="font-medium text-foreground">
                    {match.homeTeam} vs {match.awayTeam}
                  </div>
                  <div className="text-sm text-muted-foreground">{match.time}</div>
                </div>
              </div>
              
              <div className="grid grid-cols-3 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-auto py-2 bg-card border-border text-foreground hover:bg-accent"
                  onClick={() => onBetClick(`${match.homeTeam} vs ${match.awayTeam}`, match.homeTeam, match.odds.home)}
                >
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground">1</div>
                    <div className="font-bold">{match.odds.home}</div>
                  </div>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-auto py-2 bg-card border-border text-foreground hover:bg-accent"
                  onClick={() => onBetClick(`${match.homeTeam} vs ${match.awayTeam}`, "Draw", match.odds.draw)}
                >
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground">X</div>
                    <div className="font-bold">{match.odds.draw}</div>
                  </div>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-auto py-2 bg-card border-border text-foreground hover:bg-accent"
                  onClick={() => onBetClick(`${match.homeTeam} vs ${match.awayTeam}`, match.awayTeam, match.odds.away)}
                >
                  <div className="text-center">
                    <div className="text-xs text-muted-foreground">2</div>
                    <div className="font-bold">{match.odds.away}</div>
                  </div>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Info Banner */}
       <div className="rounded-2xl border border-border bg-muted p-4">
        <div className="flex items-start gap-3">
           <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary">
            <Info className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <h4 className="font-medium text-foreground mb-1">Virtual Sports Info</h4>
            <p className="text-sm text-muted-foreground">
              Virtual sports use advanced algorithms to simulate real sporting events. 
              Results are generated randomly and fairly, with matches running continuously 24/7.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}