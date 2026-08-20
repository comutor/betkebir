import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Play, Clock, Trophy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

interface VirtualMatch {
  id: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  startTime: string;
  odds: {
    home: string;
    draw: string;
    away: string;
  };
  status: 'upcoming' | 'live' | 'finished';
  minute?: number;
  score?: {
    home: number;
    away: number;
  };
}

interface VirtualFootballSectionProps {
  onBetClick: (eventName: string, selection: string, odds: string) => void;
}

export function VirtualFootballSection({ onBetClick }: VirtualFootballSectionProps) {
  const [, setLocation] = useLocation();
  const [matches, setMatches] = useState<VirtualMatch[]>([]);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeTab, setActiveTab] = useState<'live' | 'next' | 'results'>('live');

  // Generate virtual matches
  useEffect(() => {
    const generateMatches = () => {
      const teams = [
        "Real Madrid", "Barcelona", "Manchester United", "Liverpool", "Chelsea",
        "Arsenal", "Manchester City", "Bayern Munich", "PSG", "Juventus",
        "AC Milan", "Inter Milan", "Atletico Madrid", "Borussia Dortmund",
        "Ajax", "Tottenham", "Leicester City", "Valencia", "Napoli", "AS Roma"
      ];

      const leagues = [
        "Virtual Premier League",
        "Virtual La Liga", 
        "Virtual Serie A",
        "Virtual Bundesliga",
        "Virtual Champions League"
      ];

      const newMatches: VirtualMatch[] = [];
      const now = new Date();

      // Generate 8 matches with different start times
      for (let i = 0; i < 8; i++) {
        const homeTeamIndex = Math.floor(Math.random() * teams.length);
        let awayTeamIndex = Math.floor(Math.random() * teams.length);
        while (awayTeamIndex === homeTeamIndex) {
          awayTeamIndex = Math.floor(Math.random() * teams.length);
        }

        let startTime: Date, status: 'upcoming' | 'live' | 'finished';
        if (i < 2) {
          // Past matches (finished)
          startTime = new Date(now.getTime() - ((2 - i) * 3 * 60 * 1000));
          status = 'finished';
        } else if (i === 2) {
          // Current live match
          startTime = new Date(now.getTime() - (1 * 60 * 1000)); // Started 1 minute ago
          status = 'live';
        } else {
          // Future matches
          startTime = new Date(now.getTime() + ((i - 2) * 3 * 60 * 1000));
          status = 'upcoming';
        }

        newMatches.push({
          id: `virtual-${i}`,
          homeTeam: teams[homeTeamIndex],
          awayTeam: teams[awayTeamIndex],
          league: leagues[Math.floor(Math.random() * leagues.length)],
          startTime: startTime.toISOString(),
          odds: {
            home: (1.5 + Math.random() * 2).toFixed(2),
            draw: (2.8 + Math.random() * 1.4).toFixed(2),
            away: (1.5 + Math.random() * 2).toFixed(2)
          },
          status,
          minute: status === 'live' ? Math.floor(Math.random() * 90) + 1 : undefined,
          score: (status === 'live' || status === 'finished') ? {
            home: Math.floor(Math.random() * 4),
            away: Math.floor(Math.random() * 4)
          } : undefined
        });
      }

      setMatches(newMatches);
    };

    generateMatches();
    const interval = setInterval(generateMatches, 60000); // Refresh every minute

    return () => clearInterval(interval);
  }, []);

  // Update current time
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatTime = (timeString: string) => {
    const time = new Date(timeString);
    return time.toLocaleTimeString('en-US', { 
      hour: '2-digit', 
      minute: '2-digit',
      hour12: false 
    });
  };

  const getTimeUntilMatch = (timeString: string) => {
    const matchTime = new Date(timeString);
    const diff = matchTime.getTime() - currentTime.getTime();
    const minutes = Math.floor(diff / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    
    if (diff <= 0) return "LIVE";
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const getNextMatchTime = () => {
    const nextMatch = matches.find(m => m.status === 'upcoming');
    return nextMatch ? getTimeUntilMatch(nextMatch.startTime) : "Loading...";
  };

  const filteredMatches = matches.filter(match => {
    if (activeTab === 'live') return match.status === 'live';
    if (activeTab === 'next') return match.status === 'upcoming';
    if (activeTab === 'results') return match.status === 'finished';
    return false;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center space-x-2">
          <Play className="h-5 w-5 text-foreground" />
          <h2 className="text-lg font-black tracking-[-.03em] text-foreground">Virtual Football</h2>
        </div>
        <div className="text-xs text-muted-foreground">
          Matches every 3 minutes
        </div>
      </div>

      {/* Navigation Tabs - dark pill bar */}
      <div className="flex items-center gap-1 rounded-full bg-primary p-1.5">
        <button
          onClick={() => setActiveTab('live')}
          className={`flex-1 py-2 px-3 rounded-full text-sm font-medium transition-colors ${
            activeTab === 'live'
              ? 'bg-secondary text-secondary-foreground font-bold'
               : 'text-primary-foreground/60 hover:text-primary-foreground'
          }`}
        >
          Live
        </button>
        <button
          onClick={() => setActiveTab('next')}
          className={`flex-1 py-2 px-3 rounded-full text-sm font-medium transition-colors ${
            activeTab === 'next'
              ? 'bg-secondary text-secondary-foreground font-bold'
              : 'text-primary-foreground/60 hover:text-primary-foreground'
          }`}
        >
          <span>Next (</span>
          <span>{getNextMatchTime()}</span>
          <span>)</span>
        </button>
        <button
          onClick={() => setActiveTab('results')}
          className={`flex-1 py-2 px-3 rounded-full text-sm font-medium transition-colors ${
            activeTab === 'results'
              ? 'bg-secondary text-secondary-foreground font-bold'
              : 'text-primary-foreground/60 hover:text-primary-foreground'
          }`}
        >
          Results
        </button>
      </div>

      <div className="grid gap-3">
        {filteredMatches.map((match) => (
          <div key={match.id} className="rounded-2xl border border-border bg-card p-4">
            {/* League and Time */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                <Trophy className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{match.league}</span>
              </div>
              <div className="flex items-center space-x-2">
                {match.status === 'live' ? (
                  <div className="flex items-center space-x-1">
                    <div className="w-2 h-2 bg-secondary rounded-full animate-pulse"></div>
                    <span className="text-xs text-secondary font-medium">
                      {match.minute}'
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center space-x-1">
                    <Clock className="h-3 w-3 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">
                      {getTimeUntilMatch(match.startTime)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Teams and Score */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-foreground font-medium">{match.homeTeam}</span>
                  {match.score && (
                    <span className="text-lg font-bold text-foreground">{match.score.home}</span>
                  )}
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-foreground font-medium">{match.awayTeam}</span>
                  {match.score && (
                    <span className="text-lg font-bold text-foreground">{match.score.away}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Betting Options or Result Info */}
            {match.status === 'upcoming' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-muted border-border text-foreground hover:bg-accent"
                    onClick={() => onBetClick(
                      `${match.homeTeam} vs ${match.awayTeam}`,
                      `${match.homeTeam} Win`,
                      match.odds.home
                    )}
                  >
                    <div className="text-center">
                      <div className="text-xs">1</div>
                      <div className="font-bold">{match.odds.home}</div>
                    </div>
                  </Button>
                  
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-muted border-border text-foreground hover:bg-accent"
                    onClick={() => onBetClick(
                      `${match.homeTeam} vs ${match.awayTeam}`,
                      "Draw",
                      match.odds.draw
                    )}
                  >
                    <div className="text-center">
                      <div className="text-xs">X</div>
                      <div className="font-bold">{match.odds.draw}</div>
                    </div>
                  </Button>
                  
                  <Button
                    variant="outline"
                    size="sm"
                    className="bg-muted border-border text-foreground hover:bg-accent"
                    onClick={() => onBetClick(
                      `${match.homeTeam} vs ${match.awayTeam}`,
                      `${match.awayTeam} Win`,
                      match.odds.away
                    )}
                  >
                    <div className="text-center">
                      <div className="text-xs">2</div>
                      <div className="font-bold">{match.odds.away}</div>
                    </div>
                  </Button>
                </div>
                
                {/* More Markets Button */}
                <div className="flex justify-center">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-foreground hover:bg-accent px-4 text-xs font-medium"
                    onClick={() => {
                      const queryParams = new URLSearchParams({
                        homeTeam: encodeURIComponent(match.homeTeam),
                        awayTeam: encodeURIComponent(match.awayTeam),
                        league: encodeURIComponent(match.league),
                        commenceTime: match.startTime,
                        sport: 'Football'
                      });
                      setLocation(`/more-markets/virtual-${match.id}?${queryParams.toString()}`);
                    }}
                  >
                    +25
                  </Button>
                </div>
              </div>
            )}

            {match.status === 'live' && (
              <div className="mt-2 text-center">
                <span className="text-xs text-muted-foreground">
                  Live betting disabled - match in progress
                </span>
              </div>
            )}

            {match.status === 'finished' && match.score && (
              <div className="mt-2 text-center">
                <div className="text-xs text-secondary font-medium">
                  Final Result: {match.score.home > match.score.away ? match.homeTeam : 
                              match.score.away > match.score.home ? match.awayTeam : 'Draw'} Won
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="text-center pt-4">
        <div className="text-xs text-muted-foreground">
          Next match starts in <span className="text-foreground">{getTimeUntilMatch(matches[1]?.startTime || new Date().toISOString())}</span>
        </div>
      </div>
    </div>
  );
}