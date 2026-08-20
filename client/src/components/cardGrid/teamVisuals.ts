// Shared Card Grid visual helpers — team badge colors, abbreviations, time formatting.
// Used across the redesigned match cards so every section shares one visual language.

export const TEAM_CONFIG: Record<string, { bg: string; text: string }> = {
  'Arsenal':          { bg: 'bg-red-600',     text: 'text-white' },
  'Chelsea':          { bg: 'bg-blue-700',    text: 'text-white' },
  'Manchester City':  { bg: 'bg-sky-400',     text: 'text-slate-900' },
  'Liverpool':        { bg: 'bg-red-700',     text: 'text-white' },
  'Manchester United':{ bg: 'bg-red-700',     text: 'text-white' },
  'Newcastle':        { bg: 'bg-zinc-800',    text: 'text-white' },
  'Tottenham':        { bg: 'bg-slate-100',   text: 'text-slate-900' },
  'West Ham':         { bg: 'bg-purple-800',  text: 'text-white' },
  'Aston Villa':      { bg: 'bg-purple-700',  text: 'text-yellow-300' },
  'Everton':          { bg: 'bg-blue-800',    text: 'text-white' },
  'Real Madrid':      { bg: 'bg-white',       text: 'text-slate-900' },
  'Barcelona':        { bg: 'bg-red-800',     text: 'text-yellow-300' },
  'Atletico Madrid':  { bg: 'bg-red-700',     text: 'text-white' },
  'Sevilla':          { bg: 'bg-white',       text: 'text-slate-900' },
  'Valencia':         { bg: 'bg-orange-500',  text: 'text-black' },
  'Real Betis':       { bg: 'bg-green-700',   text: 'text-white' },
  'Real Sociedad':    { bg: 'bg-blue-600',    text: 'text-white' },
  'Athletic Club':    { bg: 'bg-red-700',     text: 'text-white' },
  'Bayern Munich':    { bg: 'bg-red-600',     text: 'text-white' },
  'Borussia Dortmund':{ bg: 'bg-yellow-400',  text: 'text-black' },
  'Bayer Leverkusen': { bg: 'bg-red-600',     text: 'text-black' },
  'RB Leipzig':       { bg: 'bg-red-600',     text: 'text-white' },
  'Juventus':         { bg: 'bg-slate-900',   text: 'text-white' },
  'AC Milan':         { bg: 'bg-red-600',     text: 'text-black' },
  'Inter Milan':      { bg: 'bg-blue-800',    text: 'text-yellow-300' },
  'Napoli':           { bg: 'bg-sky-500',     text: 'text-white' },
  'Roma':             { bg: 'bg-red-700',     text: 'text-yellow-400' },
  'Lazio':            { bg: 'bg-sky-400',     text: 'text-white' },
  'PSG':              { bg: 'bg-indigo-900',  text: 'text-white' },
  'Marseille':        { bg: 'bg-sky-500',     text: 'text-white' },
  'Lyon':             { bg: 'bg-white',       text: 'text-slate-900' },
  'Monaco':           { bg: 'bg-red-600',     text: 'text-white' },
  'Golden State Warriors':{ bg: 'bg-yellow-500', text: 'text-blue-800' },
  'Boston Celtics':   { bg: 'bg-green-700',   text: 'text-white' },
  'LA Lakers':        { bg: 'bg-purple-700',  text: 'text-yellow-400' },
  'Miami Heat':       { bg: 'bg-red-700',     text: 'text-black' },
  'Chicago Bulls':    { bg: 'bg-red-700',     text: 'text-white' },
  'New York Knicks':  { bg: 'bg-blue-700',    text: 'text-orange-400' },
  'Carlos Alcaraz':   { bg: 'bg-blue-500',    text: 'text-white' },
  'Novak Djokovic':   { bg: 'bg-red-600',     text: 'text-white' },
  'Jannik Sinner':    { bg: 'bg-red-500',     text: 'text-white' },
  'Iga Swiatek':      { bg: 'bg-pink-600',    text: 'text-white' },
  'Aryna Sabalenka':  { bg: 'bg-blue-400',    text: 'text-white' },
};

const PALETTE: Array<{ bg: string; text: string }> = [
  { bg: 'bg-blue-600', text: 'text-white' },
  { bg: 'bg-emerald-600', text: 'text-white' },
  { bg: 'bg-orange-500', text: 'text-black' },
  { bg: 'bg-purple-600', text: 'text-white' },
  { bg: 'bg-rose-600', text: 'text-white' },
  { bg: 'bg-cyan-500', text: 'text-slate-900' },
  { bg: 'bg-amber-500', text: 'text-black' },
  { bg: 'bg-indigo-600', text: 'text-white' },
  { bg: 'bg-teal-600', text: 'text-white' },
  { bg: 'bg-pink-600', text: 'text-white' },
];

// Deterministic fallback color based on the team name so unknown teams stay stable.
export function teamConfig(name: string): { bg: string; text: string } {
  if (TEAM_CONFIG[name]) return TEAM_CONFIG[name];
  if (!name) return { bg: 'bg-slate-600', text: 'text-white' };
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

const ABBR_MAP: Record<string, string> = {
  'Arsenal': 'ARS', 'Chelsea': 'CHE', 'Manchester City': 'MCI',
  'Liverpool': 'LIV', 'Manchester United': 'MUN', 'Newcastle': 'NEW',
  'Tottenham': 'TOT', 'West Ham': 'WHU', 'Aston Villa': 'AVL', 'Everton': 'EVE',
  'Real Madrid': 'RMA', 'Barcelona': 'BAR', 'Atletico Madrid': 'ATM', 'Sevilla': 'SEV',
  'Valencia': 'VAL', 'Real Betis': 'BET', 'Real Sociedad': 'RSO', 'Athletic Club': 'ATH',
  'Bayern Munich': 'BAY', 'Borussia Dortmund': 'BVB', 'Bayer Leverkusen': 'LEV', 'RB Leipzig': 'RBL',
  'Juventus': 'JUV', 'AC Milan': 'MIL', 'Inter Milan': 'INT', 'Napoli': 'NAP', 'Roma': 'ROM', 'Lazio': 'LAZ',
  'PSG': 'PSG', 'Marseille': 'OM', 'Lyon': 'OL', 'Monaco': 'ASM',
  'Golden State Warriors': 'GSW', 'Boston Celtics': 'BOS', 'LA Lakers': 'LAL',
  'Miami Heat': 'MIA', 'Chicago Bulls': 'CHI', 'New York Knicks': 'NYK',
  'Carlos Alcaraz': 'ALC', 'Novak Djokovic': 'DJO', 'Jannik Sinner': 'SIN',
  'Iga Swiatek': 'SWI', 'Aryna Sabalenka': 'SAB',
};

export function abbreviate(name: string): string {
  if (!name) return '';
  if (ABBR_MAP[name]) return ABBR_MAP[name];
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return name.substring(0, 3).toUpperCase();
  if (words.length === 2) return (words[0][0] + words[1].substring(0, 2)).toUpperCase();
  return words.map(w => w[0]).join('').toUpperCase().substring(0, 3);
}

export function formatMatchTime(isoString: string): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today.getTime() + 86400000);
    const matchDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const timeStr = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (matchDay.getTime() === today.getTime()) return `Today, ${timeStr}`;
    if (matchDay.getTime() === tomorrow.getTime()) return `Tomorrow, ${timeStr}`;
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + `, ${timeStr}`;
  } catch {
    return '';
  }
}

export function formatOdds(odds: string | number | undefined | null): string {
  if (odds === undefined || odds === null || odds === '') return '–';
  const numeric = typeof odds === 'number' ? odds : parseFloat(odds);
  return isNaN(numeric) ? String(odds) : numeric.toFixed(2);
}
