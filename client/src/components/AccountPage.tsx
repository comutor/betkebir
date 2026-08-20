import { useState, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronRight,
  FileText,
  KeyRound,
  LogOut,
  UserCog,
  WalletCards,
  X,
} from 'lucide-react';
import { ChangePasswordModal } from "@/components/ChangePasswordModal";

interface AccountPageProps {
  isLoggedIn?: boolean;
  onClose?: () => void;
  onSignupClick?: () => void;
  onLoginClick?: () => void;
  onLogout?: () => void;
  onDepositClick?: () => void;
  onWithdrawClick?: () => void;
  onStatementClick?: () => void;
  userData?: any;
}

function IconBox({ children }: { children: ReactNode }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-muted text-muted-foreground">
      {children}
    </span>
  );
}

export function AccountPage({ isLoggedIn = false, onClose, onSignupClick, onLoginClick, onLogout, onDepositClick, onWithdrawClick, onStatementClick, userData }: AccountPageProps) {
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showManageAccount, setShowManageAccount] = useState(false);

  const balance = userData?.balance ?? userData?.walletBalance;
  const currency = userData?.currency ?? (userData?.country === 'Uganda' ? 'UGX' : 'SSP');

  return (
    <div className="flex min-h-[calc(100dvh_-_var(--top-nav-h,76px)_-_7rem)] flex-col bg-background text-foreground">
      {/* Header */}
      <div className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col px-4 pt-5 sm:px-6">
        <header className="flex items-center justify-between">
          <div className="text-center">
            <div className="text-[10px] font-bold uppercase tracking-[.24em] text-muted-foreground">
              betKebir
            </div>
            <h1 className="mt-0.5 text-[18px] font-extrabold tracking-[-.03em]">Account</h1>
          </div>
          {onClose && (
            <button
              aria-label="Close"
              className="grid h-11 w-11 place-items-center rounded-[10px] border border-border text-foreground transition hover:bg-muted"
              onClick={onClose}
            >
              <X size={19} />
            </button>
          )}
        </header>

        {!isLoggedIn ? (
          // Unauthenticated User Welcome Layout
          <div className="flex flex-1 flex-col items-center justify-center space-y-8 py-8">
            {/* Centered Logo */}
            <div className="text-center">
              <div className="mb-2 text-5xl font-black tracking-[-.05em]" style={{ fontFamily: 'Orbitron, sans-serif' }}>
                <span className="text-foreground">bet</span>
                <span className="text-[#a3e635]">Kebir</span>
              </div>
              <p className="mb-4 text-sm font-semibold text-muted-foreground">Great bets, Great Wins</p>
              <p className="text-lg font-semibold text-foreground">Welcome to betKebir</p>
              <p className="mt-2 text-sm text-muted-foreground">Sign up or log in to start betting</p>
            </div>

            {/* Login/Signup Buttons */}
            <div className="flex w-full max-w-sm flex-col gap-3">
              <button
                 className="w-full rounded-[10px] bg-success py-4 text-base font-extrabold text-white transition hover:opacity-90"
                onClick={onSignupClick}
              >
                SIGN UP
              </button>
              <button
                 className="w-full rounded-[10px] border border-border bg-card py-4 text-base font-extrabold text-foreground transition hover:bg-muted"
                onClick={onLoginClick}
              >
                LOG IN
              </button>
            </div>
          </div>
        ) : (
          // Authenticated User Layout
          <div className="space-y-5">
            {/* Balance Card */}
              <section className="mt-7 rounded-[20px] bg-[#202020] p-5 text-white sm:p-7">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[.18em] text-white/60">
                    Available balance
                  </p>
                  <p className="mt-2 text-[36px] font-black leading-none tracking-[-.07em] sm:text-[44px]">
                    {balance != null ? `${currency} ${balance}` : `${currency} —`}
                  </p>
                </div>
                <span className="grid h-11 w-11 place-items-center rounded-[10px] bg-muted text-foreground">
                  <WalletCards size={21} strokeWidth={2.3} />
                </span>
              </div>
              {userData?.phoneNumber && (
                <div className="mt-7 flex items-center justify-between border-t border-white/10 pt-4 text-xs">
                   <span className="text-white/60">Betting wallet</span>
                   <span className="font-bold text-white/85">{userData.phoneNumber}</span>
                </div>
              )}
            </section>

             {/* Deposit/Withdraw control group */}
              <nav className="grid grid-cols-2 gap-2 rounded-[10px] border border-border bg-[#151515] p-2">
              <button
                 className="flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-success px-3 py-3 text-sm font-bold text-white transition hover:opacity-90"
                onClick={onDepositClick}
              >
                <ArrowDownToLine size={17} /> Deposit
              </button>
              <button
                 className="flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-white/15 px-3 py-3 text-sm font-bold text-white/70 transition hover:bg-[#292929] hover:text-white"
                onClick={onWithdrawClick}
              >
                <ArrowUpFromLine size={17} /> Withdraw
              </button>
            </nav>

            {/* Menu Items */}
            <section>
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">
                Account
              </p>
               <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <button
                  onClick={onStatementClick}
                  className="flex w-full items-center gap-3 border-b border-border px-4 py-3.5 text-left transition hover:bg-muted"
                >
                  <IconBox><FileText size={18} /></IconBox>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold">Statement</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Your deposits and bets</span>
                  </span>
                  <ChevronRight size={17} className="text-muted-foreground" />
                </button>
                <button
                  onClick={() => setShowManageAccount(true)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-muted"
                >
                  <IconBox><UserCog size={18} /></IconBox>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold">Manage My Account</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Update your details</span>
                  </span>
                  <ChevronRight size={17} className="text-muted-foreground" />
                </button>
              </div>
            </section>

            {/* Logout Button */}
            {onLogout && (
              <button
                onClick={onLogout}
                 className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] border border-border bg-card px-4 py-3.5 text-left text-foreground transition hover:bg-muted"
              >
                 <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
                  <LogOut size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold">Log out</span>
                   <span className="mt-0.5 block text-xs text-muted-foreground">Sign out of this device</span>
                </span>
                 <ChevronRight size={17} className="text-muted-foreground" />
              </button>
            )}
          </div>
        )}

        {/* Manage Account Section */}
        {showManageAccount && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
             <div className="w-full max-w-md rounded-[20px] border border-border bg-card text-foreground">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-border p-6">
                <h2 className="text-xl font-extrabold tracking-[-.03em]">Manage My Account</h2>
                <button
                  onClick={() => setShowManageAccount(false)}
                    aria-label="Close manage account"
                    className="grid h-11 w-11 place-items-center rounded-[10px] border border-border text-foreground transition hover:bg-muted"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Menu Items */}
              <div className="p-6">
                <button
                  className="flex w-full items-center gap-3 rounded-[16px] border border-border px-4 py-3.5 text-left transition hover:bg-muted"
                  onClick={() => {
                    setShowManageAccount(false);
                    setShowChangePassword(true);
                  }}
                >
                  <IconBox><KeyRound size={18} /></IconBox>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-extrabold">Change Password</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">Keep your account secure</span>
                  </span>
                  <ChevronRight size={17} className="text-muted-foreground" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Change Password Modal */}
        <ChangePasswordModal
          isOpen={showChangePassword}
          onClose={() => setShowChangePassword(false)}
          onSuccess={() => {
            // Log out user after successful password change
            if (onLogout) {
              onLogout();
            }
          }}
        />
      </div>
    </div>
  );
}
