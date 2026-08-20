import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MousePointerClick, RotateCw, Clock } from "lucide-react";

interface ScratchCard {
  id: number;
  isScratched: boolean;
  symbol: string;
  prize: string;
}

export function ScratchCardsSection() {
  const [cards, setCards] = useState<ScratchCard[]>([
    { id: 1, isScratched: false, symbol: "🍒", prize: "$100" },
    { id: 2, isScratched: false, symbol: "🍒", prize: "$100" },
    { id: 3, isScratched: false, symbol: "💎", prize: "$500" }
  ]);
  
  const [gameResult, setGameResult] = useState<string | null>(null);
  const [canPlayAgain, setCanPlayAgain] = useState(true);

  const scratchCard = (cardId: number) => {
    setCards(prevCards => 
      prevCards.map(card => 
        card.id === cardId ? { ...card, isScratched: true } : card
      )
    );

    // Check if all cards are scratched
    const updatedCards = cards.map(card => 
      card.id === cardId ? { ...card, isScratched: true } : card
    );
    
    const scratchedCount = updatedCards.filter(card => card.isScratched).length;
    
    if (scratchedCount === 3) {
      checkGameResult(updatedCards);
    }
  };

  const checkGameResult = (allCards: ScratchCard[]) => {
    const symbols = allCards.map(card => card.symbol);
    const uniqueSymbols = symbols.filter((symbol, index) => symbols.indexOf(symbol) === index);
    
    if (uniqueSymbols.length === 1) {
      // All three match - win the prize
      setGameResult(`🎉 JACKPOT! You won ${allCards[0].prize}!`);
      setCanPlayAgain(false);
    } else if (uniqueSymbols.length === 2) {
      // Two match - get one free scratch
      setGameResult("🎁 Two matches! You get one free scratch card!");
      setTimeout(() => {
        resetGame();
      }, 3000);
    } else {
      // No matches
      setGameResult("Try again next week!");
      setCanPlayAgain(false);
    }
  };

  const resetGame = () => {
    setCards([
      { id: 1, isScratched: false, symbol: "🍒", prize: "$100" },
      { id: 2, isScratched: false, symbol: "🍒", prize: "$100" },
      { id: 3, isScratched: false, symbol: "💎", prize: "$500" }
    ]);
    setGameResult(null);
    setCanPlayAgain(true);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold mb-4 text-foreground">Weekly Lottery Scratch Cards</h2>
        <p className="text-muted-foreground mb-6">
          Scratch all three cards! Match 3 symbols to win the jackpot, match 2 to get a free scratch!
        </p>
      </div>

      {/* Scratch Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {cards.map((card) => (
          <div key={card.id} className="flex flex-col items-center">
            <div 
              className={`w-40 h-40 rounded-2xl border flex items-center justify-center cursor-pointer transition-all duration-300 ${
                card.isScratched 
                  ? 'bg-secondary border-secondary' 
                  : 'bg-muted border-border hover:bg-accent'
              }`}
              onClick={() => !card.isScratched && canPlayAgain && scratchCard(card.id)}
            >
              {card.isScratched ? (
                <div className="text-center">
                  <div className="text-4xl mb-2">{card.symbol}</div>
                  <div className="text-sm font-bold text-secondary-foreground">{card.prize}</div>
                </div>
              ) : (
                <div className="text-center text-muted-foreground">
                  <MousePointerClick className="w-8 h-8 mx-auto mb-2" />
                  <div className="text-sm">Click to Scratch</div>
                </div>
              )}
            </div>
            <div className="mt-2 text-center">
              <div className="text-sm text-muted-foreground">Card {card.id}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Game Result */}
      {gameResult && (
        <div className="text-center mb-6">
          <div className="bg-muted rounded-2xl p-6 border border-border">
            <h3 className="text-xl font-bold mb-2 text-foreground">{gameResult}</h3>
          </div>
        </div>
      )}

      {/* Reset Button */}
      {!canPlayAgain && (
        <div className="text-center">
          <Button 
            onClick={resetGame}
            className="bg-primary hover:bg-primary/90 text-primary-foreground px-8 py-3 gap-2"
          >
            <RotateCw className="w-4 h-4" />
            Play Again
          </Button>
        </div>
      )}

      {/* Weekly Timer */}
      <div className="text-center mt-8">
        <div className="bg-muted rounded-2xl p-4 border border-border">
          <h4 className="text-lg font-bold mb-2 text-foreground">Next Weekly Draw</h4>
          <div className="text-2xl font-mono text-foreground flex items-center justify-center gap-2">
            <Clock className="w-5 h-5" />
            6d 12h 34m 15s
          </div>
          <p className="text-sm text-muted-foreground mt-2">
            New scratch cards available every Monday at 12:00 GMT
          </p>
        </div>
      </div>
    </div>
  );
}