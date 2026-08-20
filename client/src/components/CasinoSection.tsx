import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CasinoGameData, sampleCasinoGames } from "@/lib/betting-data";
import { Spade, Club, UserRound, Dices, Gamepad2, ArrowLeft } from "lucide-react";

const categoryIcons: Record<string, typeof Spade> = {
  slots: Spade,
  table_games: Club,
  live_dealer: UserRound,
  jackpots: Dices,
};

export function CasinoSection({ onBack }: { onBack?: () => void }) {
  const [activeCategory, setActiveCategory] = useState('slots');

  const casinoCategories = [
    { id: 'slots', name: 'Slots', icon: Spade },
    { id: 'table_games', name: 'Table Games', icon: Club },
    { id: 'live_dealer', name: 'Live Dealer', icon: UserRound },
    { id: 'jackpots', name: 'Jackpots', icon: Dices }
  ];

  const filteredGames = sampleCasinoGames.filter(game => 
    activeCategory === 'slots' || game.category === activeCategory
  );

  return (
    <div className="mx-auto max-w-[720px] px-4 py-5 text-foreground sm:px-6">
      <div className="mb-5 flex items-center gap-3 border-b border-border pb-4">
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
          <h2 className="mt-1 text-[22px] font-black tracking-[-.04em]">Casino</h2>
        </div>
      </div>

      {/* Casino Categories — same tab treatment as the home page filter bar */}
      <div className="mb-6 flex w-full items-center border-b border-border">
        <div className="relative min-w-0 flex-1">
          <div className="overflow-x-auto scrollbar-hide">
            <div className="inline-flex items-center gap-1">
              {casinoCategories.map((category) => {
                const Icon = category.icon;
                const active = activeCategory === category.id;
                return (
                  <button
                    key={category.id}
                    className={`whitespace-nowrap rounded-md px-2.5 sm:px-3 py-2.5 mb-1.5 text-[11px] sm:text-[12px] transition-colors shrink-0 ${
                      active
                        ? 'bg-[#191919] text-white font-semibold'
                        : 'text-muted-foreground hover:text-foreground font-medium'
                    }`}
                    onClick={() => setActiveCategory(category.id)}
                  >
                    <span className="flex items-center gap-1.5">
                      <Icon size={12} strokeWidth={2} aria-hidden="true" />
                      {category.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Featured Games */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {filteredGames.map((game) => {
          const Icon = categoryIcons[game.category] || Gamepad2;
          return (
            <div key={game.id} className="cursor-pointer overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground/40">
              <div className="flex h-28 items-center justify-center border-b border-border bg-muted">
                <Icon className="w-10 h-10 text-foreground" />
              </div>
              <div className="p-3.5">
                <h3 className="mb-1 truncate text-sm font-black text-foreground">{game.name}</h3>
                <p className="mb-3 text-[11px] text-muted-foreground capitalize">
                  {game.category.replace('_', ' ')}
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-secondary">
                    {game.jackpotAmount || game.rtp || (game.isLive ? 'LIVE' : 'Play Now')}
                  </span>
                  <Button 
                    size="sm"
                     className="rounded-[10px] bg-primary text-xs font-black text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    {game.isLive ? 'Join' : 'Play'}
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
