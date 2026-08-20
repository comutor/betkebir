import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function BetStatusDemo() {
  const [isPlacingBet, setIsPlacingBet] = useState(false);
  const [isSettling, setIsSettling] = useState(false);

  const placeDemoBet = async () => {
    setIsPlacingBet(true);
    try {
      // Place a demo bet
      const response = await fetch('/api/user/bets/place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          betType: 'single',
          selections: [{
            eventId: 1,
            externalEventId: 'demo-match-1',
            homeTeam: 'Demo Team A',
            awayTeam: 'Demo Team B',
            league: 'Demo League',
            marketType: '1x2',
            marketName: 'Match Winner',
            selection: 'home',
            odds: '2.50'
          }],
          totalStake: '10.00',
          potentialReturn: '25.00',
          currency: 'SSP'
        })
      });

      if (response.ok) {
        console.log('Demo bet placed successfully');
      }
    } catch (error) {
      console.error('Error placing demo bet:', error);
    } finally {
      setIsPlacingBet(false);
    }
  };

  const settleTestMatch = async () => {
    setIsSettling(true);
    try {
      // Settle a test match
      const response = await fetch('/api/admin/settle-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: 1,
          homeScore: 2,
          awayScore: 1
        })
      });

      if (response.ok) {
        console.log('Test match settled successfully');
      }
    } catch (error) {
      console.error('Error settling test match:', error);
    } finally {
      setIsSettling(false);
    }
  };

  return (
    <div className="bg-gray-800 p-6 rounded-lg space-y-4">
      <h3 className="text-lg font-semibold text-white mb-4">Bet Status System Demo</h3>
      
      <div className="grid gap-4">
        <div className="bg-gray-700 p-4 rounded-lg">
          <h4 className="font-medium text-white mb-2">1. Place Demo Bet</h4>
          <p className="text-sm text-gray-400 mb-3">
            Places a demo bet on "Demo Team A vs Demo Team B" with home win selection
          </p>
          <Button 
            onClick={placeDemoBet}
            disabled={isPlacingBet}
            className="w-full"
          >
            {isPlacingBet ? 'Placing Bet...' : 'Place Demo Bet (10.00 SSP)'}
          </Button>
        </div>

        <div className="bg-gray-700 p-4 rounded-lg">
          <h4 className="font-medium text-white mb-2">2. Settle Test Match</h4>
          <p className="text-sm text-gray-400 mb-3">
            Simulates match finishing with score 2-1 to trigger automatic bet settlement
          </p>
          <Button 
            onClick={settleTestMatch}
            disabled={isSettling}
            variant="outline"
            className="w-full"
          >
            {isSettling ? 'Settling Match...' : 'Settle Test Match (2-1)'}
          </Button>
        </div>

        <div className="bg-blue-900/20 border border-blue-500/30 p-4 rounded-lg">
          <h4 className="font-medium text-blue-400 mb-2">How the System Works</h4>
          <ul className="text-sm text-gray-300 space-y-1">
            <li>• Bets start as <span className="text-yellow-400">pending</span> status</li>
            <li>• When matches start, bets become <span className="text-blue-400">in-play</span></li>
            <li>• Settlement service runs every 5 minutes checking for finished matches</li>
            <li>• Market-specific logic determines <span className="text-green-400">won</span>/<span className="text-red-400">lost</span>/<span className="text-gray-400">void</span> status</li>
            <li>• Winnings are automatically credited to user balance</li>
            <li>• Complete audit trail maintained in database</li>
          </ul>
        </div>

        <div className="bg-green-900/20 border border-green-500/30 p-4 rounded-lg">
          <h4 className="font-medium text-green-400 mb-2">Supported Markets</h4>
          <div className="text-sm text-gray-300 grid grid-cols-2 gap-2">
            <div>• Match Winner (1X2)</div>
            <div>• Over/Under Goals</div>
            <div>• Both Teams Score</div>
            <div>• Correct Score</div>
            <div>• Double Chance</div>
            <div>• Draw No Bet</div>
            <div>• Handicap</div>
            <div>• More markets coming...</div>
          </div>
        </div>
      </div>
    </div>
  );
}