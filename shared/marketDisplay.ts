// ONE source of truth for customer-facing bet-selection labels — shared by
// server (snapshotting descriptions at placement) and client (betslip,
// my bets, receipts).
//
// Providers describe selections with raw codes ("1", "X", "2", "Over",
// "Home/Yes", "2:1"…). Customers must never see an unexplained code, so every
// surface that shows a selection (betslip, my bets, history, receipts,
// confirmations) formats it through `formatBetSelection`.
//
// IMPORTANT: this is presentation only. The raw `selection` string stays
// untouched in state, storage and API calls — settlement, validation and
// reconciliation still use the canonical value.

export interface SelectionLike {
  /** Canonical provider outcome (never mutated), e.g. "1", "Over", "2:1". */
  selection: string;
  /** Optional presentation label already attached at pick time. */
  displayLabel?: string;
  /** Market name, e.g. "Clean Sheet Yes", "Goals Over/Under 2.5". */
  marketName?: string;
  /** Internal market key, e.g. "1x2", "sm-17-Yes", "sm-6--1.5". */
  marketType?: string;
  /** "Home Team vs Away Team" — fallback source for team names. */
  eventName?: string;
  homeTeam?: string;
  awayTeam?: string;
}

interface Teams {
  home: string | null;
  away: string | null;
}

function resolveTeams(s: SelectionLike): Teams {
  if (s.homeTeam && s.awayTeam) return { home: s.homeTeam, away: s.awayTeam };
  const parts = (s.eventName || '').split(/\s+vs\.?\s+/i);
  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
    return { home: parts[0].trim(), away: parts[1].trim() };
  }
  return { home: null, away: null };
}

/** Map a single side token to a team name; null if not a side token. */
function sideName(token: string, t: Teams): string | null {
  const k = token.trim().toLowerCase();
  if (k === '1' || k === 'home') return t.home ?? 'Home';
  if (k === '2' || k === 'away') return t.away ?? 'Away';
  if (k === 'x' || k === 'draw' || k === 'tie') return 'Draw';
  return null;
}

/** Replace "Home"/"Away"/"Home Team"/"Away Team" words inside text with team names. */
function humanizeSides(text: string, t: Teams): string {
  let out = text;
  if (t.home) out = out.replace(/\bhome(?:\s+team)?\b/gi, t.home);
  if (t.away) out = out.replace(/\baway(?:\s+team)?\b/gi, t.away);
  return out;
}

const fmtLine = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** Unit for over/under style markets, inferred from the market name. */
function unitOf(marketName: string): string {
  const m = marketName.toLowerCase();
  if (m.includes('corner')) return 'Corners';
  if (m.includes('card') || m.includes('booking')) return 'Cards';
  if (m.includes('shot')) return 'Shots';
  return 'Goals';
}

/**
 * Format a selection for customers. Falls back to `displayLabel`, then the
 * raw selection, when no richer description can be built — never invents
 * meaning it can't derive from the structured data.
 */
export interface FormatOptions {
  /**
   * Compact mode for odds buttons that already sit under a market-section
   * title: decodes side codes to team names but doesn't repeat the market
   * name (e.g. Clean Sheet "2" → "AGF", not "AGF — Clean Sheet: No").
   */
  compact?: boolean;
}

export function formatBetSelection(s: SelectionLike, opts: FormatOptions = {}): string {
  const t = resolveTeams(s);
  const sel = (s.selection || '').trim();
  const marketName = (s.marketName || '').trim();
  const marketType = (s.marketType || '').trim();
  const famMatch = marketType.match(/^sm-(\d+)(?:-(.+))?$/);
  const famId = famMatch ? parseInt(famMatch[1], 10) : null;
  const variant = famMatch?.[2] ?? '';

  // ---- 1X2 / winner markets: sides map straight to team names ----
  if (marketType === '1x2' || famId === 10 /* Draw No Bet */ || famId === 266) {
    const side = sideName(sel, t);
    if (side) return side;
  }

  // ---- Double Chance: "Home/Draw" or "1X" → "Team or Draw" ----
  if (famId === 2 || /double chance/i.test(marketName)) {
    const parts = sel.includes('/')
      ? sel.split('/')
      : sel.length === 2
        ? [sel[0], sel[1]]
        : null;
    if (parts && parts.length === 2) {
      const a = sideName(parts[0], t);
      const b = sideName(parts[1], t);
      if (a && b) return `${a} or ${b}`;
    }
  }

  // ---- Clean Sheet (sm-17-Yes / sm-17-No): selection picks the team ----
  if (famId === 17) {
    const side = sideName(sel, t);
    const yn = /no/i.test(variant) ? 'No' : /yes/i.test(variant) ? 'Yes' : null;
    if (side && yn) return opts.compact ? side : `${side} — Clean Sheet: ${yn}`;
  }

  // ---- Team Total Goals (sm-86-Over 1.5): selection picks the team ----
  if (famId === 86) {
    const side = sideName(sel, t);
    const v = variant.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/i);
    if (side && v) return opts.compact ? side : `${side} — ${v[1]} ${v[2]} Goals`;
  }

  // ---- Handicaps: line lives in the marketType; away mirrors for Asian ----
  const isAsianH = famId !== null && [6, 26, 104, 106].includes(famId);
  const isEuroH = famId !== null && [32, 56, 94, 96].includes(famId);
  if ((isAsianH || isEuroH) && variant) {
    const line = parseFloat(variant);
    const side = sideName(sel, t);
    if (side && Number.isFinite(line)) {
      if (side === 'Draw') return `Draw (${fmtLine(line)})`;
      const isAway = /^(2|away)$/i.test(sel);
      const shown = isAsianH && isAway ? -line : line;
      return `${side} (${fmtLine(shown)})`;
    }
  }

  // ---- Correct score: "2:1" → "HomeTeam 2:1 AwayTeam" ----
  if (/^\d+:\d+$/.test(sel) && t.home && t.away) {
    return `${t.home} ${sel} ${t.away}`;
  }

  // ---- Over/Under line markets: "Over" + line from marketType/name ----
  if (/^(over|under)$/i.test(sel)) {
    const line = variant && Number.isFinite(parseFloat(variant))
      ? variant
      : (marketName.match(/(\d+(?:\.\d+)?)\s*$/)?.[1] ?? null);
    if (line) {
      const dir = sel[0].toUpperCase() + sel.slice(1).toLowerCase();
      const unit = unitOf(marketName);
      // Team-specific totals like "Total - Away 0.5" name the side.
      const teamRef = /\b(home|away)\b/i.exec(marketName)?.[1];
      const team = teamRef ? sideName(teamRef, t) : null;
      const base = `${dir} ${line} ${unit}`;
      return team && team !== 'Draw' ? `${team} — ${base}` : base;
    }
  }

  // ---- Combos: "Home/Yes" (result+BTTS), "Over 2.5 & Yes" ----
  if (famId === 13 && sel.includes('/')) {
    const [res, yn] = sel.split('/');
    const side = sideName(res, t);
    if (side && /^(yes|no)$/i.test(yn)) {
      return `${side} & Both Teams To Score: ${yn[0].toUpperCase()}${yn.slice(1).toLowerCase()}`;
    }
  }
  if (famId === 82) {
    const m = sel.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)\s*&\s*(Yes|No)$/i);
    if (m) return `${m[1]} ${m[2]} Goals & Both Teams To Score: ${m[3]}`;
  }

  // ---- HT/FT: "Home/Draw" or "1 - 2" → "HT HomeTeam / FT AwayTeam" ----
  if (famId === 49 || famId === 29 || /ht\s*\/\s*ft/i.test(marketName)) {
    // Providers use both "/" and " - " separators across HT/FT families.
    const parts = sel.includes('/') ? sel.split('/') : sel.split(/\s+-\s+/);
    if (parts.length === 2) {
      const a = sideName(parts[0], t);
      const b = sideName(parts[1], t);
      if (a && b) return `HT ${a} / FT ${b}`;
    }
  }

  // ---- Plain Yes/No: anchor to the (humanized) market name ----
  if (/^(yes|no)$/i.test(sel) && opts.compact) {
    return sel[0].toUpperCase() + sel.slice(1).toLowerCase();
  }
  if (/^(yes|no)$/i.test(sel) && marketName) {
    const label = humanizeSides(marketName.replace(/\s*(yes|no)\s*$/i, '').trim(), t);
    return `${label}: ${sel[0].toUpperCase()}${sel.slice(1).toLowerCase()}`;
  }

  // ---- Legacy handicap-style display labels: "2 (+1.5)" → "AGF (+1.5)" ----
  if (s.displayLabel) {
    const m = s.displayLabel.match(/^([12X]|Home|Away|Draw|Tie)\s*\((.+)\)$/i);
    const side = m ? sideName(m[1], t) : null;
    if (m && side) return `${side} (${m[2]})`;
  }

  // ---- Generic side tokens ("Home", "Away", "Draw" are unambiguous) ----
  // Bare numeric codes ("1"/"2") are only decoded when the market is
  // provably a side market — otherwise a wrong team claim is worse than a
  // labelled code.
  const isSideMarket =
    /winner|draw no bet|result|to win|clean sheet|handicap|double chance/i.test(marketName);
  const isWordSide = /^(home|away|draw|tie|x)$/i.test(sel);
  const single = sideName(sel, t);
  if (single && (isWordSide || isSideMarket)) return single;
  if (sel.includes('/')) {
    const parts = sel.split('/').map((p) => sideName(p, t) ?? humanizeSides(p.trim(), t));
    if (parts.every(Boolean)) return parts.join(' / ');
  }

  // ---- Fallbacks: existing display label, humanized raw selection ----
  if (s.displayLabel) {
    // Old handicap labels like "2 (+1.5)" — translate the leading code.
    const m = s.displayLabel.match(/^([12X])\s*\((.+)\)$/i);
    const side = m ? sideName(m[1], t) : null;
    if (m && side) return `${side} (${m[2]})`;
    return humanizeSides(s.displayLabel, t);
  }
  // Undecodable bare code: anchor it to the market name so it's never an
  // unexplained "1"/"2" on its own.
  if (/^[12X]$/i.test(sel) && marketName) {
    return `${humanizeSides(marketName, t)} — ${sel}`;
  }
  return humanizeSides(sel, t);
}

// ---------------------------------------------------------------------------
// Structured description layer: provider market/variant/selection data →
// { marketLabel, period, selectionLabel, displayText }. The displayText is
// SNAPSHOTTED onto the bet at placement so historical bets keep saying
// exactly what the customer selected even if provider naming changes later.
// ---------------------------------------------------------------------------

export interface SelectionDescription {
  /** Human market family, e.g. "Match Result", "Total Goals", "Clean Sheet". */
  marketLabel: string;
  /** Settlement window: "Full Time" | "1st Half" | "2nd Half" | "HT/FT". */
  period: string;
  /** Human selection, e.g. "AGF to Win", "Over 1.5 Goals", "Odense BK or Draw". */
  selectionLabel: string;
  /** Complete customer-facing line: "Match Result — AGF to Win • Full Time". */
  displayText: string;
}

/** Settlement window inferred from the provider market name. */
export function periodOf(marketName: string, marketType?: string): string {
  const m = (marketName || '').toLowerCase();
  const famMatch = (marketType || '').match(/^sm-(\d+)/);
  const famId = famMatch ? parseInt(famMatch[1], 10) : null;
  if (famId === 49 || famId === 29 || /ht\s*\/\s*ft|half\s*time\s*\/\s*full\s*time/i.test(m)) return 'HT/FT';
  if (/(1st|first)[\s-]?half|half[\s-]?time(?!\s*\/)/.test(m)) return '1st Half';
  if (/(2nd|second)[\s-]?half/.test(m)) return '2nd Half';
  return 'Full Time';
}

/** Human market family name, decoded from marketType/marketName. */
export function marketLabelOf(s: SelectionLike): string {
  const marketName = (s.marketName || '').trim();
  const marketType = (s.marketType || '').trim();
  const famMatch = marketType.match(/^sm-(\d+)(?:-(.+))?$/);
  const famId = famMatch ? parseInt(famMatch[1], 10) : null;
  const m = marketName.toLowerCase();
  const t = resolveTeams(s);

  if (marketType === '1x2' || famId === 1 || /^(match winner|full time result|1x2)/.test(m)) return 'Match Result';
  if (famId === 10 || /draw no bet/.test(m)) return 'Draw No Bet';
  if (famId === 2 || /double chance/.test(m)) return 'Double Chance';
  if (famId === 17 || /clean sheet/.test(m)) return 'Clean Sheet';
  if (famId === 14 || /both teams to score|btts/.test(m)) return 'Both Teams To Score';
  if (famId !== null && [6, 26, 104, 106].includes(famId)) return 'Asian Handicap';
  if (famId !== null && [32, 56, 94, 96].includes(famId)) return 'Handicap';
  if (/handicap/.test(m)) return 'Handicap';
  if (famId === 86 || /team.*(goals|total)|total\s*-\s*(home|away)/.test(m)) {
    const teamRef = /\b(home|away)\b/i.exec(marketName)?.[1];
    const team = teamRef ? sideName(teamRef, t) : null;
    return team && team !== 'Draw' ? `${team} Total Goals` : 'Team Total Goals';
  }
  if (/^\d+:\d+$/.test((s.selection || '').trim()) || /correct score/.test(m)) return 'Correct Score';
  if (famId === 49 || famId === 29 || /ht\s*\/\s*ft/.test(m)) return 'Half Time / Full Time';
  if (/^(over|under)$/i.test((s.selection || '').trim()) || /over\/under|total/.test(m)) {
    return `Total ${unitOf(marketName)}`;
  }
  if (/odd|even/.test(m)) return 'Odd / Even Goals';
  // Fallback: humanized provider name, stripped of trailing line/Yes/No noise
  const cleaned = marketName
    .replace(/\s*(yes|no)\s*$/i, '')
    .replace(/\s*\d+(?:\.\d+)?\s*$/, '')
    .trim();
  return humanizeSides(cleaned || marketName || 'Market', t) || 'Market';
}

/**
 * Full structured description for a selection. `displayText` is the complete
 * customer-facing line and is what gets snapshotted at bet placement.
 */
export function describeSelection(s: SelectionLike): SelectionDescription {
  const marketLabel = marketLabelOf(s);
  const period = periodOf(s.marketName || '', s.marketType);
  let selectionLabel = formatBetSelection(s);
  // "AGF" alone is ambiguous on a receipt — winner markets say "to Win".
  if ((marketLabel === 'Match Result' || marketLabel === 'Draw No Bet') && selectionLabel !== 'Draw') {
    selectionLabel = `${selectionLabel} to Win`;
  }
  // Avoid stuttering when the selection label already names the market
  // ("AGF — Clean Sheet: No" must not become "Clean Sheet — AGF — Clean
  // Sheet: No").
  const base = selectionLabel.toLowerCase().includes(marketLabel.toLowerCase())
    ? selectionLabel
    : `${marketLabel} — ${selectionLabel}`;
  const displayText = period === 'HT/FT' ? base : `${base} • ${period}`;
  return { marketLabel, period, selectionLabel, displayText };
}
