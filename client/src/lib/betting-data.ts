export interface FeaturedEvent {
  id: number;
  homeTeam: string;
  awayTeam: string;
  homeScore?: number;
  awayScore?: number;
  sport: string;
  league: string;
  status: 'live' | 'upcoming' | 'finished';
  time: string;
  odds: {
    home: string;
    draw?: string;
    away: string;
  };
}

export interface CasinoGameData {
  id: number;
  name: string;
  category: string;
  jackpotAmount?: string;
  rtp?: string;
  isLive?: boolean;
  gradient: string;
  /** lucide-react icon name */
  icon: string;
}

export interface VirtualSport {
  id: number;
  name: string;
  status: string;
  nextTime?: string;
  matches: {
    teams: string;
    odds: string[];
  }[];
}


export const sampleCasinoGames: CasinoGameData[] = [
  {
    id: 1,
    name: "Diamond Rush",
    category: "slots",
    jackpotAmount: "$2.4M",
    gradient: "from-yellow-400 to-red-500",
    icon: "Gem"
  },
  {
    id: 2,
    name: "Blackjack Classic",
    category: "table_games",
    rtp: "RTP 99.5%",
    gradient: "from-slate-600 to-gray-900",
    icon: "Spade"
  },
  {
    id: 3,
    name: "European Roulette",
    category: "live_dealer",
    isLive: true,
    gradient: "from-red-500 to-gray-900",
    icon: "CircleDashed"
  },
  {
    id: 4,
    name: "Mega Fortune",
    category: "jackpots",
    jackpotAmount: "$8.1M",
    gradient: "from-green-500 to-emerald-600",
    icon: "Crown"
  }
];


export const recentAviatorResults = [
  "3.24x", "1.08x", "5.67x", "2.45x", "1.23x", 
  "8.92x", "1.89x", "1.01x", "4.56x", "2.78x"
];
