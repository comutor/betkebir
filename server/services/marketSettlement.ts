/**
 * Settlement rules for generic SportMonks markets ('sm-*' market types).
 *
 * INVARIANT: displayed == placeable == settleable. Ingestion stores EVERY
 * structurally valid provider market (so the catalog is ready for future
 * expansion), but the read path (`getEventMarkets`) and bet placement
 * (`betValidation`) only expose/accept markets where every offered outcome
 * passes `canSettleOutcome` — i.e. it deterministically resolves from the
 * full-time score plus (where the family needs it) the half-time score.
 *
 * Engine design: families are keyed by the provider market id embedded in
 * the immutable marketType key ('sm-<marketId>[-<variant>]'). Each family
 * parses an outcome label into a settle function; a successful parse means
 * "settleable", the settle function runs against real scores at settlement
 * time. Families whose data we cannot yet grade are simply absent from the
 * registry — they stay stored internally and invisible to customers.
 *
 * Handicaps: 2-way Asian families (6, 26, 104, 106) are regrouped at
 * ingestion to a home-perspective line (away rows carry the mirrored sign),
 * so the variant IS the home line. 3-way families (32, 56, 94, 96) apply
 * one shared line to the home team for all three outcomes. Quarter lines
 * (.25/.75) settle as half-won/half-lost.
 *
 * Deliberately EXCLUDED families (do not add without fixing the reason):
 * - Timing/scorer markets (11, 34, 84, 85, 87, 88, 90, 102, 103, 247, 250):
 *   need goal-minute/scorer data we do not ingest.
 * - Corners (60-79, 269), cards (255), players (334, 336): need match-stat
 *   ingestion.
 * - 37 (Result/Total), 52 (Home/Away), 126 (Winning Margin), 127 (Specials):
 *   provider labels are ambiguous ("1"/"2"/"Over") and cannot be resolved
 *   deterministically.
 */

type Outcome =
  | "won"
  | "lost"
  | "void"
  | "refund"
  // Quarter-line Asian handicaps: half the stake wins/loses, half refunds.
  | "half-won"
  | "half-lost";

/** Scores context. Half-time may be unknown for legacy/finished matches. */
export type SettleScores = {
  homeScore: number | null;
  awayScore: number | null;
  htHomeScore?: number | null;
  htAwayScore?: number | null;
};

type Teams = { homeTeam: string; awayTeam: string };

type Ctx = {
  ftH: number;
  ftA: number;
  /** null when half-time score unknown — HT-dependent settles return null */
  htH: number | null;
  htA: number | null;
};

/** A parsed, guaranteed-decidable outcome. null result = missing HT data. */
type Settler = (ctx: Ctx) => Outcome | null;

/** Family = provider market id -> label parser. Parse null = not settleable. */
type Family = (label: string, variant: string, teams: Teams) => Settler | null;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

export function lineFromMarketType(marketType?: string): number | null {
  const m = marketType?.match(/^sm-\d+-([+-]?\d+(?:\.\d+)?)$/);
  return m ? parseFloat(m[1]) : null;
}

/** Variant string after 'sm-<id>-' ('' when absent). */
function variantOf(marketType: string, marketId: number): string {
  const prefix = `sm-${marketId}-`;
  return marketType.startsWith(prefix) ? marketType.slice(prefix.length) : "";
}

function familyIdOf(marketType?: string): number | null {
  const m = marketType?.match(/^sm-(\d+)(?:-|$)/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Parse a goals line. Split lines ("1.0, 1.5") and quarter lines
 * (.25/.75) are rejected — they produce half-win results our payout
 * model does not support.
 */
function cleanLine(raw: string): number | null {
  const v = raw.trim();
  if (!v || v.includes(",")) return null;
  if (!/^[+-]?\d+(\.\d+)?$/.test(v)) return null;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return null;
  // quarter lines: n*4 odd while n*2 not integer (e.g. 0.25, 1.75)
  if (Math.abs((n * 4) % 2) === 1) return null;
  return n;
}

function sideOf(raw: string, teams: Teams): "home" | "draw" | "away" | null {
  const l = raw.trim().toLowerCase();
  if (l === "draw" || l === "x" || l === "tie") return "draw";
  if (l === "home" || l === "1") return "home";
  if (l === "away" || l === "2") return "away";
  if (l === teams.homeTeam.trim().toLowerCase()) return "home";
  if (l === teams.awayTeam.trim().toLowerCase()) return "away";
  return null;
}

function resultSide(h: number, a: number): "home" | "draw" | "away" {
  return h === a ? "draw" : h > a ? "home" : "away";
}

const win = (b: boolean): Outcome => (b ? "won" : "lost");

/** Second-half goals derived from FT - HT; null when HT unknown. */
function h2(ctx: Ctx): { h: number; a: number } | null {
  if (ctx.htH === null || ctx.htA === null) return null;
  return { h: ctx.ftH - ctx.htH, a: ctx.ftA - ctx.htA };
}
function h1(ctx: Ctx): { h: number; a: number } | null {
  if (ctx.htH === null || ctx.htA === null) return null;
  return { h: ctx.htH, a: ctx.htA };
}

/**
 * Parse a handicap line. Unlike goal lines, quarter lines (.25/.75) are
 * VALID here — they settle as two half-stakes on the adjacent lines.
 * Split notation ("1.0, 1.5") is still rejected.
 */
function handicapLine(raw: string): number | null {
  const v = raw.trim();
  if (!v || v.includes(",")) return null;
  if (!/^[+-]?\d+(\.\d+)?$/.test(v)) return null;
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return null;
  // only whole, half and quarter steps
  if (!Number.isInteger(n * 4)) return null;
  return n;
}

/** Grade one side of an Asian handicap at a single (non-quarter) line. */
function ahSingle(margin: number): Outcome {
  if (margin > 0) return "won";
  if (margin === 0) return "refund";
  return "lost";
}

/** Combine the two half-stake results of a quarter line. */
function ahCombine(a: Outcome, b: Outcome): Outcome {
  if (a === b) return a;
  const set = [a, b];
  if (set.includes("won") && set.includes("refund")) return "half-won";
  if (set.includes("lost") && set.includes("refund")) return "half-lost";
  // won+lost cannot happen on adjacent quarter lines (0.5 apart)
  return "refund";
}

/* ------------------------------------------------------------------ */
/* family builders                                                     */
/* ------------------------------------------------------------------ */

/**
 * 2-way Asian handicap. The variant is the HOME line (ingestion regroups
 * away rows to the mirrored sign): home margin = (h - a) + L, away margin
 * = (a - h) - L. Quarter lines split into two half-stakes at L ± 0.25.
 */
function asianHandicap(period: "ft" | "h1"): Family {
  return (label, variant, teams) => {
    const line = handicapLine(variant);
    if (line === null) return null;
    const side = sideOf(label, teams);
    if (side !== "home" && side !== "away") return null;
    const isQuarter = !Number.isInteger(line * 2);
    return (ctx) => {
      const s = period === "ft" ? { h: ctx.ftH, a: ctx.ftA } : h1(ctx);
      if (!s) return null;
      const marginAt = (l: number) =>
        side === "home" ? s.h - s.a + l : s.a - s.h - l;
      if (!isQuarter) return ahSingle(marginAt(line));
      return ahCombine(
        ahSingle(marginAt(line - 0.25)),
        ahSingle(marginAt(line + 0.25))
      );
    };
  };
}

/**
 * 3-way (European) handicap. One shared line applies to the HOME team for
 * all three outcomes; result is the adjusted 1X2 — no pushes, no refunds.
 * Fractional lines make a "Draw" undecidable, so only whole lines parse.
 */
function europeanHandicap(period: "ft" | "h1"): Family {
  return (label, variant, teams) => {
    const line = handicapLine(variant);
    if (line === null || !Number.isInteger(line)) return null;
    const side = sideOf(label, teams);
    if (!side) return null;
    return (ctx) => {
      const s = period === "ft" ? { h: ctx.ftH, a: ctx.ftA } : h1(ctx);
      if (!s) return null;
      return win(resultSide(s.h + line, s.a) === side);
    };
  };
}

type Period = "ft" | "h1" | "h2";
function periodScore(ctx: Ctx, p: Period): { h: number; a: number } | null {
  if (p === "ft") return { h: ctx.ftH, a: ctx.ftA };
  return p === "h1" ? h1(ctx) : h2(ctx);
}

/** Over/Under on a period's total goals; line from the variant. */
function overUnder(period: Period): Family {
  return (label, variant) => {
    const line = cleanLine(variant);
    if (line === null) return null;
    const l = label.trim().toLowerCase();
    if (l !== "over" && l !== "under") return null;
    return (ctx) => {
      const s = periodScore(ctx, period);
      if (!s) return null;
      const total = s.h + s.a;
      if (total === line) return "refund"; // whole-number push
      return win(l === "over" ? total > line : total < line);
    };
  };
}

/** Over/Under on one team's goals; line from the variant. */
function teamOverUnder(team: "home" | "away"): Family {
  return (label, variant) => {
    const line = cleanLine(variant);
    if (line === null) return null;
    const l = label.trim().toLowerCase();
    if (l !== "over" && l !== "under") return null;
    return (ctx) => {
      const goals = team === "home" ? ctx.ftH : ctx.ftA;
      if (goals === line) return "refund";
      return win(l === "over" ? goals > line : goals < line);
    };
  };
}

/** 1X2-style result of a period. */
function periodResult(period: Period): Family {
  return (label, _v, teams) => {
    const side = sideOf(label, teams);
    if (!side) return null;
    return (ctx) => {
      const s = periodScore(ctx, period);
      if (!s) return null;
      return win(resultSide(s.h, s.a) === side);
    };
  };
}

/** Double chance on a period. Labels: '1X', 'Home/Draw', 'A or B'. */
function doubleChance(period: Period): Family {
  return (label, _v, teams) => {
    const trimmed = label.trim();
    let sides: ("home" | "draw" | "away")[] | null = null;
    const short = trimmed.toLowerCase();
    if (short === "1x") sides = ["home", "draw"];
    else if (short === "x2") sides = ["draw", "away"];
    else if (short === "12") sides = ["home", "away"];
    else {
      const parts = trimmed.split(/\s+or\s+|\//i).map((p) => sideOf(p, teams));
      if (parts.length >= 2 && parts.every((p) => p !== null)) {
        sides = parts as ("home" | "draw" | "away")[];
      }
    }
    if (!sides) return null;
    const set = sides;
    return (ctx) => {
      const s = periodScore(ctx, period);
      if (!s) return null;
      return win(set.includes(resultSide(s.h, s.a)));
    };
  };
}

/** Both teams to score in a period. */
function btts(period: Period): Family {
  return (label) => {
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => {
      const s = periodScore(ctx, period);
      if (!s) return null;
      const both = s.h > 0 && s.a > 0;
      return win(l === "yes" ? both : !both);
    };
  };
}

/** Odd/Even of a period's total (or one team's FT goals). */
function oddEven(count: (ctx: Ctx) => number | null): Family {
  return (label) => {
    // Team variants label as '<Team> - Odd'; take the last token
    const l = label.trim().toLowerCase();
    const which = /odd$/.test(l) ? "odd" : /even$/.test(l) ? "even" : null;
    if (!which) return null;
    return (ctx) => {
      const n = count(ctx);
      if (n === null) return null;
      return win((n % 2 === 1) === (which === "odd"));
    };
  };
}

/** Exact goals of a period: '2 Goals', '5+ Goals', '<Team> - 3+ Goals'. */
function exactGoals(count: (ctx: Ctx) => number | null): Family {
  return (label) => {
    const m = label.trim().match(/(\d+)(\+)?\s*Goals?$/i);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    const plus = !!m[2];
    return (ctx) => {
      const goals = count(ctx);
      if (goals === null) return null;
      return win(plus ? goals >= n : goals === n);
    };
  };
}

/** Correct score of a period. Labels 'N:M' or 'N-M' (home first). */
function correctScore(period: Period): Family {
  return (label) => {
    const m = label.trim().match(/^(\d+)\s*[:-]\s*(\d+)$/);
    if (!m) return null;
    const eh = parseInt(m[1], 10);
    const ea = parseInt(m[2], 10);
    return (ctx) => {
      const s = periodScore(ctx, period);
      if (!s) return null;
      return win(s.h === eh && s.a === ea);
    };
  };
}

/** 'HT side / FT side' combos: 'Draw - Celtic', 'Home/Away'. */
function htFt(separator: RegExp): Family {
  return (label, _v, teams) => {
    const parts = label.split(separator).map((p) => sideOf(p, teams));
    if (parts.length !== 2 || parts.some((p) => p === null)) return null;
    const [first, second] = parts as ("home" | "draw" | "away")[];
    return (ctx) => {
      const half = h1(ctx);
      if (!half) return null;
      return win(
        resultSide(half.h, half.a) === first &&
          resultSide(ctx.ftH, ctx.ftA) === second
      );
    };
  };
}

/* ------------------------------------------------------------------ */
/* family registry (provider market id -> parser)                      */
/* ------------------------------------------------------------------ */

const FAMILIES: Record<number, Family> = {
  /* ---- full-time score only ---- */
  2: doubleChance("ft"),
  10: (label, _v, teams) => {
    const side = sideOf(label, teams);
    if (side !== "home" && side !== "away") return null;
    return (ctx) => {
      const fs = resultSide(ctx.ftH, ctx.ftA);
      if (fs === "draw") return "refund";
      return win(fs === side);
    };
  },
  13: (label, _v, teams) => {
    // 'Home/Yes' — result + both teams to score
    const m = label.split("/");
    if (m.length !== 2) return null;
    const side = sideOf(m[0], teams);
    const yn = m[1].trim().toLowerCase();
    if (!side || (yn !== "yes" && yn !== "no")) return null;
    return (ctx) => {
      const both = ctx.ftH > 0 && ctx.ftA > 0;
      return win(
        resultSide(ctx.ftH, ctx.ftA) === side && both === (yn === "yes")
      );
    };
  },
  14: btts("ft"),
  17: (label, variant, teams) => {
    // 'Clean Sheet <Yes|No>' variants; label picks the team
    const side = sideOf(label, teams);
    const v = variant.trim().toLowerCase();
    if ((side !== "home" && side !== "away") || (v !== "yes" && v !== "no"))
      return null;
    return (ctx) => {
      const conceded = side === "home" ? ctx.ftA : ctx.ftH;
      return win(v === "yes" ? conceded === 0 : conceded > 0);
    };
  },
  18: exactGoals((c) => c.ftH),
  19: exactGoals((c) => c.ftA),
  20: teamOverUnder("home"),
  21: teamOverUnder("away"),
  35: (label) => {
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => win((ctx.ftA > 0) === (l === "yes"));
  },
  36: (label) => {
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => win((ctx.ftH > 0) === (l === "yes"));
  },
  42: oddEven((c) => c.ftH),
  43: oddEven((c) => c.ftA),
  44: oddEven((c) => c.ftH + c.ftA),
  46: (label, _v, teams) => {
    const side = sideOf(label, teams);
    if (side !== "home" && side !== "away") return null;
    return (ctx) => {
      const [f, a] = side === "home" ? [ctx.ftH, ctx.ftA] : [ctx.ftA, ctx.ftH];
      return win(f > a && a === 0);
    };
  },
  55: (label) => {
    // 'Win to Nil - Away': Yes/No
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => win((ctx.ftA > ctx.ftH && ctx.ftH === 0) === (l === "yes"));
  },
  57: correctScore("ft"),
  80: overUnder("ft"),
  81: overUnder("ft"),
  7: overUnder("ft"),
  105: overUnder("ft"),
  82: (label, variant) => {
    // 'Over 2.5 & Yes'
    const m = label.trim().match(/^(Over|Under)\s+(\d+(?:\.\d+)?)\s*&\s*(Yes|No)$/i);
    if (!m) return null;
    const dir = m[1].toLowerCase();
    const line = cleanLine(m[2] || variant);
    if (line === null || Math.abs((line * 2) % 2) !== 1) return null; // .5 only — '&' combo cannot push
    const yn = m[3].toLowerCase();
    return (ctx) => {
      const total = ctx.ftH + ctx.ftA;
      const ouHit = dir === "over" ? total > line : total < line;
      const both = ctx.ftH > 0 && ctx.ftA > 0;
      return win(ouHit && both === (yn === "yes"));
    };
  },
  83: (label) => {
    const t = label.trim().toLowerCase();
    let m = t.match(/^(\d+)(?:\s+or\s+(\d+))?\s+goals?$/);
    if (m) {
      const a = parseInt(m[1], 10);
      const b = m[2] ? parseInt(m[2], 10) : a;
      return (ctx) => {
        const total = ctx.ftH + ctx.ftA;
        return win(total >= a && total <= b);
      };
    }
    m = t.match(/^over\s+(\d+)\s+goals?$/);
    if (m) {
      const n = parseInt(m[1], 10);
      return (ctx) => win(ctx.ftH + ctx.ftA > n);
    }
    m = t.match(/^under\s+(\d+)\s+goals?$/);
    if (m) {
      const n = parseInt(m[1], 10);
      return (ctx) => win(ctx.ftH + ctx.ftA < n);
    }
    return null;
  },
  86: (label, variant, teams) => {
    // variant 'Over 0.5' / 'Under 3.5'; label picks the team
    const side = sideOf(label, teams);
    const m = variant.trim().match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/i);
    if ((side !== "home" && side !== "away") || !m) return null;
    const dir = m[1].toLowerCase();
    const line = cleanLine(m[2]);
    if (line === null) return null;
    return (ctx) => {
      const goals = side === "home" ? ctx.ftH : ctx.ftA;
      if (goals === line) return "refund";
      return win(dir === "over" ? goals > line : goals < line);
    };
  },
  93: exactGoals((c) => c.ftH + c.ftA),
  98: (label, _v, teams) => {
    const t = label.trim().toLowerCase();
    if (t === "both teams")
      return (ctx) => win(ctx.ftH > 0 && ctx.ftA > 0);
    if (t === "no goal") return (ctx) => win(ctx.ftH + ctx.ftA === 0);
    const only = t.match(/^(.+?)\s+only$/);
    if (only) {
      const side = sideOf(only[1], teams);
      if (side === "home")
        return (ctx) => win(ctx.ftH > 0 && ctx.ftA === 0);
      if (side === "away")
        return (ctx) => win(ctx.ftA > 0 && ctx.ftH === 0);
    }
    return null;
  },

  /* ---- half-time dependent ---- */
  15: btts("h1"),
  16: btts("h2"),
  27: overUnder("h1"),
  107: overUnder("h1"),
  6: asianHandicap("ft"),
  104: asianHandicap("ft"),
  26: asianHandicap("h1"),
  106: asianHandicap("h1"),
  56: europeanHandicap("ft"),
  94: europeanHandicap("ft"),
  32: europeanHandicap("h1"),
  96: europeanHandicap("h1"),
  28: overUnder("h1"), // only variants that carry a line parse
  53: overUnder("h2"),
  29: htFt(/\s+-\s+/),
  49: htFt(/\//),
  30: correctScore("h1"),
  58: correctScore("h1"),
  59: correctScore("h2"),
  31: periodResult("h1"),
  97: periodResult("h2"),
  33: exactGoals((c) => {
    const s = h1(c);
    return s ? s.h + s.a : null;
  }),
  38: exactGoals((c) => {
    const s = h2(c);
    return s ? s.h + s.a : null;
  }),
  39: (label) => {
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      return win((a.a > a.h && b.a > b.h) === (l === "yes"));
    };
  },
  41: (label) => {
    const l = label.trim().toLowerCase();
    if (l !== "yes" && l !== "no") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      return win((a.h > a.a && b.h > b.a) === (l === "yes"));
    };
  },
  40: (label, _v, teams) => {
    const side = sideOf(label, teams);
    if (side !== "home" && side !== "away") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      const wonBoth =
        side === "home"
          ? a.h > a.a && b.h > b.a
          : a.a > a.h && b.a > b.h;
      return win(wonBoth);
    };
  },
  266: (label, _v, teams) => {
    const side = sideOf(label, teams);
    if (side !== "home" && side !== "away") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      const either =
        side === "home"
          ? a.h > a.a || b.h > b.a
          : a.a > a.h || b.a > b.h;
      return win(either);
    };
  },
  45: oddEven((c) => {
    const s = h1(c);
    return s ? s.h + s.a : null;
  }),
  124: oddEven((c) => {
    const s = h2(c);
    return s ? s.h + s.a : null;
  }),
  47: doubleChance("h1"),
  48: doubleChance("h2"),
  101: (label) => {
    const t = label.trim().toLowerCase();
    if (t !== "1st half" && t !== "2nd half" && t !== "tie") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      const g1 = a.h + a.a;
      const g2 = b.h + b.a;
      const res = g1 === g2 ? "tie" : g1 > g2 ? "1st half" : "2nd half";
      return win(res === t);
    };
  },
  120: (label) => {
    const t = label.trim().toLowerCase();
    if (t !== "1st half" && t !== "2nd half" && t !== "tie") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      const res = a.h === b.h ? "tie" : a.h > b.h ? "1st half" : "2nd half";
      return win(res === t);
    };
  },
  121: (label) => {
    const t = label.trim().toLowerCase();
    if (t !== "1st half" && t !== "2nd half" && t !== "tie") return null;
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      const res = a.a === b.a ? "tie" : a.a > b.a ? "1st half" : "2nd half";
      return win(res === t);
    };
  },
  125: (label) => {
    // 'Yes/No' = BTTS 1st half / BTTS 2nd half
    const m = label.trim().match(/^(Yes|No)\/(Yes|No)$/i);
    if (!m) return null;
    const first = m[1].toLowerCase() === "yes";
    const second = m[2].toLowerCase() === "yes";
    return (ctx) => {
      const a = h1(ctx);
      const b = h2(ctx);
      if (!a || !b) return null;
      return win(
        (a.h > 0 && a.a > 0) === first && (b.h > 0 && b.a > 0) === second
      );
    };
  },
};

/* ------------------------------------------------------------------ */
/* public API                                                          */
/* ------------------------------------------------------------------ */

/** Resolve a parsed settler for a selection, or null when unsupported. */
function resolveSettler(
  marketType: string | undefined,
  label: string,
  teams: Teams
): Settler | null {
  if (!marketType) return null;
  const id = familyIdOf(marketType);
  if (id === null) return null;
  const family = FAMILIES[id];
  if (!family) return null;
  return family(label, variantOf(marketType, id), teams);
}

/**
 * True when this outcome label deterministically resolves under the
 * market's settlement rule. Read path and placement admit a market ONLY if
 * every offered outcome passes — anything displayed is guaranteed gradable.
 */
export function canSettleOutcome(
  marketName: string,
  label: string,
  homeTeam: string,
  awayTeam: string,
  marketType?: string
): boolean {
  // sm-* markets are governed EXCLUSIVELY by the id-keyed engine: falling
  // back to name heuristics would let an unsupported provider family slip
  // through display/placement/settlement on a lookalike name. Fail closed.
  if ((marketType ?? "").startsWith("sm-")) {
    return resolveSettler(marketType, label, { homeTeam, awayTeam }) !== null;
  }
  if (resolveSettler(marketType, label, { homeTeam, awayTeam })) return true;
  // Legacy name-based rules keep pre-engine (non sm-*) bets recognized
  return legacyCanSettle(marketName, label, homeTeam, awayTeam, marketType);
}

/**
 * Settle one generic-market selection from the final (and, when the family
 * needs it, half-time) score. Returns null when the market cannot be
 * settled — callers must treat null as "leave unsettled and alert",
 * never as a loss.
 */
export function checkGenericMarket(
  selection: { selection: string; marketName: string; marketType?: string },
  result: SettleScores,
  teams: Teams
): Outcome | null {
  if (result.homeScore == null || result.awayScore == null) return "void";
  const ctx: Ctx = {
    ftH: result.homeScore,
    ftA: result.awayScore,
    htH: result.htHomeScore ?? null,
    htA: result.htAwayScore ?? null,
  };
  const settler = resolveSettler(selection.marketType, selection.selection, teams);
  if (settler) return settler(ctx);
  // sm-* must never fall back to name heuristics — fail closed (unsettled).
  if ((selection.marketType ?? "").startsWith("sm-")) return null;
  // Legacy fallback for pre-engine, non sm-* bets only
  return legacyCheck(selection, result, teams);
}

/* ------------------------------------------------------------------ */
/* legacy name-based rules (pre-engine bets only — do not extend)      */
/* ------------------------------------------------------------------ */

function legacySettleable(marketName: string): boolean {
  const n = marketName.toLowerCase();
  if (
    /corner|card|booking|player|scorer|team|half|1st|2nd|first|second|interval|period|minute|penalt|clean sheet|exact|correct score|method|race|range|result|winner|home|away|handicap|margin|multi|combo|&|\band\b/.test(
      n
    )
  ) {
    return false;
  }
  return /over\/under|total goals|goals over|double chance|draw no bet|both teams to score|btts|odd\/even|odd\s*\/\s*even/.test(
    n
  );
}

function legacyCanSettle(
  marketName: string,
  label: string,
  homeTeam: string,
  awayTeam: string,
  marketType?: string
): boolean {
  if (!legacySettleable(marketName)) return false;
  const n = marketName.toLowerCase();
  const lower = label.trim().toLowerCase();
  if (/over\/under|total goals|goals over/.test(n)) {
    const line =
      lineFromMarketType(marketType) ??
      (marketName.match(/(\d+(?:\.\d+)?)/)
        ? parseFloat(marketName.match(/(\d+(?:\.\d+)?)/)![1])
        : null);
    return line !== null && (/^over\b/.test(lower) || /^under\b/.test(lower));
  }
  if (/both teams to score|btts/.test(n)) return lower === "yes" || lower === "no";
  if (/odd\/even|odd\s*\/\s*even/.test(n)) return lower === "odd" || lower === "even";
  if (/double chance/.test(n)) {
    if (/^(1x|x2|12)$/i.test(label.trim())) return true;
    const parts = label.split(/\s+or\s+|\//i);
    return (
      parts.length >= 2 &&
      parts.every((p) => sideOf(p, { homeTeam, awayTeam }) !== null)
    );
  }
  if (/draw no bet/.test(n)) {
    const side = sideOf(label, { homeTeam, awayTeam });
    return side === "home" || side === "away";
  }
  return false;
}

function legacyCheck(
  selection: { selection: string; marketName: string; marketType?: string },
  result: SettleScores,
  teams: Teams
): Outcome | null {
  if (!legacySettleable(selection.marketName)) return null;
  const home = result.homeScore;
  const away = result.awayScore;
  if (home == null || away == null) return "void";
  const name = selection.marketName.toLowerCase();
  const label = selection.selection.trim();
  const lower = label.toLowerCase();
  const total = home + away;

  if (/over\/under|total goals|goals over/.test(name)) {
    let line = lineFromMarketType(selection.marketType);
    if (line === null) {
      const m = selection.marketName.match(/(\d+(?:\.\d+)?)/);
      if (!m) return null;
      line = parseFloat(m[1]);
    }
    if (total === line) return "refund";
    if (/^over/.test(lower)) return total > line ? "won" : "lost";
    if (/^under/.test(lower)) return total < line ? "won" : "lost";
    return null;
  }
  if (/both teams to score|btts/.test(name)) {
    const both = home > 0 && away > 0;
    if (lower === "yes") return both ? "won" : "lost";
    if (lower === "no") return both ? "lost" : "won";
    return null;
  }
  if (/odd\/even|odd\s*\/\s*even/.test(name)) {
    if (lower === "odd") return total % 2 === 1 ? "won" : "lost";
    if (lower === "even") return total % 2 === 0 ? "won" : "lost";
    return null;
  }
  const finalSide = resultSide(home, away);
  if (/double chance/.test(name)) {
    if (/^(1x|x2|12)$/i.test(label)) {
      const map: Record<string, ("home" | "draw" | "away")[]> = {
        "1x": ["home", "draw"],
        x2: ["draw", "away"],
        "12": ["home", "away"],
      };
      return map[label.toLowerCase()].includes(finalSide) ? "won" : "lost";
    }
    const parts = label.split(/\s+or\s+|\//i).map((p) => sideOf(p, teams));
    if (parts.some((p) => p === null) || parts.length < 2) return null;
    return parts.includes(finalSide) ? "won" : "lost";
  }
  if (/draw no bet/.test(name)) {
    if (finalSide === "draw") return "refund";
    const side = sideOf(label, teams);
    if (!side || side === "draw") return null;
    return side === finalSide ? "won" : "lost";
  }
  return null;
}
