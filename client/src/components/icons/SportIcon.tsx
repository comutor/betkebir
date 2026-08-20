/**
 * Consistent stroke-based sport icons (24x24 viewBox, currentColor).
 * Lucide doesn't ship most sport balls, so these are drawn to match
 * lucide's visual weight (round caps/joins, ~1.8 stroke).
 */

interface SportIconProps {
  sport: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

const PATHS: Record<string, JSX.Element> = {
  football: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5 15.9 10.3 14.4 14.9 9.6 14.9 8.1 10.3Z" />
      <path d="M12 3v4.5M15.9 10.3l4.4-1.5M14.4 14.9l2.7 3.8M9.6 14.9l-2.7 3.8M8.1 10.3 3.7 8.8" />
    </>
  ),
  basketball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3v18" />
      <path d="M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8" />
    </>
  ),
  tennis: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M4.5 6.2c4.1 1.3 4.1 10.3 0 11.6M19.5 6.2c-4.1 1.3-4.1 10.3 0 11.6" />
    </>
  ),
  cricket: (
    <>
      <path d="m5 19 9.5-9.5" />
      <path d="M14.5 9.5 18 6l1.5 1.5-3.5 3.5L14.5 12l-2 -1Z" />
      <circle cx="7" cy="7" r="2.5" />
    </>
  ),
  hockey: (
    <>
      <path d="M4 4l5.5 11.5a2.5 2.5 0 0 0 2.2 1.5H15" />
      <path d="M20 4l-5.5 11.5" />
      <circle cx="17.5" cy="18.5" r="1.5" />
    </>
  ),
  volleyball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 12a8 8 0 0 0-8.5 3M12 12a8 8 0 0 1 7-8M12 12a8 8 0 0 1 1.5 8.8" />
      <path d="M12 3v9" />
    </>
  ),
  rugby: (
    <>
      <ellipse cx="12" cy="12" rx="9.5" ry="6.5" transform="rotate(-45 12 12)" />
      <path d="M9 15l6-6M10 12l2 2M12 10l2 2" />
    </>
  ),
  baseball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M6 5.3c1.8 1.8 1.8 11.6 0 13.4M18 5.3c-1.8 1.8-1.8 11.6 0 13.4" />
    </>
  ),
};

export function SportIcon({ sport, size = 16, strokeWidth = 1.8, className }: SportIconProps) {
  const paths = PATHS[sport];
  if (!paths) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths}
    </svg>
  );
}
