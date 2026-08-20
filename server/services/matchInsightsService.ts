// Match Insights: normalized H2H / form / team stats / recent matches
// (+ provider predictions when the plan allows them) for a fixture.
//
// Presentation-only data layer on top of SportMonks v3 — nothing here is
// invented: every number is derived from real finished fixtures returned by
// the provider, and datasets that aren't available are returned as null/empty
// so the UI can hide them instead of showing fake values.

import { db } from "../db";
import { sportsEvents } from "@shared/schema";
import { eq } from "drizzle-orm";

const BASE = "https://api.sportmonks.com/v3/football";
const API_KEY = process.env.SPORTMONK_API_KEY || "";

// Finished match states (same set the ingestion service maps to "finished").
const FINISHED_STATES = new Set(["FT", "AET", "FT_PEN"]);

interface ProviderFixture {
  id: number;
  name?: string;
  starting_at?: string;
  state?: { developer_name?: string };
  participants?: Array<{ id: number; name: string; meta?: { location?: string } }>;
  scores?: Array<{ description?: string; score?: { goals?: number; participant?: string } }>;
}

export interface InsightMatch {
  fixtureId: number;
  date: string; // ISO date
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  /** Result from the perspective team's point of view: W/D/L */
  result: "W" | "D" | "L";
  opponent: string;
  isHome: boolean;
}

export interface MatchInsights {
  homeTeam: { id: number; name: string };
  awayTeam: { id: number; name: string };
  h2h: {
    homeWins: number;
    draws: number;
    awayWins: number;
    recent: Array<{
      fixtureId: number;
      date: string;
      homeTeam: string;
      awayTeam: string;
      homeScore: number;
      awayScore: number;
    }>;
  } | null;
  form: { home: Array<"W" | "D" | "L">; away: Array<"W" | "D" | "L"> } | null;
  teamStats: Array<{ label: string; home: string; away: string }> | null;
  recentMatches: { home: InsightMatch[]; away: InsightMatch[] } | null;
  predictions: { home: number; draw: number; away: number } | null;
}

// Bounded 30-minute in-memory cache (LRU-ish: oldest inserted evicted first)
// plus in-flight deduplication so concurrent opens of the same uncached
// fixture trigger only one provider fan-out.
const cache = new Map<string, { expiresAt: number; data: MatchInsights }>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const inFlight = new Map<string, Promise<MatchInsights | null>>();

function cacheSet(key: string, data: MatchInsights) {
  const now = Date.now();
  // Drop expired entries, then evict oldest if still over cap.
  for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k);
  while (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  cache.set(key, { expiresAt: now + CACHE_TTL_MS, data });
}

async function get(endpoint: string): Promise<any | null> {
  try {
    const sep = endpoint.includes("?") ? "&" : "?";
    const res = await fetch(`${BASE}${endpoint}${sep}api_token=${API_KEY}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null; // 403/404/429 → dataset unavailable, never fake it
    const json = await res.json();
    return json?.data ?? null;
  } catch {
    return null;
  }
}

/** Strict probability validation: finite, within [0,100], total ≈ 100. */
function isValidProbability(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
}

/** Extract the finished-match CURRENT score for both sides; null if incomplete. */
function currentScore(f: ProviderFixture): { home: number; away: number } | null {
  const state = f.state?.developer_name || "";
  if (!FINISHED_STATES.has(state)) return null;
  let home: number | null = null;
  let away: number | null = null;
  for (const s of f.scores || []) {
    if (s.description !== "CURRENT") continue;
    if (s.score?.participant === "home") home = s.score?.goals ?? null;
    if (s.score?.participant === "away") away = s.score?.goals ?? null;
  }
  if (home === null || away === null) return null;
  return { home, away };
}

function teamsOf(f: ProviderFixture): { home?: { id: number; name: string }; away?: { id: number; name: string } } {
  const out: any = {};
  for (const p of f.participants || []) {
    const loc = p.meta?.location;
    if (loc === "home") out.home = { id: p.id, name: p.name };
    if (loc === "away") out.away = { id: p.id, name: p.name };
  }
  return out;
}

/** Normalize a team's finished fixtures into perspective-based matches (newest first). */
function toInsightMatches(fixtures: ProviderFixture[], teamId: number, limit: number): InsightMatch[] {
  const out: InsightMatch[] = [];
  const sorted = [...fixtures].sort((a, b) =>
    String(b.starting_at || "").localeCompare(String(a.starting_at || ""))
  );
  for (const f of sorted) {
    const score = currentScore(f);
    const { home, away } = teamsOf(f);
    if (!score || !home || !away) continue;
    const isHome = home.id === teamId;
    if (!isHome && away.id !== teamId) continue;
    const my = isHome ? score.home : score.away;
    const their = isHome ? score.away : score.home;
    out.push({
      fixtureId: f.id,
      date: String(f.starting_at || "").slice(0, 10),
      homeTeam: home.name,
      awayTeam: away.name,
      homeScore: score.home,
      awayScore: score.away,
      result: my > their ? "W" : my < their ? "L" : "D",
      opponent: isHome ? away.name : home.name,
      isHome,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Aggregate reliable stats from a team's real recent results. */
function aggregateStats(matches: InsightMatch[]) {
  if (matches.length === 0) return null;
  let scored = 0, conceded = 0, cleanSheets = 0, wins = 0;
  for (const m of matches) {
    const my = m.isHome ? m.homeScore : m.awayScore;
    const their = m.isHome ? m.awayScore : m.homeScore;
    scored += my;
    conceded += their;
    if (their === 0) cleanSheets++;
    if (m.result === "W") wins++;
  }
  const n = matches.length;
  return {
    played: n,
    wins,
    scored,
    conceded,
    cleanSheets,
    avgScored: (scored / n).toFixed(1),
    avgConceded: (conceded / n).toFixed(1),
  };
}

export async function getMatchInsights(externalEventId: string): Promise<MatchInsights | null> {
  const cached = cache.get(externalEventId);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  // Deduplicate concurrent misses: one provider fan-out per fixture.
  const pending = inFlight.get(externalEventId);
  if (pending) return pending;
  const promise = buildMatchInsights(externalEventId).finally(() =>
    inFlight.delete(externalEventId)
  );
  inFlight.set(externalEventId, promise);
  return promise;
}

async function buildMatchInsights(externalEventId: string): Promise<MatchInsights | null> {
  const [event] = await db
    .select({
      homeTeamId: sportsEvents.homeTeamId,
      awayTeamId: sportsEvents.awayTeamId,
      homeTeam: sportsEvents.homeTeam,
      awayTeam: sportsEvents.awayTeam,
    })
    .from(sportsEvents)
    .where(eq(sportsEvents.externalId, externalEventId))
    .limit(1);
  if (!event || !event.homeTeamId || !event.awayTeamId) return null;

  const homeId = event.homeTeamId;
  const awayId = event.awayTeamId;

  const [h2hRaw, homeLatest, awayLatest, predictionsRaw] = await Promise.all([
    get(`/fixtures/head-to-head/${homeId}/${awayId}?include=participants;scores;state&per_page=50`),
    get(`/teams/${homeId}?include=latest.scores;latest.participants;latest.state`),
    get(`/teams/${awayId}?include=latest.scores;latest.participants;latest.state`),
    // Not part of every plan — hide gracefully when unavailable.
    get(`/predictions/probabilities/fixtures/${externalEventId}`),
  ]);

  // --- H2H ---
  let h2h: MatchInsights["h2h"] = null;
  if (Array.isArray(h2hRaw)) {
    let homeWins = 0, draws = 0, awayWins = 0;
    const recent: NonNullable<MatchInsights["h2h"]>["recent"] = [];
    const sorted = [...(h2hRaw as ProviderFixture[])].sort((a, b) =>
      String(b.starting_at || "").localeCompare(String(a.starting_at || ""))
    );
    for (const f of sorted) {
      const score = currentScore(f);
      const { home, away } = teamsOf(f);
      if (!score || !home || !away) continue;
      const winnerId = score.home > score.away ? home.id : score.away > score.home ? away.id : null;
      if (winnerId === null) draws++;
      else if (winnerId === homeId) homeWins++;
      else if (winnerId === awayId) awayWins++;
      if (recent.length < 5) {
        recent.push({
          fixtureId: f.id,
          date: String(f.starting_at || "").slice(0, 10),
          homeTeam: home.name,
          awayTeam: away.name,
          homeScore: score.home,
          awayScore: score.away,
        });
      }
    }
    if (homeWins + draws + awayWins > 0) h2h = { homeWins, draws, awayWins, recent };
  }

  // --- Recent matches / form ---
  const homeMatches = toInsightMatches((homeLatest?.latest as ProviderFixture[]) || [], homeId, 10);
  const awayMatches = toInsightMatches((awayLatest?.latest as ProviderFixture[]) || [], awayId, 10);
  const recentMatches =
    homeMatches.length || awayMatches.length ? { home: homeMatches, away: awayMatches } : null;
  const form =
    homeMatches.length >= 3 && awayMatches.length >= 3
      ? {
          home: homeMatches.slice(0, 5).map((m) => m.result),
          away: awayMatches.slice(0, 5).map((m) => m.result),
        }
      : null;

  // --- Team stats (aggregates of real recent results only) ---
  const hs = aggregateStats(homeMatches);
  const as = aggregateStats(awayMatches);
  let teamStats: MatchInsights["teamStats"] = null;
  if (hs && as) {
    teamStats = [
      { label: "Matches analyzed", home: String(hs.played), away: String(as.played) },
      { label: "Wins", home: String(hs.wins), away: String(as.wins) },
      { label: "Goals scored", home: String(hs.scored), away: String(as.scored) },
      { label: "Goals conceded", home: String(hs.conceded), away: String(as.conceded) },
      { label: "Avg. scored / match", home: hs.avgScored, away: as.avgScored },
      { label: "Avg. conceded / match", home: hs.avgConceded, away: as.avgConceded },
      { label: "Clean sheets", home: String(hs.cleanSheets), away: String(as.cleanSheets) },
    ];
  }

  // --- Predictions (provider values only; never computed locally) ---
  let predictions: MatchInsights["predictions"] = null;
  const predList = Array.isArray(predictionsRaw) ? predictionsRaw : null;
  if (predList) {
    // Fulltime-result probability entry only: home/draw/away must all be
    // finite percentages in [0,100] summing to ~100 (provider rounding
    // tolerance ±2). Anything else is rejected — never render junk as odds.
    for (const p of predList) {
      const v = p?.predictions;
      if (
        v &&
        isValidProbability(v.home) &&
        isValidProbability(v.draw) &&
        isValidProbability(v.away) &&
        Math.abs(v.home + v.draw + v.away - 100) <= 2
      ) {
        predictions = { home: v.home, draw: v.draw, away: v.away };
        break;
      }
    }
  }

  const insights: MatchInsights = {
    homeTeam: { id: homeId, name: event.homeTeam },
    awayTeam: { id: awayId, name: event.awayTeam },
    h2h,
    form,
    teamStats,
    recentMatches,
    predictions,
  };
  cacheSet(externalEventId, insights);
  return insights;
}
