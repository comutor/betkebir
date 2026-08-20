/**
 * Global odds button — the single betting-control design used across the app.
 *
 * Two layouts:
 *  - "stacked": small muted label on top, bold odds below (compact 3-across
 *    grids: 1X2 on match cards, hero, etc.)
 *  - "row": label left (truncating gracefully), bold odds right-aligned
 *    (wider 2-across market rows where full market names fit).
 *
 * Never fabricates values — renders exactly the label/odds it is given.
 */
export interface OddsButtonProps {
  label: string;
  odds: string;
  active?: boolean;
  disabled?: boolean;
  layout?: 'stacked' | 'row';
  onClick: () => void;
  ariaLabel?: string;
}

export function OddsButton({
  label,
  odds,
  active = false,
  disabled = false,
  layout = 'stacked',
  onClick,
  ariaLabel,
}: OddsButtonProps) {
  const surface = active
    ? 'bg-success border-success text-white'
    : disabled
      ? 'bg-muted border-border cursor-not-allowed opacity-40'
      : 'bg-card border-border text-foreground hover:border-foreground/40 active:bg-muted';
  const base =
    'min-h-[44px] rounded-[10px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40';

  if (layout === 'row') {
    return (
      <button
        onClick={onClick}
        disabled={disabled}
        aria-pressed={active}
        aria-label={ariaLabel ?? `${label} odds ${odds}`}
        className={`${base} ${surface} flex items-center justify-between gap-2 px-3`}
      >
        <span
          className={`min-w-0 truncate text-[12px] font-medium text-left ${active ? 'text-white/85' : 'text-muted-foreground'}`}
        >
          {label}
        </span>
        <span className={`shrink-0 text-[15px] font-extrabold tabular-nums ${active ? 'text-white' : 'text-foreground'}`}>
          {odds}
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={ariaLabel ?? `${label} odds ${odds}`}
      className={`${base} ${surface} flex flex-col items-center justify-center px-1`}
    >
      <span
        className={`max-w-full truncate text-[10px] font-medium leading-none mb-1 ${active ? 'text-white/80' : 'text-muted-foreground'}`}
      >
        {label}
      </span>
      <span className={`text-[15px] font-extrabold leading-none tabular-nums ${active ? 'text-white' : 'text-foreground'}`}>
        {odds}
      </span>
    </button>
  );
}
