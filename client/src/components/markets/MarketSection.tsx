import { ChevronDown } from 'lucide-react';

/**
 * Global collapsible market section: white bordered card with a tappable
 * header (chevron + market title, small muted category label at right) and a
 * subtly animated expand/collapse body.
 */
export function MarketSection({
  title,
  category,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  category?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <button
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
        className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:ring-inset"
        onClick={onToggle}
      >
        <span className="flex items-center gap-2 min-w-0 text-foreground font-semibold text-[14px]">
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-200 ${collapsed ? '' : 'rotate-180'}`}
            aria-hidden="true"
          />
          <span className="truncate">{title}</span>
        </span>
        {category && (
          <span className="text-[10px] font-medium uppercase tracking-[.06em] text-muted-foreground shrink-0">
            {category}
          </span>
        )}
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}
      >
        <div className="overflow-hidden">
          <div className="px-3.5 pb-3 space-y-1.5">{children}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * Responsive odds grid: 3 columns for 3-way markets, 2 columns otherwise
 * (2-way and 4+ outcome markets get wider buttons so full market names fit).
 */
export function MarketOddsGrid({
  count,
  children,
}: {
  count: number;
  children: React.ReactNode;
}) {
  return <div className={`grid gap-1.5 ${count === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{children}</div>;
}
