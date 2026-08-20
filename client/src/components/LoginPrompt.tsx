import { LockKeyhole } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface LoginPromptProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
  onSignup: () => void;
}

export function LoginPrompt({ isOpen, onClose, onLogin, onSignup }: LoginPromptProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
       <DialogContent className="mx-auto max-w-sm rounded-[20px] border border-border bg-card p-6 text-foreground">
        <DialogHeader>
           <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[9px] border border-border bg-muted text-foreground">
            <LockKeyhole className="h-6 w-6" />
          </div>
          <DialogTitle className="text-center text-xl font-black tracking-tight">Login Required</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <p className="text-center text-sm text-muted-foreground">
            You need to be logged in to place bets
          </p>

          <div className="space-y-3">
            <button
              type="button"
              onClick={onSignup}
               className="flex min-h-[44px] w-full items-center justify-center rounded-[9px] bg-success text-sm font-extrabold text-success-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success"
            >
              SIGN UP
            </button>

            <button
              type="button"
              onClick={onLogin}
               className="flex min-h-[44px] w-full items-center justify-center rounded-[9px] border border-border bg-background text-sm font-extrabold text-foreground transition-colors hover:border-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            >
              LOG IN
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-1 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
