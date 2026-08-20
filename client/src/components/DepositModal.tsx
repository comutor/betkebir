import { useState, useEffect } from "react";
import { Check, Lock, Smartphone, Ticket, X } from "lucide-react";

interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  userCountry?: string;
  currentBalance: string;
  onDepositSuccess: (amount: number, newBalance?: string) => void;
  isLoggedIn: boolean;
  onLoginRequired?: () => void;
  phoneNumber?: string;
  accountId?: number;
}

const LIMITS: Record<string, { min: number; max: number }> = {
  UGX: { min: 500, max: 5_000_000 },
  SSP: { min: 100, max: 5_000_000 },
};

type Tab = 'online' | 'code';

export function DepositModal({
  isOpen,
  onClose,
  userCountry,
  currentBalance,
  onDepositSuccess,
  isLoggedIn,
  onLoginRequired,
  phoneNumber,
  accountId,
}: DepositModalProps) {
  const [tab, setTab] = useState<Tab>('online');
  const [amount, setAmount] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Prevent body scroll when modal is open
  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  // Reset transient state whenever the modal opens
  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setVoucherCode('');
      setErrorMessage('');
      setSuccessMessage('');
      setIsProcessing(false);
    }
  }, [isOpen]);

  // Match the server: country compared case-insensitively
  const currency = (userCountry || '').toLowerCase() === 'uganda' ? 'UGX' : 'SSP';
  const limits = LIMITS[currency];

  const numAmount = parseFloat(amount.replace(/,/g, ''));
  const amountValid = !isNaN(numAmount) && numAmount >= limits.min && numAmount <= limits.max;

  const formatAmount = (value: string) => {
    const n = parseFloat(value.replace(/,/g, ''));
    return isNaN(n) ? '' : n.toLocaleString();
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleMobileMoneyDeposit = async () => {
    if (!amountValid || isProcessing) return;
    setIsProcessing(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      // Step 1: create the pending deposit request
      const reqRes = await fetch('/api/user/deposit/mobile-money', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ amount: numAmount }),
      });
      const reqData = await reqRes.json();
      if (!reqRes.ok) {
        setErrorMessage(reqData.message || 'Deposit request failed. Please try again.');
        return;
      }

      if (reqData.settlement === 'provider') {
        // Real MTN request-to-pay: the customer approves on their phone and
        // MTN checks their wallet balance (incl. MTN's fee). Poll until it
        // resolves — up to ~2 minutes here; after that it keeps settling in
        // the background and the balance updates on its own.
        setSuccessMessage('Check your phone and approve the payment request…');
        for (let i = 0; i < 24; i++) {
          await new Promise(r => setTimeout(r, 5000));
          const stRes = await fetch(`/api/user/deposit/mobile-money/${reqData.depositId}/status`, { credentials: 'include' });
          if (!stRes.ok) continue;
          const st = await stRes.json();
          if (st.status === 'confirmed') {
            onDepositSuccess(numAmount, st.newBalance);
            onClose();
            return;
          }
          if (st.status === 'failed') {
            setSuccessMessage('');
            setErrorMessage('The payment was declined or your mobile money balance was too low (remember MTN adds a small fee). No money was taken from your betting balance.');
            return;
          }
        }
        setSuccessMessage('Still waiting for your approval. Once you approve on your phone, your balance will update automatically.');
        return;
      }

      // Step 2: simulated phone confirmation (dev only, no provider configured)
      setSuccessMessage('Request sent. Waiting for confirmation on your phone…');
      await new Promise(r => setTimeout(r, 1800));

      const confRes = await fetch('/api/user/deposit/mobile-money/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ depositId: reqData.depositId }),
      });
      const confData = await confRes.json();
      if (!confRes.ok) {
        setSuccessMessage('');
        setErrorMessage(confData.message || 'Deposit confirmation failed.');
        return;
      }
      onDepositSuccess(numAmount, confData.newBalance);
      onClose();
    } catch {
      setSuccessMessage('');
      setErrorMessage('Deposit failed. Please check your connection and try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRedeemVoucher = async () => {
    const code = voucherCode.trim().toUpperCase();
    if (code.length < 6 || isProcessing) return;
    setIsProcessing(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await fetch('/api/user/deposit/voucher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.message || 'Could not redeem the code. Please try again.');
        return;
      }
      onDepositSuccess(parseFloat(data.amount), data.newBalance);
      onClose();
    } catch {
      setErrorMessage('Could not redeem the code. Please check your connection and try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  // Login prompt for unauthenticated users
  if (!isLoggedIn) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/50" onClick={onClose} />
        <div className="relative z-10 w-full max-w-sm rounded-[20px] border border-border bg-background p-6 text-foreground">
          <div className="text-center">
             <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-[9px] bg-muted text-foreground">
              <Lock size={26} />
            </span>
            <h2 className="mb-2 text-xl font-extrabold tracking-[-.03em]">Login Required</h2>
            <p className="mb-6 text-sm text-muted-foreground">You need to be logged in to make a deposit</p>
            <div className="space-y-3">
               <button
                onClick={() => { onClose(); onLoginRequired?.(); }}
                 className="min-h-[44px] w-full rounded-[9px] bg-success py-3 text-sm font-extrabold text-success-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success"
              >
                Login Now
              </button>
              <button
                onClick={onClose}
                 className="min-h-[44px] w-full rounded-[9px] border border-border bg-background py-3 text-sm font-extrabold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden p-4">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-[20px] border border-border bg-card text-foreground">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Add money</p>
            <h2 className="text-xl font-extrabold tracking-[-.03em]">Deposit</h2>
          </div>
          <button
             className="grid h-10 w-10 place-items-center rounded-[9px] border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-border p-1.5">
          {([['online', 'Online Deposit'], ['code', 'Code Deposit']] as [Tab, string][]).map(([id, label]) => (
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
          {/* Balance */}
          <div className="flex items-center justify-between text-xs">
             <span className="font-bold uppercase tracking-[.18em] text-muted-foreground">Balance</span>
            <span className="text-sm font-black">{currency} {currentBalance}</span>
          </div>

          {tab === 'online' ? (
            <>
              {/* MTN-style registered number card */}
               <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted p-4">
                 <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[9px] border border-border bg-card text-muted-foreground" aria-label="MTN Mobile Money">
                  <Smartphone size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-extrabold">
                    {userCountry === 'Uganda' ? 'MTN Mobile Money' : 'MTN Money'}
                  </div>
                   <div className="text-xs text-muted-foreground">Registered number</div>
                </div>
                <div className="text-sm font-black tracking-wide">{phoneNumber || '—'}</div>
              </div>

              {/* Amount with currency prefix */}
              <div>
                 <label htmlFor="deposit-amount" className="mb-2 block text-xs font-bold text-muted-foreground">
                  Amount
                </label>
                 <div className="flex overflow-hidden rounded-[9px] border border-border bg-background focus-within:border-foreground">
                   <span className="grid shrink-0 place-items-center border-r border-border bg-muted px-4 text-sm font-black">
                    {currency}
                  </span>
                  <input
                    id="deposit-amount"
                    type="text"
                    inputMode="numeric"
                    value={formatAmount(amount)}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                     className="h-12 w-full bg-transparent px-4 text-sm font-bold text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>
                 <div className="mt-1.5 text-xs text-muted-foreground">
                  Min {currency} {limits.min.toLocaleString()} · Max {currency} {limits.max.toLocaleString()}
                </div>
              </div>

              {errorMessage && (
                 <div className="rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive">
                  {errorMessage}
                </div>
              )}
              {successMessage && (
                 <div className="rounded-[9px] border border-border bg-muted px-4 py-3 text-xs font-bold text-foreground">
                  {successMessage}
                </div>
              )}

              <button
                onClick={handleMobileMoneyDeposit}
                disabled={!amountValid || isProcessing}
                 className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[9px] bg-success py-3.5 text-sm font-extrabold text-success-foreground transition hover:opacity-90 disabled:opacity-40"
              >
                {isProcessing ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-success-foreground border-t-transparent" />
                    <span>Processing…</span>
                  </>
                ) : (
                  <>DEPOSIT</>
                )}
              </button>

              {/* What happens next */}
               <div className="rounded-2xl border border-border bg-muted p-4 text-xs leading-5 text-muted-foreground">
                 <div className="mb-1 font-extrabold text-foreground">What happens next?</div>
                1. Tap DEPOSIT and a payment request is sent to your registered number.<br />
                2. Approve the request on your phone.<br />
                3. Your balance updates as soon as the payment is confirmed.
              </div>
            </>
          ) : (
            <>
              {/* Code deposit instructions */}
               <div className="rounded-2xl border border-border bg-muted p-4 text-xs leading-5 text-muted-foreground">
                 <div className="mb-1 flex items-center gap-2 font-extrabold text-foreground">
                  <Ticket size={15} /> Deposit with a teller code
                </div>
                Give the teller your account ID and cash. They will give you a
                one-time code — enter it below and the money is added instantly.
                {accountId != null && (
                     <div className="mt-3 flex items-center justify-between rounded-[9px] border border-border bg-background px-3 py-2">
                     <span className="font-bold text-foreground">Your account ID</span>
                     <span className="text-base font-black text-foreground">{accountId}</span>
                  </div>
                )}
              </div>

              <div>
                 <label htmlFor="voucher-code" className="mb-2 block text-xs font-bold text-muted-foreground">
                  Voucher code
                </label>
                <input
                  id="voucher-code"
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                  placeholder="e.g. AB2CD-EF3GH"
                   className="h-12 w-full rounded-[9px] border border-border bg-background px-4 text-center text-base font-black tracking-[.15em] text-foreground outline-none placeholder:font-bold placeholder:tracking-normal placeholder:text-muted-foreground focus:border-foreground"
                />
              </div>

              {errorMessage && (
                 <div className="rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive">
                  {errorMessage}
                </div>
              )}

              <button
                onClick={handleRedeemVoucher}
                disabled={voucherCode.trim().length < 6 || isProcessing}
                 className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[9px] bg-success py-3.5 text-sm font-extrabold text-success-foreground transition hover:opacity-90 disabled:opacity-40"
              >
                {isProcessing ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-success-foreground border-t-transparent" />
                    <span>Checking code…</span>
                  </>
                ) : (
                  <>
                    <Check size={17} /> REDEEM CODE
                  </>
                )}
              </button>

               <p className="text-center text-[11px] text-muted-foreground">
                Codes work once and only for the account they were issued for.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
