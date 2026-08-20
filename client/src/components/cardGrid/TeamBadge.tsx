import { useState } from 'react';
import { abbreviate } from './teamVisuals';

/**
 * Team crest badge: renders the real provider crest when a URL is
 * available, falling back to the team-initials square otherwise (or if
 * the image fails to load). Never invents imagery.
 */
export function TeamBadge({
  name,
  logo,
  size = 36,
  dark = false,
}: {
  name: string;
  logo?: string;
  /** Square size in px */
  size?: number;
  /** True when rendered on a dark surface (hero card) */
  dark?: boolean;
}) {
  // Track which URL failed so a corrected/updated crest URL gets retried.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showLogo = !!logo && failedUrl !== logo;

  if (showLogo) {
    return (
      <span
        className={`flex items-center justify-center shrink-0 rounded-[12px] overflow-hidden ${dark ? 'bg-white/10' : 'bg-muted'}`}
        style={{ width: size, height: size }}
      >
        <img
          src={logo}
          alt=""
          loading="lazy"
          className="object-contain"
          style={{ width: size - 8, height: size - 8 }}
          onError={() => setFailedUrl(logo!)}
        />
      </span>
    );
  }

  return (
    <span
      className={`flex items-center justify-center shrink-0 rounded-[12px] ${dark ? 'bg-white/10 text-white' : 'bg-[#191919] text-white'}`}
      style={{ width: size, height: size }}
    >
      <span className="text-[10px] font-black leading-none">{abbreviate(name)}</span>
    </span>
  );
}
