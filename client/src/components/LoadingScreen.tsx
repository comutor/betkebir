import { FourBetLogo } from "./FourBetLogo";

export function LoadingScreen() {
  return (
    <div className="fixed inset-0 bg-background flex items-center justify-center z-50">
      {/* Logo — single loading indicator is the three dots below */}
      <div className="flex items-center justify-center">
        <FourBetLogo size="md" />
      </div>

      {/* Optional loading text */}
      <div className="absolute bottom-1/3 text-center">
        <div className="flex items-center justify-center space-x-2">
          <div className="w-2 h-2 bg-foreground rounded-full animate-pulse"></div>
          <div className="w-2 h-2 bg-foreground rounded-full animate-pulse" style={{ animationDelay: '0.2s' }}></div>
          <div className="w-2 h-2 bg-foreground rounded-full animate-pulse" style={{ animationDelay: '0.4s' }}></div>
        </div>
      </div>
    </div>
  );
}
