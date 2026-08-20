/**
 * Centralized match-status system — the single source of truth every page
 * uses to decide whether a fixture is upcoming, live, or over.
 *
 *   provider fixture → server (mapStatus) → this normalizer → every UI page
 *
 * Server-side statuses arriving here: "not_started" | "in_play" | "finished"
 * | "postponed" | "cancelled" plus the endpoint projections "upcoming" |
 * "live" and raw provider labels that may leak through legacy paths
 * ("NS", "HT", "FT", "1st", ...). All are mapped; nothing is hard-coded
 * per page.
 */

export type NormalizedMatchStatus =
  | 'UPCOMING'
  | 'LIVE'
  | 'HALF_TIME'
  | 'FINISHED'
  | 'POSTPONED'
  | 'CANCELLED'
  | 'SUSPENDED';

export function normalizeMatchStatus(raw?: string | null): NormalizedMatchStatus {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return 'UPCOMING';
  if (s === 'ht' || s === 'half_time' || s === 'half time' || s === 'break') return 'HALF_TIME';
  if (
    s === 'in_play' || s === 'live' || s === 'inplay' ||
    s.startsWith('inplay_') || s === '1st half' || s === '2nd half' ||
    s === '1st' || s === '2nd' || // raw provider period labels are live states
    s === 'et' || s === 'penalties'
  ) return 'LIVE';
  if (
    s === 'finished' || s === 'ft' || s === 'full_time' || s === 'full time' ||
    s === 'aet' || s === 'ft_pen' || s === 'ended'
  ) return 'FINISHED';
  if (s === 'postponed') return 'POSTPONED';
  if (s === 'cancelled' || s === 'canceled' || s === 'abandoned') return 'CANCELLED';
  if (s === 'suspended' || s === 'interrupted') return 'SUSPENDED';
  if (s === 'not_started' || s === 'upcoming' || s === 'ns' || s === 'tba' || s === 'scheduled') return 'UPCOMING';
  // Unknown provider label — never guess "live"; treat as upcoming.
  return 'UPCOMING';
}

/** LIVE and HALF_TIME both count as "on now" for feeds and counters. */
export function isLiveStatus(status: NormalizedMatchStatus): boolean {
  return status === 'LIVE' || status === 'HALF_TIME';
}

export function isUpcomingStatus(status: NormalizedMatchStatus): boolean {
  return status === 'UPCOMING';
}

/** Anything a shelf or feed should no longer display as an active fixture. */
export function isInactiveStatus(status: NormalizedMatchStatus): boolean {
  return status === 'FINISHED' || status === 'CANCELLED' || status === 'POSTPONED';
}

/** Minimal shape shared by every listing's match objects. */
export interface StatusLike {
  status?: string | null;
  isLive?: boolean;
  commenceTime?: string | null;
}

/** Normalize from whichever fields a listing happens to carry. */
export function matchStatusOf(m: StatusLike): NormalizedMatchStatus {
  if (m.status) return normalizeMatchStatus(m.status);
  if (m.isLive) return 'LIVE';
  return 'UPCOMING';
}

/** Ascending kickoff comparator — the only ordering upcoming shelves use. */
export function byKickoff(a: StatusLike, b: StatusLike): number {
  return kickoffMs(a.commenceTime) - kickoffMs(b.commenceTime);
}

function kickoffMs(iso?: string | null): number {
  if (!iso) return Number.MAX_SAFE_INTEGER;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

/** Upcoming fixtures only, earliest kickoff first. */
export function upcomingSorted<T extends StatusLike>(matches: T[]): T[] {
  return matches.filter((m) => isUpcomingStatus(matchStatusOf(m))).sort(byKickoff);
}

/** Live fixtures only, earliest kickoff first (longest-running at top). */
export function liveSorted<T extends StatusLike>(matches: T[]): T[] {
  return matches.filter((m) => isLiveStatus(matchStatusOf(m))).sort(byKickoff);
}

/** Independent counters for a fixture set (league row indicators etc.). */
export function countByStatus(matches: StatusLike[]): {
  total: number;
  live: number;
  upcoming: number;
  finished: number;
} {
  let live = 0, upcoming = 0, finished = 0;
  for (const m of matches) {
    const s = matchStatusOf(m);
    if (isLiveStatus(s)) live++;
    else if (s === 'UPCOMING') upcoming++;
    else if (s === 'FINISHED') finished++;
  }
  return { total: matches.length, live, upcoming, finished };
}

/**
 * Kickoff label for a match card, in the viewer's local timezone.
 * Today → "10:00"; tomorrow → "Tmrw 10:00"; later → "Tue 10:00".
 * Timestamps only — never derived from manually entered strings.
 */
export function formatKickoff(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (day === today) return time;
  if (day === today + 86400000) return `Tmrw ${time}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`;
}

/**
 * Clean a provider clock label for display next to the red live dot.
 * "1H 34'" → "34'", "2H 67'" → "67'", "HT" → "HT", bare "1st"/"2nd"
 * period labels are never shown raw.
 */
export function formatLiveMinute(raw?: string | null): string {
  const s = (raw ?? '').trim();
  if (!s) return 'LIVE';
  if (/^ht$/i.test(s) || /half.?time/i.test(s)) return 'HT';
  const m = s.match(/(\d+\+?)'?$/);
  if (m && /['H\d]/.test(s)) {
    // Keep an ET prefix so extra-time minutes aren't ambiguous.
    return /(^|\s)ET(\s|$)/i.test(s) ? `ET ${m[1]}'` : `${m[1]}'`;
  }
  if (/^(1st|2nd|inplay.*|live)$/i.test(s)) return 'LIVE';
  return s;
}
