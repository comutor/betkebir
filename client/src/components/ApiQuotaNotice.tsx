import { AlertTriangle, Clock, GamepadIcon, Trophy, Plane, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ApiQuotaNoticeProps {
  onContinueToVirtual?: () => void;
  onContinueToAviator?: () => void;
}

export function ApiQuotaNotice({ onContinueToVirtual, onContinueToAviator }: ApiQuotaNoticeProps) {
  return (
    <div className="bg-muted border border-border rounded-2xl p-6 mx-4 my-4">
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0">
          <AlertTriangle className="h-6 w-6 text-foreground" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-foreground mb-2">
            Sports Data Temporarily Unavailable
          </h3>
          <p className="text-muted-foreground mb-4">
            We've reached our monthly sports data limit. Real-time odds and match data will resume next month.
          </p>
          
          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-6">
            <Clock className="h-4 w-4" />
            <span>Resets on the 1st of each month</span>
          </div>

          <div className="space-y-3">
            <h4 className="font-medium text-foreground flex items-center gap-2">
              <GamepadIcon className="h-4 w-4" />
              Available Gaming Options:
            </h4>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                onClick={onContinueToVirtual}
                variant="outline"
                className="border-border text-foreground hover:bg-accent justify-start gap-2"
              >
                <Trophy className="h-4 w-4" />
                Virtual Sports
                <span className="text-xs text-muted-foreground ml-auto flex items-center gap-1">
                  Live Now
                  <ChevronRight className="h-3 w-3" />
                </span>
              </Button>
              
              <Button
                onClick={onContinueToAviator}
                variant="outline"
                className="border-border text-foreground hover:bg-accent justify-start gap-2"
              >
                <Plane className="h-4 w-4" />
                Aviator Game
                <span className="text-xs text-muted-foreground ml-auto flex items-center gap-1">
                  Available
                  <ChevronRight className="h-3 w-3" />
                </span>
              </Button>
            </div>
          </div>

          <div className="mt-6 p-4 bg-card border border-border rounded-xl">
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">Virtual Sports:</strong> Football, Basketball, Tennis matches every few minutes with real-time results
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}