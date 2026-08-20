import { useState, useEffect } from "react";
import { Plane, ExternalLink, RefreshCw, LogIn, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface SpribeTokenData {
  userId: number;
  sessionId: string;
  balance: string;
  currency: string;
  gameUrl: string;
}

export function AviatorSection({ onBack }: { onBack?: () => void } = {}) {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [tokenData, setTokenData] = useState<SpribeTokenData | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const { toast } = useToast();
  
  // Check authentication status
  useEffect(() => {
    checkAuthStatus();
  }, []);

  const checkAuthStatus = async () => {
    try {
      const response = await fetch('/api/auth/user');
      if (response.ok) {
        setIsAuthenticated(true);
        await generateGameToken();
      } else {
        setIsAuthenticated(false);
        setIsLoading(false);
      }
    } catch (error) {
      setIsAuthenticated(false);
      setIsLoading(false);
    }
  };

  const generateGameToken = async () => {
    try {
      setIsLoading(true);
      const response = await apiRequest('POST', '/api/spribe/token', {});
      const data = await response.json() as SpribeTokenData;
      setTokenData(data);
      setError(false);
    } catch (error) {
      console.error('Failed to generate game token:', error);
      setError(true);
      toast({
        title: "Game Loading Failed",
        description: "Unable to start Aviator. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleIframeLoad = () => {
    setIsLoading(false);
  };
  
  const handleIframeError = () => {
    setIsLoading(false);
    setError(true);
  };
  
  const refreshGame = () => {
    if (isAuthenticated) {
      generateGameToken();
    } else {
      setIsLoading(true);
      setError(false);
      const iframe = document.getElementById('aviator-iframe') as HTMLIFrameElement;
      if (iframe) {
        iframe.src = iframe.src;
      }
    }
  };

  return (
    <div className="mx-auto max-w-[720px] px-4 py-5 text-foreground sm:px-6">
      <div className="mb-5 flex items-end justify-between gap-4 border-b border-border pb-4">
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
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Plane className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-muted-foreground">betKebir / live game</div>
            <h2 className="mt-1 text-[22px] font-black tracking-[-.04em]">Aviator</h2>
          </div>
          <div className="ml-1 rounded-md border border-border px-2 py-1 text-[10px] font-black tracking-[.08em] text-muted-foreground">
            LIVE BY SPRIBE
          </div>
        </div>
        <p className="hidden max-w-[150px] text-right text-xs leading-4 text-muted-foreground sm:block">Watch the multiplier. Cash out with intent.</p>
      </div>

      {/* Game Container */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
        {/* Loading Spinner */}
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-card">
            <div className="text-center">
              <div className="mx-auto mb-4 h-8 w-24 animate-pulse rounded-md bg-muted" />
              <p className="text-sm font-bold text-foreground">
                {isAuthenticated ? 'Generating secure game session...' : 'Loading Aviator...'}
              </p>
            </div>
          </div>
        )}

        {/* Authentication Required */}
        {!isAuthenticated && !isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-card">
            <div className="text-center">
              <LogIn className="h-12 w-12 text-foreground mx-auto mb-4" />
              <h3 className="text-xl font-bold text-foreground mb-2">Login Required</h3>
              <p className="text-muted-foreground mb-4">Please login to play Aviator and track your bets</p>
              <Button 
                onClick={() => window.location.href = '/api/login'}
                className="bg-primary font-black text-primary-foreground hover:bg-primary/90"
              >
                <LogIn className="h-4 w-4 mr-2" />
                Login to Play
              </Button>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && isAuthenticated && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-card">
            <div className="text-center">
              <Plane className="h-12 w-12 text-destructive mx-auto mb-4" />
              <p className="text-foreground mb-4">Failed to load Aviator game</p>
               <Button onClick={refreshGame} className="bg-primary font-black text-primary-foreground hover:bg-primary/90">
                <RefreshCw className="h-4 w-4 mr-2" />
                Retry
              </Button>
            </div>
          </div>
        )}

        {/* Demo Game for Non-Authenticated Users */}
        {!isAuthenticated && !isLoading && (
          <iframe
            id="aviator-demo-iframe"
            src="https://demo.spribe.io/aviator"
            width="100%"
            height="600"
            frameBorder="0"
            allowFullScreen
            allow="autoplay; encrypted-media; fullscreen"
            className="w-full min-h-[600px]"
            title="Spribe Aviator Demo Game"
          />
        )}

        {/* Authenticated Game with Token */}
        {isAuthenticated && tokenData && !error && (
          <iframe
            id="aviator-iframe"
            src={tokenData.gameUrl}
            width="100%"
            height="600"
            frameBorder="0"
            allowFullScreen
            allow="autoplay; encrypted-media; fullscreen"
            onLoad={handleIframeLoad}
            onError={handleIframeError}
            className="w-full min-h-[600px]"
            title="Spribe Aviator Game"
          />
        )}
      </div>

      {/* Game Information */}
      <div className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="text-center">
            <div className="text-2xl font-bold text-foreground mb-2">RTP</div>
            <div className="text-muted-foreground">97%</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-foreground mb-2">Max Win</div>
            <div className="text-muted-foreground">10,000x</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-foreground mb-2">Provider</div>
            <div className="text-muted-foreground">Spribe</div>
          </div>
        </div>
      </div>

      {/* Game Instructions */}
      <div className="mt-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h3 className="mb-4 text-lg font-black tracking-[-.03em] text-foreground">How to Play</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="font-semibold text-foreground mb-2">1. Place Your Bet</h4>
            <p className="text-muted-foreground text-sm">Choose your bet amount before the plane takes off. You can place up to 2 bets simultaneously.</p>
          </div>
          <div>
            <h4 className="font-semibold text-foreground mb-2">2. Watch the Multiplier</h4>
            <p className="text-muted-foreground text-sm">The plane flies higher and the multiplier increases. The longer it flies, the bigger your potential win.</p>
          </div>
          <div>
            <h4 className="font-semibold text-foreground mb-2">3. Cash Out in Time</h4>
            <p className="text-muted-foreground text-sm">Click "Cash Out" before the plane flies away to secure your winnings at the current multiplier.</p>
          </div>
          <div>
            <h4 className="font-semibold text-foreground mb-2">4. Don't Wait Too Long</h4>
            <p className="text-muted-foreground text-sm">If you don't cash out before the plane flies away, you lose your bet. Timing is everything!</p>
          </div>
        </div>
      </div>

      {/* External Link */}
      <div className="mt-6 text-center">
        <Button
          variant="outline"
          onClick={() => window.open('https://luckyjet.spribe.io/aviator', '_blank')}
          className="border-border bg-transparent font-black text-foreground hover:bg-accent"
        >
          <ExternalLink className="h-4 w-4 mr-2" />
          Open in New Window
        </Button>
      </div>
    </div>
  );
}