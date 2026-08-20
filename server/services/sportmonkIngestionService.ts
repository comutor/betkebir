import { EventEmitter } from "events";
import { db } from "../db";
import {
  sportsEvents,
  bettingMarkets,
  oddsSnapshots,
  matchStats,
  marketTypes,
  teams,
} from "@shared/schema";
import { desc, eq, and, sql, gte, inArray } from "drizzle-orm";
import { canSettleOutcome } from "./marketSettlement";

/** Registry-first crest lookup: teams table by stable id, else the legacy per-event column. */
function resolveCrest(
  crests: Map<number, string | null>,
  teamId: number | null,
  fallback: string | null
): string | undefined {
  return (teamId != null ? crests.get(teamId) : null) ?? fallback ?? undefined;
}
import type {
  SportMonksRawFixture,
  SportMonksParticipant,
  SportMonksScore,
  SportMonksOddsRow,
  SportMonksStatRow,
  SportMonksPeriod,
  StoredCountry,
  LiveEvent,
} from "@shared/sportTypes";

/**
 * SportMonks ingestion service — the single pipeline for fixtures, live
 * scores, odds, and match stats.
 *
 * Unlike the old Odds API path, every fixture is UPSERTED into
 * `sports_events` first, so odds snapshots always carry a real eventId, and
 * `betting_markets` rows are kept current for the 1X2 market.
 *
 * Two polls:
 *  - full poll (60s): today's fixtures with odds — creates/updates events,
 *    markets, snapshots.
 *  - fast poll (12s): in-play fixtures only — fresher scores/odds plus
 *    match statistics.
 *
 * Transient provider errors are retried (3 attempts with backoff) and NEVER
 * clear stored data — the DB keeps the last good state, and
 * `lastSuccessfulFetch` lets routes distinguish "no games" from "provider
 * down".
 *
 * Odds history is append-only: a new odds_snapshots row is inserted only
 * when the price fingerprint changed (same pattern as the old service).
 * Updates fan out through this EventEmitter (in-process pub/sub) to the
 * WebSocket bridge in routes.ts.
 */

const BASE_URL = "https://api.sportmonks.com/v3/football";
const FULL_POLL_MS = 60_000;
const FAST_POLL_MS = 12_000;
const FIXTURE_INCLUDES =
  "participants;scores;state;league.country;odds.bookmaker;odds.market";
const INPLAY_INCLUDES =
  // NOTE: the `odds` include is rejected (422) on /livescores/inplay —
  // live odds are fetched per fixture from /odds/inplay/fixtures/{id}.
  "participants;scores;state;league.country;periods;statistics.type";

// SportMonks market_id 1 = Fulltime Result (1X2)
const MARKET_1X2_ID = 1;

export interface OddsUpdateMessage {
  eventId: number;
  externalEventId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: string;
  marketType: string;
  outcomes: { name: string; price: number }[];
  snapshotId?: number;
  createdAt?: string;
}

export interface ScoreUpdateMessage {
  eventId: number;
  externalEventId: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  status: string;
  currentTime: string;
  league: string;
}

class TransientProviderError extends Error {}

/** Display categories for the match page, in tab order. */
export const CATEGORY_ORDER = [
  "Main",
  "Goals",
  "Halves",
  "Handicaps",
  "Corners",
  "Cards",
  "Players",
  "Other",
];

/** Derive a display category from a provider market name (heuristic). */
export function categorizeMarket(name: string): string {
  const n = name.toLowerCase();
  if (/corner/.test(n)) return "Corners";
  if (/card|booking|red|yellow/.test(n)) return "Cards";
  if (/both teams|btts|win to nil|win both|win either/.test(n)) return "Goals";
  if (/player|scorer|shots|assist|to score(?!.*team)/.test(n)) return "Players";
  if (/handicap|asian|spread/.test(n)) return "Handicaps";
  if (/half|1st|2nd|first|second|interval/.test(n)) return "Halves";
  if (/goal|over\/under|total|both teams|btts|score|clean sheet/.test(n))
    return "Goals";
  if (/result|winner|double chance|draw no bet|match odds|moneyline/.test(n))
    return "Main";
  return "Other";
}

function mapStatus(developerName: string | undefined): string {
  switch (developerName) {
    case "NS":
    case "TBA":
      return "not_started";
    case "INPLAY_1ST_HALF":
    case "INPLAY_2ND_HALF":
    case "INPLAY_ET":
    case "INPLAY_PENALTIES":
    case "HT":
    case "BREAK":
    case "ET_BREAK":
    case "PEN_BREAK":
      return "in_play";
    case "FT":
    case "AET":
    case "FT_PEN":
      return "finished";
    case "POSTPONED":
      return "postponed";
    case "CANCELLED":
    case "CANCELED":
    case "ABANDONED":
      return "cancelled";
    default:
      return developerName ? developerName.toLowerCase() : "not_started";
  }
}

class SportmonkIngestionService extends EventEmitter {
  private fullTimer: NodeJS.Timeout | null = null;

  private fastTimer: NodeJS.Timeout | null = null;

  private fullRunning = false;

  private fastRunning = false;

  private inplayOddsUnavailable = false;

  // fingerprints to skip no-op writes/emits
  private lastOdds = new Map<string, string>();

  private lastScores = new Map<string, string>();

  /** Time of the last poll that completed successfully (either poll). */
  public lastSuccessfulFetch: Date | null = null;

  private get apiKey(): string | undefined {
    return process.env.SPORTMONK_API_KEY;
  }

  start() {
    if (this.fullTimer) return;
    if (!this.apiKey) {
      console.log("[sportmonks-ingestion] no SPORTMONK_API_KEY — not started");
      return;
    }
    setTimeout(() => this.pollFull(), 3_000);
    this.fullTimer = setInterval(() => this.pollFull(), FULL_POLL_MS);
    this.fastTimer = setInterval(() => this.pollFast(), FAST_POLL_MS);
    console.log(
      `[sportmonks-ingestion] started (full every ${FULL_POLL_MS / 1000}s, in-play every ${FAST_POLL_MS / 1000}s)`
    );
  }

  stop() {
    if (this.fullTimer) clearInterval(this.fullTimer);
    if (this.fastTimer) clearInterval(this.fastTimer);
    this.fullTimer = null;
    this.fastTimer = null;
  }

  /**
   * GET with retry/backoff: 3 attempts for transient failures (network,
   * 429, 5xx). Permanent errors (other 4xx) fail immediately. Failures
   * never overwrite stored data — callers just skip the cycle.
   */
  private async fetchJson(path: string, includes: string): Promise<SportMonksRawFixture[]> {
    const url = `${BASE_URL}${path}?api_token=${this.apiKey}&include=${includes}`;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { Accept: "application/json" },
        });
        if (res.status === 429 || res.status >= 500) {
          throw new TransientProviderError(`HTTP ${res.status}`);
        }
        if (!res.ok) {
          throw new Error(`SportMonks HTTP ${res.status} for ${path}`);
        }
        const body = await res.json();
        const data = Array.isArray(body?.data) ? body.data : [];
        this.lastSuccessfulFetch = new Date();
        return data;
      } catch (err) {
        lastErr = err;
        const transient =
          err instanceof TransientProviderError ||
          (err instanceof TypeError); // network-level fetch failure
        if (!transient || attempt === 3) throw err;
        const backoffMs = attempt * 1500;
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
    throw lastErr;
  }

  /** UTC dates covered by the full poll: today plus the next N days, so
   * upcoming fixtures are visible/bettable before match day and there is
   * no gap around midnight UTC. */
  private pollDatesUtc(daysAhead = 13): string[] {
    const dates: string[] = [];
    const now = Date.now();
    for (let i = 0; i <= daysAhead; i++) {
      dates.push(new Date(now + i * 86_400_000).toISOString().slice(0, 10));
    }
    return dates;
  }

  /** Full poll: today's + upcoming fixtures with odds. */
  async pollFull() {
    if (this.fullRunning || this.fastRunning) return; // serialize both polls
    this.fullRunning = true;
    try {
      for (const date of this.pollDatesUtc()) {
        const fixtures = await this.fetchJson(
          `/fixtures/date/${date}`,
          FIXTURE_INCLUDES
        );
        for (const fixture of fixtures) {
          await this.ingestFixture(fixture, { withStats: false });
        }
      }
    } catch (err) {
      console.error("[sportmonks-ingestion] full poll failed:", err);
    } finally {
      this.fullRunning = false;
    }
  }

  /** Fast poll: in-play fixtures only, with statistics. */
  async pollFast() {
    if (this.fastRunning || this.fullRunning) return;
    this.fastRunning = true;
    try {
      const fixtures = await this.fetchJson(
        `/livescores/inplay`,
        INPLAY_INCLUDES
      );
      for (const fixture of fixtures) {
        // Live odds come from the dedicated in-play odds endpoint — the
        // `odds` include on livescores carries frozen pre-match prices.
        // A 403 means the current plan has no in-play odds: disable the
        // fetch until restart instead of spamming the provider and logs.
        if (!this.inplayOddsUnavailable) {
          try {
            const inplayOdds = await this.fetchJson(
              `/odds/inplay/fixtures/${fixture.id}`,
              ""
            );
            if (Array.isArray(inplayOdds) && inplayOdds.length > 0) {
              fixture.odds = inplayOdds as SportMonksOddsRow[];
            }
          } catch (err) {
            if (err instanceof Error && /HTTP 403/.test(err.message)) {
              this.inplayOddsUnavailable = true;
              console.warn(
                "[sportmonks-ingestion] plan has no in-play odds (403) — live odds updates disabled until the plan includes them"
              );
            } else {
              console.warn(
                `[sportmonks-ingestion] in-play odds fetch failed for ${fixture.id}:`,
                err
              );
            }
          }
        }
        await this.ingestFixture(fixture, { withStats: true, oddsSource: "inplay" });
      }
    } catch (err) {
      console.error("[sportmonks-ingestion] in-play poll failed:", err);
    } finally {
      this.fastRunning = false;
    }
  }

  /** Upsert event row + market + snapshot (+ stats) for one fixture. */
  private async ingestFixture(
    fixture: SportMonksRawFixture,
    opts: { withStats: boolean; oddsSource?: "prematch" | "inplay" }
  ) {
    try {
      const externalId = String(fixture.id);
      const participants: SportMonksParticipant[] = fixture.participants ?? [];
      const home = participants.find((p) => p?.meta?.location === "home");
      const away = participants.find((p) => p?.meta?.location === "away");
      if (!home || !away) return;

      const scores: SportMonksScore[] = fixture.scores ?? [];
      const current = (side: string) =>
        scores.find(
          (s) => s?.description === "CURRENT" && s?.score?.participant === side
        )?.score?.goals ?? 0;
      const homeScore = current("home");
      const awayScore = current("away");
      // Half-time score (description "1ST_HALF") — needed to settle
      // half-scoped markets. Nullable: only trust it once the 1st half is
      // over (2nd half/finished states), otherwise it's a running total.
      const half = (side: string) =>
        scores.find(
          (s) =>
            /^1st[_\s-]?half$/i.test(s?.description ?? "") &&
            s?.score?.participant === side
        )?.score?.goals;
      const stateName = fixture.state?.developer_name ?? "";
      const pastFirstHalf =
        /HT|BREAK|2ND|FT|FULL|AET|PEN|FINISHED|INPLAY_2ND_HALF|EXTRA/i.test(stateName) ||
        mapStatus(fixture.state?.developer_name) === "finished";
      const htHome = pastFirstHalf ? half("home") : undefined;
      const htAway = pastFirstHalf ? half("away") : undefined;
      const htKnown = htHome !== undefined && htAway !== undefined;
      // Regulation-time (90') score: the "2ND_HALF" description is the
      // CUMULATIVE score at the end of the second half (verified against
      // finished fixtures: equals CURRENT when no extra time). Markets
      // settle on this, not on the AET/penalties total.
      const reg = (side: string) =>
        scores.find(
          (s) =>
            /^2nd[_\s-]?half$/i.test(s?.description ?? "") &&
            s?.score?.participant === side
        )?.score?.goals;
      const regHome = reg("home");
      const regAway = reg("away");
      const regKnown = regHome !== undefined && regAway !== undefined;

      const status = mapStatus(fixture.state?.developer_name);
      // Live minute from the ticking period (e.g. "1H 19'"); fall back to
      // the state label ("HT", "FT", "1st") when no period is ticking.
      const stateLabel = fixture.state?.short_name ?? fixture.state?.name ?? "";
      let currentTime = stateLabel;
      const periods: SportMonksPeriod[] = fixture.periods ?? [];
      // Deep in stoppage time SportMonks flips `ticking` off while the
      // match is still INPLAY — fall back to the most recently started
      // period so the clock never freezes to a bare "1st"/"2nd" label.
      const activelyPlaying = (fixture.state?.developer_name ?? "").startsWith("INPLAY");
      const ticking =
        periods.find((p) => p?.ticking && Number.isFinite(p?.minutes)) ??
        (activelyPlaying
          ? [...periods]
              .filter((p) => Number.isFinite(p?.started))
              .sort((a, b) => (b.started ?? 0) - (a.started ?? 0))[0]
          : undefined);
      if (status === "in_play" && activelyPlaying && ticking) {
        const desc = ticking.description ?? "";
        const half =
          /2nd/i.test(desc) ? "2H"
          : /1st/i.test(desc) ? "1H"
          : /extra|et/i.test(desc) ? "ET"
          : "";
        // Provider `minutes` stalls during stoppage time — derive the
        // minute from the period's start timestamp so the clock keeps
        // moving, and show 45+/90+ once past the regulation cap.
        const base = half === "2H" ? 45 : half === "ET" ? 90 : 0;
        let minute = Number(ticking.minutes) || 0;
        if (Number.isFinite(ticking.started)) {
          const elapsed =
            base + Math.floor((Date.now() / 1000 - ticking.started!) / 60) + 1;
          if (elapsed > minute) minute = elapsed;
        }
        const cap = half === "2H" ? 90 : half === "1H" ? 45 : Infinity;
        currentTime =
          minute > cap
            ? `${half} ${cap}+'`
            : `${half ? half + " " : ""}${minute}'`;
      }
      const league = fixture.league?.name ?? "Unknown League";
      // SportMonks returns UTC, usually without a zone suffix ("2026-08-09
      // 12:30:00"); only append Z when no zone info is present.
      const rawStart: string | undefined = fixture.starting_at;
      const startTime = rawStart
        ? new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(rawStart) ? rawStart : rawStart + "Z")
        : new Date();

      // 1) Upsert sports_events keyed on externalId. When the provider says
      // the match is finished, persist finishedAt (first time only) and the
      // authoritative matchResults so bet settlement uses REAL final scores.
      const finishedNow = status === "finished";
      const finalResults = finishedNow
        ? {
            homeScore,
            awayScore,
            htHomeScore: htKnown ? htHome : null,
            htAwayScore: htKnown ? htAway : null,
            status: "finished",
            finalTime: currentTime || "FT",
            source: "sportmonks",
            // AET/FT_PEN: CURRENT includes extra-time goals, but markets
            // settle on the 90-minute score. When the regulation score is
            // available it's included so settlement grades from it; when
            // not, extendedPlay makes settlement defer to manual review.
            extendedPlay: /^(AET|FT_PEN)$/.test(
              fixture.state?.developer_name ?? ""
            ),
            regHomeScore: regKnown ? regHome : null,
            regAwayScore: regKnown ? regAway : null,
          }
        : null;
      // Upsert both sides into the canonical team registry (keyed by the
      // provider's stable team id). Crest is preserved when omitted.
      for (const p of [home, away]) {
        await db
          .insert(teams)
          .values({ id: p.id, name: p.name, logo: p.image_path ?? null })
          .onConflictDoUpdate({
            target: teams.id,
            set: {
              name: p.name,
              ...(p.image_path ? { logo: p.image_path } : {}),
              updatedAt: new Date(),
            },
          });
      }

      const [event] = await db
        .insert(sportsEvents)
        .values({
          externalId,
          homeTeam: home.name,
          awayTeam: away.name,
          homeTeamId: home.id,
          awayTeamId: away.id,
          homeTeamLogo: home.image_path ?? null,
          awayTeamLogo: away.image_path ?? null,
          homeScore,
          awayScore,
          htHomeScore: htKnown ? htHome : null,
          htAwayScore: htKnown ? htAway : null,
          sport: "football",
          league,
          status,
          startTime,
          currentTime,
          finishedAt: finishedNow ? new Date() : null,
          matchResults: finalResults,
        })
        .onConflictDoUpdate({
          target: sportsEvents.externalId,
          set: {
            homeTeam: home.name,
            awayTeam: away.name,
            homeTeamId: home.id,
            awayTeamId: away.id,
            // Keep the last known crest when the provider omits it
            ...(home.image_path ? { homeTeamLogo: home.image_path } : {}),
            ...(away.image_path ? { awayTeamLogo: away.image_path } : {}),
            homeScore,
            awayScore,
            ...(htKnown ? { htHomeScore: htHome, htAwayScore: htAway } : {}),
            league,
            status,
            startTime,
            currentTime,
            ...(finishedNow
              ? {
                  finishedAt: sql`COALESCE(${sportsEvents.finishedAt}, now())`,
                  matchResults: finalResults,
                }
              : {}),
          },
        })
        .returning();

      // Emit score/status changes
      const scoreFp = `${homeScore}:${awayScore}:${status}:${currentTime}`;
      if (this.lastScores.get(externalId) !== scoreFp) {
        this.lastScores.set(externalId, scoreFp);
        const msg: ScoreUpdateMessage = {
          eventId: event.id,
          externalEventId: externalId,
          homeTeam: home.name,
          awayTeam: away.name,
          homeScore,
          awayScore,
          status,
          currentTime,
          league,
        };
        this.emit("scoreUpdate", msg);
      }

      // 2) Markets: fully data-driven from THIS fixture's odds response.
      // Every market SportMonks returns is stored; nothing is pre-populated.
      // While a match is live, only the in-play poll may write odds — the
      // 60s full poll still carries frozen pre-match prices and would
      // flip-flop against fresh in-play snapshots.
      if (status === "in_play" && opts.oddsSource !== "inplay") {
        if (opts.withStats) await this.upsertStats(event.id, fixture);
        return;
      }

      const oddsRows: SportMonksOddsRow[] = fixture.odds ?? [];
      if (oddsRows.length === 0) {
        if (opts.withStats) await this.upsertStats(event.id, fixture);
        return;
      }

      // Group odds rows by market + line (total/handicap), then per group
      // pick one bookmaker's complete outcome set.
      type Group = {
        marketId: number;
        marketName: string;
        line: string;
        byBookmaker: Map<number, Map<string, number>>;
      };
      // 2-way Asian handicap families: provider rows carry each SIDE's own
      // handicap ("1" +0.25 pairs with "2" -0.25). Group by the
      // home-perspective line (negate away rows) so one stored market is
      // one real line — never a mix ("frankengroup").
      const AH_2WAY = new Set([6, 26, 104, 106]);
      const groups = new Map<string, Group>();
      for (const o of oddsRows) {
        const marketId = o.market_id;
        const price = parseFloat(o.value);
        const label = o.label != null ? String(o.label) : "";
        if (!marketId || !label || !Number.isFinite(price)) continue;
        let line =
          o.total != null && o.total !== ""
            ? String(o.total)
            : o.handicap != null && o.handicap !== ""
              ? String(o.handicap)
              : "";
        if (AH_2WAY.has(marketId)) {
          // STRICT validation before normalization: the raw handicap must be
          // a single full-string number ("0.0,0.5" split lines and trailing
          // junk are rejected, never truncated by a permissive parseFloat)
          // and on a whole/half/quarter step. Fail closed on anything else.
          const raw = String(o.handicap ?? "").trim();
          if (!/^[+-]?\d+(\.\d+)?$/.test(raw)) continue;
          const hcp = parseFloat(raw);
          if (!Number.isFinite(hcp) || !Number.isInteger(hcp * 4)) continue;
          const l = label.trim().toLowerCase();
          const side =
            l === "1" || l === "home" ? "home" : l === "2" || l === "away" ? "away" : null;
          if (!side) continue; // fail closed
          const homeLine = side === "home" ? hcp : -hcp;
          line = homeLine > 0 ? `+${homeLine}` : String(homeLine);
        }
        const key = `${marketId}|${line}`;
        let g = groups.get(key);
        if (!g) {
          g = {
            marketId,
            marketName: String(
              o.market_description || o.market?.name || `Market ${marketId}`
            ),
            line,
            byBookmaker: new Map(),
          };
          groups.set(key, g);
        }
        let m = g.byBookmaker.get(o.bookmaker_id);
        if (!m) {
          m = new Map();
          g.byBookmaker.set(o.bookmaker_id, m);
        }
        if (!m.has(label)) m.set(label, price);
      }

      // Collect all changed markets first, then write them in ONE
      // transaction per fixture (market row + snapshot atomically — a
      // displayed market must always have a matching snapshot).
      type PendingMarket = {
        is1x2: boolean;
        marketId: number;
        catalogName: string;
        marketType: string;
        marketName: string;
        displayCategory: string;
        outcomes: { name: string; price: number }[];
        picked: Map<string, number>;
        fingerprint: string;
        cacheKey: string;
      };
      const pending: PendingMarket[] = [];
      for (const g of groups.values()) {
        const is1x2 = g.marketId === MARKET_1X2_ID && !g.line;

        // Store EVERY structurally valid provider market (full catalog,
        // ready for future settlement expansion). Exposure is gated at the
        // read path and at bet placement: only markets whose every outcome
        // passes canSettleOutcome are displayed or accepted.

        // Pick a bookmaker: 1X2 requires the complete Home/Draw/Away set;
        // other markets take the bookmaker with the most outcomes (min 2).
        let picked: Map<string, number> | undefined;
        if (is1x2) {
          for (const m of g.byBookmaker.values()) {
            const lower = new Map(
              [...m].map(([k, v]) => [k.toLowerCase(), v])
            );
            if (lower.has("home") && lower.has("draw") && lower.has("away")) {
              picked = lower;
              break;
            }
          }
        } else {
          for (const m of g.byBookmaker.values()) {
            if (m.size >= 2 && (!picked || m.size > picked.size)) picked = m;
          }
        }
        if (!picked) continue;

        const marketType = is1x2
          ? "1x2"
          : `sm-${g.marketId}${g.line ? `-${g.line}` : ""}`;
        const marketName = is1x2
          ? "Match Winner"
          : g.line
            ? `${g.marketName} ${g.line}`
            : g.marketName;

        const outcomes = is1x2
          ? (["away", "draw", "home"] as const)
              .map((name) => ({ name: name as string, price: picked!.get(name)! }))
              .sort((a, b) => a.name.localeCompare(b.name))
          : [...picked]
              .map(([name, price]) => ({ name, price }))
              .sort((a, b) => a.name.localeCompare(b.name));

        const fingerprint = outcomes
          .map((o) => `${o.name}:${o.price}`)
          .join("|");
        const cacheKey = `${externalId}:${marketType}`;
        if (this.lastOdds.get(cacheKey) === fingerprint) continue;

        pending.push({
          is1x2,
          marketId: g.marketId,
          catalogName: g.marketName,
          marketType,
          marketName,
          displayCategory: is1x2 ? "Main" : categorizeMarket(g.marketName),
          outcomes,
          picked,
          fingerprint,
          cacheKey,
        });
      }

      if (pending.length > 0) {
        // One atomic write per fixture: catalog + market rows + snapshots.
        // Batched inserts keep the full poll fast even on first ingest.
        const snapshots = await db.transaction(async (tx) => {
          const catalog = new Map(
            pending.map((p) => [p.marketId, p])
          );
          await tx
            .insert(marketTypes)
            .values(
              [...catalog.values()].map((p) => ({
                id: p.marketId,
                name: p.catalogName,
                displayCategory: p.displayCategory,
              }))
            )
            .onConflictDoUpdate({
              target: marketTypes.id,
              set: {
                name: sql`excluded.name`,
                displayCategory: sql`excluded.display_category`,
              },
            });

          await tx
            .insert(bettingMarkets)
            .values(
              pending.map((p) => ({
                eventId: event.id,
                marketType: p.marketType,
                marketName: p.marketName,
                homeOdds: p.is1x2 ? String(p.picked.get("home")!) : null,
                drawOdds: p.is1x2 ? String(p.picked.get("draw")!) : null,
                awayOdds: p.is1x2 ? String(p.picked.get("away")!) : null,
                outcomes: p.is1x2 ? null : p.outcomes,
                marketTypeId: p.marketId,
                displayCategory: p.displayCategory,
              }))
            )
            .onConflictDoUpdate({
              target: [bettingMarkets.eventId, bettingMarkets.marketType],
              set: {
                marketName: sql`excluded.market_name`,
                homeOdds: sql`excluded.home_odds`,
                drawOdds: sql`excluded.draw_odds`,
                awayOdds: sql`excluded.away_odds`,
                outcomes: sql`excluded.outcomes`,
                marketTypeId: sql`excluded.market_type_id`,
                displayCategory: sql`excluded.display_category`,
              },
            });

          // Append-only snapshots with a REAL eventId — placement validation
          // matches snapshot outcome names, so labels here are exactly what
          // /events/:id/markets serves.
          return tx
            .insert(oddsSnapshots)
            .values(
              pending.map((p) => ({
                eventId: event.id,
                externalEventId: externalId,
                sport: "football",
                marketType: p.marketType,
                outcomes: p.outcomes,
                source: "sportmonks",
              }))
            )
            .returning();
        });

        // Fingerprints/emits only after the transaction committed
        const snapByType = new Map(snapshots.map((s) => [s.marketType, s]));
        for (const p of pending) {
          this.lastOdds.set(p.cacheKey, p.fingerprint);
          if (p.is1x2) {
            const snapshot = snapByType.get("1x2");
            const update: OddsUpdateMessage = {
              eventId: event.id,
              externalEventId: externalId,
              sport: "football",
              league,
              homeTeam: home.name,
              awayTeam: away.name,
              commenceTime: startTime.toISOString(),
              marketType: "1x2",
              outcomes: p.outcomes,
              snapshotId: snapshot?.id,
              createdAt: snapshot?.createdAt?.toISOString(),
            };
            this.emit("oddsUpdate", update);
          }
        }
      }

      if (opts.withStats) await this.upsertStats(event.id, fixture);
    } catch (err) {
      console.error(
        `[sportmonks-ingestion] failed to ingest fixture ${fixture?.id}:`,
        err
      );
    }
  }

  /** Upsert match statistics rows (in-play poll only). */
  private async upsertStats(eventId: number, fixture: SportMonksRawFixture) {
    const stats = fixture.statistics ?? [];
    if (stats.length === 0) return;
    for (const s of stats) {
      const location = s?.location;
      const typeId = s?.type_id;
      if (!typeId || (location !== "home" && location !== "away")) continue;
      try {
        await db
          .insert(matchStats)
          .values({
            eventId,
            typeId,
            statName: s.type?.name ?? String(typeId),
            location,
            value: s.data ?? {},
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [matchStats.eventId, matchStats.typeId, matchStats.location],
            set: {
              value: s.data ?? {},
              statName: s.type?.name ?? String(typeId),
              updatedAt: new Date(),
            },
          });
      } catch (err) {
        console.error(
          `[sportmonks-ingestion] stat upsert failed (event ${eventId}, type ${typeId}):`,
          err
        );
      }
    }
  }

  /** Match statistics for one event, shaped home-vs-away per stat type. */
  async getEventStats(externalEventId: string) {
    const [event] = await db
      .select({ id: sportsEvents.id })
      .from(sportsEvents)
      .where(eq(sportsEvents.externalId, externalEventId))
      .limit(1);
    if (!event) return null;

    const rows = await db
      .select()
      .from(matchStats)
      .where(eq(matchStats.eventId, event.id));

    const byType = new Map<
      number,
      { name: string; home: unknown; away: unknown }
    >();
    for (const row of rows) {
      let entry = byType.get(row.typeId);
      if (!entry) {
        entry = { name: row.statName, home: null, away: null };
        byType.set(row.typeId, entry);
      }
      const value =
        row.value != null && typeof row.value === "object" && "value" in row.value
          ? (row.value as { value: unknown }).value
          : row.value;
      if (row.location === "home") entry.home = value;
      else entry.away = value;
    }
    return Array.from(byType.values());
  }

  /**
   * Latest 1X2 odds snapshot for an event — placement validation reads the
   * same append-only table this ingester writes, so every displayed fixture
   * is backed by a server-canonical price.
   */
  async getLatestSnapshot(externalEventId: string, marketType: string) {
    const [snapshot] = await db
      .select()
      .from(oddsSnapshots)
      .where(
        and(
          eq(oddsSnapshots.externalEventId, externalEventId),
          eq(oddsSnapshots.marketType, marketType)
        )
      )
      .orderBy(desc(oddsSnapshots.createdAt))
      .limit(1);
    return snapshot ?? null;
  }

  /**
   * Newest snapshot per event+market within a recent window — the polling
   * fallback payload for clients whose WebSocket connection is down. Reads
   * the same append-only table this ingester writes, so fallback prices are
   * identical to the ones broadcast over the socket.
   */
  async getRecentSnapshots(windowMs = 15 * 60 * 1000) {
    const since = new Date(Date.now() - windowMs);
    const rows = await db
      .select()
      .from(oddsSnapshots)
      .where(gte(oddsSnapshots.createdAt, since))
      .orderBy(desc(oddsSnapshots.createdAt))
      .limit(500);

    const latest = new Map<string, typeof rows[number]>();
    for (const row of rows) {
      const key = `${row.externalEventId}:${row.marketType}`;
      if (!latest.has(key)) latest.set(key, row);
    }
    return Array.from(latest.values());
  }

  /**
   * Upcoming + in-play events from the ingestion store, shaped like the Odds
   * API country/games structure the frontend consumes. Every game served here
   * has a betting_markets 1x2 row and odds snapshots keyed by the SAME
   * externalId used as the game id — so anything displayed is placeable.
   */
  /**
   * Crest lookup from the canonical team registry. All read paths resolve
   * crests here (by stable provider team id) so a crest change in the
   * `teams` table propagates everywhere; per-event columns are fallback only.
   */
  private async teamCrestMap(): Promise<Map<number, string | null>> {
    const rows = await db.select({ id: teams.id, logo: teams.logo }).from(teams);
    return new Map(rows.map((r) => [r.id, r.logo]));
  }

  async getUpcomingEventsByCountry(): Promise<StoredCountry[]> {
    const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000); // keep in-play games started up to 3h ago
    const rows = await db
      .select({
        event: sportsEvents,
        market: bettingMarkets,
      })
      .from(sportsEvents)
      .innerJoin(
        bettingMarkets,
        and(
          eq(bettingMarkets.eventId, sportsEvents.id),
          eq(bettingMarkets.marketType, "1x2")
        )
      )
      .where(
        and(
          eq(sportsEvents.sport, "football"),
          inArray(sportsEvents.status, ["not_started", "in_play"]),
          gte(sportsEvents.startTime, cutoff)
        )
      )
      .orderBy(sportsEvents.startTime);

    const crests = await this.teamCrestMap();

    const leagueCountry: Record<string, { country: string; flag: string }> = {
      Superliga: { country: "Denmark", flag: "🇩🇰" },
      Premiership: { country: "Scotland", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿" },
      "Premiership Play-Offs": { country: "Scotland", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿" },
      "Superliga Play-offs": { country: "Denmark", flag: "🇩🇰" },
    };

    const countriesMap = new Map<string, StoredCountry>();
    for (const { event, market } of rows) {
      const home = market.homeOdds ? parseFloat(market.homeOdds) : null;
      const draw = market.drawOdds ? parseFloat(market.drawOdds) : null;
      const away = market.awayOdds ? parseFloat(market.awayOdds) : null;
      if (!home || !draw || !away) continue; // never display games without real odds

      const loc = leagueCountry[event.league] ?? {
        country: "International",
        flag: "⚽",
      };
      if (!countriesMap.has(loc.country)) {
        countriesMap.set(loc.country, {
          country: loc.country,
          flag: loc.flag,
          games: [],
        });
      }
      const isLive = event.status === "in_play";
      countriesMap.get(loc.country)!.games.push({
        // Plain SportMonks fixture id — identical to odds_snapshots.external_event_id
        id: event.externalId!,
        sport_key: "soccer_sportmonks",
        sport_title: event.league,
        league_name: event.league,
        commence_time: event.startTime.toISOString(),
        home_team: event.homeTeam,
        away_team: event.awayTeam,
        ...(event.homeTeamId != null ? { home_team_id: event.homeTeamId } : {}),
        ...(event.awayTeamId != null ? { away_team_id: event.awayTeamId } : {}),
        // Crest resolves through the team registry by stable team id;
        // the per-event column is only a fallback for legacy rows.
        ...(resolveCrest(crests, event.homeTeamId, event.homeTeamLogo)
          ? { home_team_logo: resolveCrest(crests, event.homeTeamId, event.homeTeamLogo)! }
          : {}),
        ...(resolveCrest(crests, event.awayTeamId, event.awayTeamLogo)
          ? { away_team_logo: resolveCrest(crests, event.awayTeamId, event.awayTeamLogo)! }
          : {}),
        // Canonical DB status travels with every game so the client's
        // shared normalizer — not each page — decides upcoming vs live.
        status: event.status,
        isLive,
        ...(isLive
          ? {
              liveScore: `${event.homeScore ?? 0} - ${event.awayScore ?? 0}`,
              liveMinute: event.currentTime || "Live",
            }
          : {}),
        bookmakers: [
          {
            key: "sportmonks",
            title: "SportMonks",
            markets: [
              {
                key: "h2h",
                outcomes: [
                  { name: event.homeTeam, price: home },
                  { name: "Draw", price: draw },
                  { name: event.awayTeam, price: away },
                ],
              },
            ],
          },
        ],
      });
    }
    return Array.from(countriesMap.values());
  }

  /**
   * Map a client-side selection name (home team name, away team name, or
   * "Draw") to the canonical snapshot outcome name ("home" | "draw" | "away").
   * Snapshot outcomes are stored with side labels, while the client submits
   * team names — this is the single translation point.
   */
  async resolveSelectionSide(
    externalEventId: string,
    selectionName: string
  ): Promise<"home" | "draw" | "away" | null> {
    if (selectionName === "Draw") return "draw";
    const [event] = await db
      .select({
        homeTeam: sportsEvents.homeTeam,
        awayTeam: sportsEvents.awayTeam,
      })
      .from(sportsEvents)
      .where(eq(sportsEvents.externalId, externalEventId))
      .limit(1);
    if (!event) return null;
    if (selectionName === event.homeTeam) return "home";
    if (selectionName === event.awayTeam) return "away";
    return null;
  }

  /** Team names for one event — used by placement's settleability gate. */
  async getEventTeams(
    externalEventId: string
  ): Promise<{ homeTeam: string; awayTeam: string } | null> {
    const [event] = await db
      .select({
        homeTeam: sportsEvents.homeTeam,
        awayTeam: sportsEvents.awayTeam,
      })
      .from(sportsEvents)
      .where(eq(sportsEvents.externalId, externalEventId))
      .limit(1);
    return event ?? null;
  }

  /** Stored market name for one event market (authoritative for settlement). */
  async getMarketName(
    externalEventId: string,
    marketType: string
  ): Promise<string | null> {
    const [row] = await db
      .select({ marketName: bettingMarkets.marketName })
      .from(bettingMarkets)
      .innerJoin(sportsEvents, eq(bettingMarkets.eventId, sportsEvents.id))
      .where(
        and(
          eq(sportsEvents.externalId, externalEventId),
          eq(bettingMarkets.marketType, marketType)
        )
      )
      .limit(1);
    return row?.marketName ?? null;
  }

  /**
   * Real markets for one event from the ingestion store. Only returns
   * markets that placement validation will accept (snapshot-backed) —
   * never fabricated odds. Null when the event is unknown.
   */
  async getEventMarkets(externalEventId: string) {
    const [event] = await db
      .select()
      .from(sportsEvents)
      .where(eq(sportsEvents.externalId, externalEventId))
      .limit(1);
    if (!event) return null;

    // Join with the market_types catalog for category/display info; fall
    // back to the row's own display_category for legacy rows.
    const rows = await db
      .select({
        market: bettingMarkets,
        catalogCategory: marketTypes.displayCategory,
      })
      .from(bettingMarkets)
      .leftJoin(marketTypes, eq(bettingMarkets.marketTypeId, marketTypes.id))
      .where(eq(bettingMarkets.eventId, event.id));

    const markets = rows
      .map(({ market: m, catalogCategory }) => {
        const displayCategory =
          m.marketType === "1x2"
            ? "Main"
            : m.displayCategory || catalogCategory || "Other";
        if (m.marketType === "1x2") {
          if (!(m.homeOdds && m.drawOdds && m.awayOdds)) return null;
          return {
            marketType: m.marketType,
            marketName: m.marketName,
            displayCategory,
            outcomes: [
              { name: event.homeTeam, price: parseFloat(m.homeOdds) },
              { name: "Draw", price: parseFloat(m.drawOdds) },
              { name: event.awayTeam, price: parseFloat(m.awayOdds) },
            ],
          };
        }
        const outcomes = (m.outcomes as { name: string; price: number }[]) || [];
        if (outcomes.length < 2) return null;
        // Rows whose market or any outcome can't be settled are never served
        // — the full catalog stays stored internally, but customers only see
        // markets every outcome of which is deterministically gradable.
        if (
          !outcomes.every((o) =>
            canSettleOutcome(m.marketName, o.name, event.homeTeam, event.awayTeam, m.marketType)
          )
        ) {
          return null;
        }
        return {
          marketType: m.marketType,
          marketName: m.marketName,
          displayCategory,
          outcomes,
        };
      })
      .filter((m): m is NonNullable<typeof m> => m !== null)
      .sort((a, b) => {
        const ca = CATEGORY_ORDER.indexOf(a.displayCategory);
        const cb = CATEGORY_ORDER.indexOf(b.displayCategory);
        if (ca !== cb) return (ca === -1 ? 99 : ca) - (cb === -1 ? 99 : cb);
        // 1x2 first within Main, then alphabetical
        if (a.marketType === "1x2") return -1;
        if (b.marketType === "1x2") return 1;
        return a.marketName.localeCompare(b.marketName);
      });

    const crests = await this.teamCrestMap();
    const homeCrest = resolveCrest(crests, event.homeTeamId, event.homeTeamLogo);
    const awayCrest = resolveCrest(crests, event.awayTeamId, event.awayTeamLogo);

    return {
      event: {
        externalEventId,
        homeTeam: event.homeTeam,
        awayTeam: event.awayTeam,
        ...(event.homeTeamId != null ? { homeTeamId: event.homeTeamId } : {}),
        ...(event.awayTeamId != null ? { awayTeamId: event.awayTeamId } : {}),
        ...(homeCrest ? { homeTeamLogo: homeCrest } : {}),
        ...(awayCrest ? { awayTeamLogo: awayCrest } : {}),
        league: event.league,
        sport: event.sport,
        status: event.status,
        startTime: event.startTime.toISOString(),
      },
      markets,
    };
  }

  /** In-play events from the DB (last good data — survives provider outages). */
  async getLiveEvents(): Promise<LiveEvent[]> {
    const rows = await db
      .select()
      .from(sportsEvents)
      .where(eq(sportsEvents.status, "in_play"))
      .orderBy(desc(sportsEvents.startTime));
    const crests = await this.teamCrestMap();
    const results = [];
    for (const ev of rows) {
      const [market] = await db
        .select()
        .from(bettingMarkets)
        .where(
          and(
            eq(bettingMarkets.eventId, ev.id),
            eq(bettingMarkets.marketType, "1x2")
          )
        )
        .limit(1);
      results.push({
        id: `live-${ev.externalId}`,
        sport: ev.sport,
        homeTeam: ev.homeTeam,
        awayTeam: ev.awayTeam,
        homeScore: ev.homeScore,
        awayScore: ev.awayScore,
        homeTeamId: ev.homeTeamId ?? undefined,
        awayTeamId: ev.awayTeamId ?? undefined,
        homeTeamLogo: resolveCrest(crests, ev.homeTeamId, ev.homeTeamLogo),
        awayTeamLogo: resolveCrest(crests, ev.awayTeamId, ev.awayTeamLogo),
        league: ev.league,
        status: ev.status,
        startTime: ev.startTime.toISOString(),
        currentTime: ev.currentTime || "Live",
        odds: {
          home: market?.homeOdds ? parseFloat(market.homeOdds) : null,
          draw: market?.drawOdds ? parseFloat(market.drawOdds) : null,
          away: market?.awayOdds ? parseFloat(market.awayOdds) : null,
        },
      });
    }
    return results;
  }
}

export const sportmonkIngestionService = new SportmonkIngestionService();
