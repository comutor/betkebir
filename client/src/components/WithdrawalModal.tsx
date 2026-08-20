import { useState, useEffect, useCallback } from "react";
import { Smartphone, Store, X } from "lucide-react";

interface WithdrawalModalProps {
  isOpen: boolean;
  onClose: () => void;
  userCountry?: string;
  currentBalance: string;
  onWithdrawalSuccess: (amount: number, newBalance?: string) => void;
  phoneNumber?: string;
}

const LIMITS: Record<string, { min: number; max: number }> = {
  UGX: { min: 10_000, max: 7_000_000 },
  SSP: { min: 100, max: 5_000_000 },
};

type Tab = 'shop' | 'mobile-money';

interface PendingShopCode {
  withdrawalId: number;
  amount: string;
  currency: string;
  expiresAt: string;
}

export function WithdrawalModal({
  isOpen,
  onClose,
  userCountry,
  currentBalance,
  onWithdrawalSuccess,
  phoneNumber,
}: WithdrawalModalProps) {
  const [tab, setTab] = useState<Tab>('shop');
  const [amount, setAmount] = useState('');
  const [password, setPassword] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  // Shop flow: after a successful request we show the SMS/countdown screen
  const [pendingShop, setPendingShop] = useState<PendingShopCode | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [shopExpired, setShopExpired] = useState(false);
  // Which methods are operational right now (real SMS/telco not yet wired
  // in production, so the server tells us what to offer)
  const [availability, setAvailability] = useState<{ shop: boolean; mobileMoney: boolean } | null>(null);

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  // Reset transient state and pick up any still-active shop code on open
  useEffect(() => {
    if (!isOpen) return;
    setAmount('');
    setPassword('');
    setErrorMessage('');
    setInfoMessage('');
    setIsProcessing(false);
    setShopExpired(false);
    setPendingShop(null);

    (async () => {
      try {
        const availRes = await fetch('/api/user/withdraw/availability', { credentials: 'include' });
        if (availRes.ok) {
          const avail = await availRes.json();
          setAvailability(avail);
          if (!avail.shop && avail.mobileMoney) setTab('mobile-money');
        }
      } catch { /* non-fatal — default to showing both */ }
      try {
        const res = await fetch('/api/user/withdrawals', { credentials: 'include' });
        if (!res.ok) return;
        const list = await res.json();
        const active = list.find((w: any) =>
          w.method === 'shop' && w.status === 'pending_code' &&
          w.expiresAt && new Date(w.expiresAt).getTime() > Date.now()
        );
        if (active) {
          setTab('shop');
          setPendingShop({
            withdrawalId: active.id,
            amount: active.amount,
            currency: active.currency,
            expiresAt: active.expiresAt,
          });
        }
      } catch { /* non-fatal */ }
    })();
  }, [isOpen]);

  // Live countdown for the shop code
  useEffect(() => {
    if (!pendingShop) return;
    const tick = () => {
      const left = Math.max(0, Math.floor((new Date(pendingShop.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) setShopExpired(true);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [pendingShop]);

  const availableTabs = (
    [['shop', 'Withdraw at Shop'], ['mobile-money', 'Mobile Money']] as [Tab, string][]
  ).filter(([id]) =>
    availability === null ||
    (id === 'shop' ? availability.shop : availability.mobileMoney)
  );

  const currency = (userCountry || '').toLowerCase() === 'uganda' ? 'UGX' : 'SSP';
  const limits = LIMITS[currency];

  const numAmount = parseFloat(amount.replace(/,/g, ''));
  const numBalance = parseFloat(currentBalance.replace(/,/g, '')) || 0;
  const amountValid = !isNaN(numAmount) && numAmount >= limits.min && numAmount <= limits.max && numAmount <= numBalance;
  const canSubmit = amountValid && password.length > 0 && !isProcessing;

  const formatAmount = (value: string) => {
    const n = parseFloat(value.replace(/,/g, ''));
    return isNaN(n) ? '' : n.toLocaleString();
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setErrorMessage('');
    setInfoMessage('');
  };

  const handleShopWithdraw = useCallback(async () => {
    if (!canSubmit) return;
    setIsProcessing(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/user/withdraw/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: numAmount, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Withdrawal failed. Please try again.');
        return;
      }
      onWithdrawalSuccess(numAmount, data.newBalance);
      setShopExpired(false);
      setPendingShop({
        withdrawalId: data.withdrawalId,
        amount: data.amount,
        currency: data.currency,
        expiresAt: data.expiresAt,
      });
      setPassword('');
    } catch {
      setErrorMessage('Withdrawal failed. Please check your connection and try again.');
    } finally {
      setIsProcessing(false);
    }
  }, [canSubmit, numAmount, password, onWithdrawalSuccess]);

  const handleMobileMoneyWithdraw = useCallback(async () => {
    if (!canSubmit) return;
    setIsProcessing(true);
    setErrorMessage('');
    setInfoMessage('');
    try {
      const res = await fetch('/api/user/withdraw/mobile-money', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: numAmount, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Withdrawal failed. Please try again.');
        return;
      }
      onWithdrawalSuccess(numAmount, data.newBalance);
      setInfoMessage('Sending money to your mobile money wallet…');

      if (data.settlement === 'provider') {
        // Real MTN MoMo payout: MTN confirms in the background. If anything
        // goes wrong, the money comes back automatically with a statement
        // entry — no action needed here.
        setInfoMessage(`${currency} ${numAmount.toLocaleString()} is on its way to ${phoneNumber}. You'll see it on your phone shortly — if anything goes wrong, the money returns to your balance automatically.`);
        setAmount('');
        setPassword('');
        return;
      }

      // Simulated telco settlement (dev only, no provider configured)
      await new Promise(r => setTimeout(r, 1800));
      const confRes = await fetch('/api/user/withdraw/mobile-money/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ withdrawalId: data.withdrawalId }),
      });
      const confData = await confRes.json();
      if (!confRes.ok || confData.status !== 'completed') {
        setInfoMessage('');
        setErrorMessage(confData.message || 'Payout failed — the money has been returned to your balance.');
        if (confData.newBalance != null) onWithdrawalSuccess(0, confData.newBalance);
        return;
      }
      setInfoMessage(`${currency} ${numAmount.toLocaleString()} sent to ${phoneNumber}. Check your phone.`);
      setAmount('');
      setPassword('');
    } catch {
      setInfoMessage('');
      setErrorMessage('Withdrawal failed. Please check your connection and try again.');
    } finally {
      setIsProcessing(false);
    }
  }, [canSubmit, numAmount, password, onWithdrawalSuccess, currency, phoneNumber]);

  if (!isOpen) return null;

  const mmss = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden p-4">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} />

       <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-[20px] border border-border bg-card text-foreground">
        {/* Header */}
         <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
             <p className="text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Cash out</p>
            <h2 className="text-xl font-extrabold tracking-[-.03em]">Withdraw</h2>
          </div>
          <button
             className="grid h-10 w-10 place-items-center rounded-[9px] border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs — only methods that are actually operational are offered */}
         <div className={`grid gap-1 border-b border-border p-1.5 ${availableTabs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {availableTabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => switchTab(id)}
               className={`min-h-[44px] rounded-[9px] py-3 text-sm font-extrabold transition ${
                 tab === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {availableTabs.length === 0 && (
            <div className="rounded-2xl border border-border bg-muted p-5 text-center">
              <div className="text-base font-extrabold">Withdrawals coming soon</div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Withdrawals are almost ready — we&apos;re setting up SMS codes and
                mobile money payouts. Please check back soon.
              </p>
            </div>
          )}
          {/* Balance */}
          <div className="flex items-center justify-between text-xs">
             <span className="font-bold uppercase tracking-[.18em] text-muted-foreground">Balance</span>
            <span className="text-sm font-black">{currency} {currentBalance}</span>
          </div>

          {availableTabs.length === 0 ? null : tab === 'shop' && pendingShop ? (
            /* ---- Shop code pending / expired screen ---- */
            shopExpired ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-center">
                  <div className="text-base font-extrabold text-red-300">Code expired</div>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Your withdrawal code was not used in time. The money is being
                    put back into your balance (this takes under a minute) and will
                    show on your statement. Please withdraw again.
                  </p>
                </div>
                <button
                  onClick={() => { setPendingShop(null); setShopExpired(false); }}
                   className="min-h-[44px] w-full rounded-[9px] bg-success py-3.5 text-sm font-extrabold text-success-foreground transition hover:opacity-90"
                >
                  WITHDRAW AGAIN
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                 <div className="rounded-2xl border border-border bg-muted p-5 text-center">
                  <div className="text-sm font-extrabold">Check your SMS for your withdrawal code</div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    We sent a code to {phoneNumber}. Show it to a teller at any nearby shop to collect your cash.
                  </p>
                  <div className="mt-4 text-4xl font-black tabular-nums tracking-tight">{mmss}</div>
                  <div className="mt-1 text-[11px] font-bold uppercase tracking-[.18em] text-muted-foreground">Time remaining</div>
                  <div className="mt-4 flex items-center justify-between rounded-[9px] border border-border bg-background px-4 py-2.5 text-sm">
                    <span className="font-bold text-muted-foreground">Amount</span>
                    <span className="font-black">{pendingShop.currency} {parseFloat(pendingShop.amount).toLocaleString()}</span>
                  </div>
                </div>
                <p className="text-center text-[11px] leading-4 text-muted-foreground">
                  If the code is not used within 5 minutes it expires and the money
                  automatically goes back to your balance.
                </p>
              </div>
            )
          ) : tab === 'shop' ? (
            /* ---- Shop withdrawal form (reference: SHOP CASH screen) ---- */
            <>
              <div className="flex flex-col items-center gap-2">
                 <div className="rounded-[9px] border border-border bg-muted px-4 py-2">
                   <div className="text-center text-[10px] font-bold uppercase tracking-[.18em] text-muted-foreground">SHOP CASH</div>
                   <div className="mt-1 grid place-items-center text-muted-foreground"><Store size={18} /></div>
                </div>
                <div className="text-sm font-black tracking-wide">{phoneNumber || '—'}</div>
              </div>

              {/* Total / fee breakdown (display only — no fee is charged) */}
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Total Amount:</span>
                  <span className="font-black">{amountValid ? numAmount.toLocaleString() : '0.00'} {currency}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Amount Without Fee:</span>
                  <span className="font-black">{amountValid ? numAmount.toLocaleString() : '0.00'} {currency}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Fee:</span>
                  <span className="font-black">0.00 {currency}</span>
                </div>
              </div>

              <div>
                 <div className="flex overflow-hidden rounded-[9px] border border-border bg-background focus-within:border-foreground">
                   <span className="grid shrink-0 place-items-center border-r border-border bg-muted px-4 text-sm font-black">
                    {currency}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatAmount(amount)}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                     className="h-12 w-full bg-transparent px-4 text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>
                <div className="mt-1.5 text-xs text-muted-foreground">
                  Min: {limits.min.toLocaleString()} Max: {limits.max.toLocaleString()}
                </div>
              </div>

              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                 className="h-12 w-full rounded-[9px] border border-border bg-background px-4 text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground"
              />

              {errorMessage && (
                <div className="rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive">
                  {errorMessage}
                </div>
              )}

              <button
                onClick={handleShopWithdraw}
                disabled={!canSubmit}
                 className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[9px] bg-success py-3.5 text-sm font-extrabold tracking-[.15em] text-success-foreground transition hover:opacity-90 disabled:opacity-40"
              >
                {isProcessing ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-success-foreground border-t-transparent" />
                    <span>Processing…</span>
                  </>
                ) : (
                  <>WITHDRAW</>
                )}
              </button>

              <ol className="list-decimal space-y-2 pl-5 text-xs leading-5 text-muted-foreground">
                <li>Enter the amount to the box above and confirm your password.</li>
                <li>Press <span className="font-extrabold text-foreground">'Withdraw'</span> and you will get an SMS with the withdrawal code.</li>
                <li>Go to the nearest shop, present the code and claim the amount.</li>
                <li>The code expires after 5 minutes — if unused, the money returns to your balance automatically.</li>
              </ol>
            </>
          ) : (
            /* ---- Mobile money withdrawal (reference: MTN screen) ---- */
            <>
              <p className="text-xs leading-5 text-muted-foreground">
                Making a withdrawal is easy. Just enter these details and then click WITHDRAW.
              </p>

              <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[9px] border border-border bg-card text-muted-foreground" aria-label="MTN Mobile Money">
                  <Smartphone size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted-foreground">Your mobile number</div>
                  <div className="text-sm font-black tracking-wide">{phoneNumber || '—'}</div>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-bold text-muted-foreground">Amount</label>
                <div className="flex overflow-hidden rounded-[9px] border border-border bg-background focus-within:border-foreground">
                  <span className="grid shrink-0 place-items-center border-r border-border bg-muted px-4 text-sm font-black">
                    {currency}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatAmount(amount)}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                    className="h-12 w-full bg-transparent px-4 text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>
                <div className="mt-1.5 text-xs text-muted-foreground">
                  Min: {limits.min.toLocaleString()}, Max: {limits.max.toLocaleString()}
                </div>
              </div>

              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="h-12 w-full rounded-[9px] border border-border bg-background px-4 text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground"
              />

              {errorMessage && (
                <div className="rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive">
                  {errorMessage}
                </div>
              )}
              {infoMessage && (
                <div className="rounded-[9px] border border-border bg-muted px-4 py-3 text-xs font-bold text-foreground">
                  {infoMessage}
                </div>
              )}

              <button
                onClick={handleMobileMoneyWithdraw}
                disabled={!canSubmit}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[9px] bg-success py-3.5 text-sm font-extrabold tracking-[.15em] text-success-foreground transition hover:opacity-90 disabled:opacity-40"
              >
                {isProcessing ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-success-foreground border-t-transparent" />
                    <span>Processing…</span>
                  </>
                ) : (
                  <>WITHDRAW</>
                )}
              </button>

              <p className="text-center text-[11px] text-muted-foreground">
                If the payout fails, the money automatically returns to your balance.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
