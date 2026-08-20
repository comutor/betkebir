/**
 * Global market-category tab bar (All / Main / Goals / Other …) — reusable
 * across every match page. Horizontally scrollable; counts come from the
 * caller (never fabricated).
 */
export interface MarketCategoryTab {
  id: string;
  count: number;
}

export function MarketCategoryTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: MarketCategoryTab[];
  active: string;
  onChange: (id: string) => void;
}) {
  if (tabs.length === 0) return null;
  return (
    <div className="px-3 sm:px-4 pt-2 pb-1 overflow-x-auto scrollbar-hide">
      <div className="inline-flex items-center gap-1 border-b border-border min-w-full">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onChange(tab.id)}
            aria-pressed={active === tab.id}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 mb-1.5 text-[11px] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 ${
              active === tab.id
                ? 'bg-[#151515] text-white font-semibold'
                : 'text-muted-foreground hover:text-foreground font-medium'
            }`}
          >
            {tab.id}{' '}
            <span className={active === tab.id ? 'text-white/70' : 'text-muted-foreground'}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
