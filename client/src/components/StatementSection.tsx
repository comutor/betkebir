import { useState, useEffect, useMemo, type ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Download,
  FileText,
  Gift,
  Plane,
  Store,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react';

// NOTE (admin/teller flow — planned, not built yet):
// A future admin page will let counter tellers place customers' selected
// tickets and deposit customer cash (direct to account, or by printing a
// voucher code the customer redeems on the website). Those teller deposits
// will arrive here as regular 'deposit' transactions with an
// "Agent deposit at counter" description, so this statement already shows
// them correctly once that flow exists.

interface Transaction {
  id: number;
  type: string;
  amount: string;
  description: string;
  date: string;
  status: 'completed' | 'pending' | 'failed';
  balance?: string;
}

interface StatementSectionProps {
  onBack?: () => void;
  userCountry?: string;
  userId?: number;
}

const TYPE_META: Record<string, { label: string; icon: ReactNode }> = {
  deposit: { label: 'Deposit', icon: <ArrowDownToLine size={18} /> },
  withdrawal: { label: 'Withdrawal', icon: <ArrowUpFromLine size={18} /> },
  bet_placed: { label: 'Bet placed', icon: <Target size={18} /> },
  bet_won: { label: 'Winnings', icon: <Trophy size={18} /> },
  bet_refund: { label: 'Bet refund', icon: <Gift size={18} /> },
  aviator_bet: { label: 'Aviator bet', icon: <Plane size={18} /> },
  aviator_win: { label: 'Aviator win', icon: <Plane size={18} /> },
  withdrawal_requested: { label: 'Withdrawal requested', icon: <ArrowUpFromLine size={18} /> },
  withdrawal_completed: { label: 'Withdrawal paid out', icon: <ArrowUpFromLine size={18} /> },
  withdrawal_failed: { label: 'Withdrawal failed — money returned', icon: <ArrowDownToLine size={18} /> },
  withdrawal_reversed: { label: 'Withdrawal reversed — money returned', icon: <ArrowDownToLine size={18} /> },
  withdrawal_expired: { label: 'Code expired — money returned', icon: <ArrowDownToLine size={18} /> },
};

const WITHDRAWAL_TYPES = ['withdrawal', 'withdrawal_requested', 'withdrawal_completed', 'withdrawal_failed', 'withdrawal_reversed', 'withdrawal_expired'];

const FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'deposit', label: 'Deposits' },
  { id: 'withdrawal', label: 'Withdrawals' },
  { id: 'bets', label: 'Bets' },
  { id: 'wins', label: 'Wins' },
];

const BET_TYPES = ['bet_placed', 'aviator_bet'];
const WIN_TYPES = ['bet_won', 'bet_refund', 'aviator_win'];

export function StatementSection({ onBack, userCountry }: StatementSectionProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  const currency = userCountry === 'Uganda' ? 'UGX' : 'SSP';

  useEffect(() => {
    fetchTransactions();
  }, []);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await fetch('/api/user/transactions', {
        credentials: 'include',
      });
      if (!response.ok) {
        setError(response.status === 401
          ? 'Please log in to view your statement.'
          : 'Could not load your statement. Please try again.');
        return;
      }
      const data = await response.json();
      setTransactions(data.transactions || []);
    } catch (err) {
      console.error('Error fetching transactions:', err);
      setError('Could not load your statement. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    if (filter === 'all') return transactions;
    if (filter === 'bets') return transactions.filter(t => BET_TYPES.includes(t.type));
    if (filter === 'wins') return transactions.filter(t => WIN_TYPES.includes(t.type));
    if (filter === 'withdrawal') return transactions.filter(t => WITHDRAWAL_TYPES.includes(t.type));
    return transactions.filter(t => t.type === filter);
  }, [transactions, filter]);

  // Group by calendar day (transactions arrive newest first)
  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of filtered) {
      const key = new Date(t.date).toDateString();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const isCredit = (t: Transaction) => parseFloat(t.amount) >= 0;

  const formatMoney = (value: string) => {
    const num = Math.abs(parseFloat(value));
    return isNaN(num) ? value : num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatDayHeader = (dateKey: string) => {
    const d = new Date(dateKey);
    return d
      .toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
      .toUpperCase();
  };

  const metaFor = (t: Transaction) => {
    if (TYPE_META[t.type]) return TYPE_META[t.type];
    if (t.description?.toLowerCase().includes('agent')) {
      return { label: 'Agent deposit', icon: <Store size={18} /> };
    }
    return { label: t.type.replace(/_/g, ' '), icon: <Wallet size={18} /> };
  };

  const exportStatement = () => {
    const headers = ['Date', 'Type', 'Description', 'Amount', 'Balance'];
    const csvContent = [
      headers.join(','),
      ...filtered.map(t => [
        new Date(t.date).toISOString(),
        metaFor(t).label,
        `"${t.description}"`,
        `${isCredit(t) ? '+' : '-'}${formatMoney(t.amount)}`,
        t.balance ? formatMoney(t.balance) : '',
      ].join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betkebir-statement-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-[calc(100dvh_-_var(--top-nav-h,76px)_-_7rem)] bg-background text-foreground">
      <div className="mx-auto max-w-[720px] px-4 pt-5 sm:px-6">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                aria-label="Go back"
                onClick={onBack}
                className="grid h-11 w-11 place-items-center rounded-[10px] border border-border text-foreground transition hover:bg-muted"
              >
                <ArrowLeft size={19} strokeWidth={2.1} />
              </button>
            )}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.24em] text-muted-foreground">betKebir</div>
              <h1 className="mt-0.5 text-[18px] font-extrabold tracking-[-.03em]">Statement</h1>
            </div>
          </div>
          <button
            onClick={exportStatement}
            disabled={filtered.length === 0}
            className="flex min-h-11 items-center gap-2 rounded-[10px] border border-border px-4 py-2 text-xs font-extrabold text-foreground transition hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
          >
            <Download size={15} />
            Export
          </button>
        </header>

        {/* Filter pills */}
        <div className="mt-5 flex gap-1.5 overflow-x-auto rounded-full bg-[#111] p-1.5 scrollbar-hide">
          {FILTERS.map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-extrabold transition ${
                filter === f.id
                  ? 'bg-[#292929] text-white'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Ledger */}
        <div className="mt-5">
          {loading ? (
            <div className="py-16 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-foreground border-t-transparent"></div>
              <p className="mt-3 text-sm text-muted-foreground">Loading statement...</p>
            </div>
          ) : error ? (
            <div className="py-16 text-center">
              <p className="text-sm font-bold text-destructive">{error}</p>
              <button
                onClick={fetchTransactions}
                className="min-h-11 rounded-[10px] border border-border px-5 py-2 text-xs font-extrabold transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
              >
                Retry
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className="py-16 text-center">
              <span className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-muted text-muted-foreground">
                <FileText size={28} />
              </span>
              <h3 className="mb-1 text-lg font-extrabold tracking-[-.03em]">No Transactions Yet</h3>
              <p className="text-sm text-muted-foreground">
                Deposits, bets, and winnings will appear here as they happen.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {groups.map(([day, items]) => (
                <div key={day}>
                  <div className="border-b border-border bg-muted/60 px-4 py-2 text-[11px] font-extrabold tracking-[.08em] text-muted-foreground">
                    {formatDayHeader(day)}
                  </div>
                  {items.map(t => {
                    const meta = metaFor(t);
                    const credit = isCredit(t);
                    return (
                      <div
                        key={t.id}
                        className="flex items-center gap-3 border-b border-border px-4 py-3.5 last:border-b-0 hover:bg-muted/40"
                      >
                        <span
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                            credit
                              ? 'bg-success text-white'
                              : 'bg-muted text-foreground'
                          }`}
                        >
                          {meta.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-sm font-extrabold">{t.description}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {meta.label} · {new Date(t.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                        <div className="text-right">
                          <div
                            className={`text-sm font-black ${
                              credit ? 'text-success' : 'text-foreground'
                            }`}
                          >
                            {credit ? '+' : '\u2212'} {currency} {formatMoney(t.amount)}
                          </div>
                          {t.balance != null && (
                            <div className="mt-0.5 text-xs font-semibold text-muted-foreground">
                              {currency} {formatMoney(t.balance)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
