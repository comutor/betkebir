# Sports Data Integration

How betKebir gets fixtures, odds, live scores, and match stats. As of August 2026
the pipeline is **SportMonks-only**: one ingestion service owns fixtures,
events, odds, scores, and statistics. The old Odds API poller and the
on-request SportMonks live fetch are **decommissioned but kept in the repo
for rollback** (`server/services/oddsIngestionService.ts`, `oddsApi.ts` — no
longer started/called).

---

## 1. Provider

**SportMonks Football API v3** — `https://api.sportmonks.com/v3/football`,
auth via `api_token` query param (`SPORTMONK_API_KEY` secret).

Current subscription: **Football Free Plan** — covers only the Danish
Superliga and Scottish Premiership (+ play-offs). The data shape is identical
on paid tiers, so upgrading the subscription automatically brings the big
leagues in with no code change. Rate limit: 3,000 requests/hour per entity.

API-Sports remains force-disabled. The Odds API key/quota is no longer used.

## 2. Endpoints polled

All data is **polled** by `server/services/sportmonkIngestionService.ts` —
there are still no webhooks.

| Poll | Endpoint | Interval |
|---|---|---|
| Full (today's fixtures + odds) | `GET /fixtures/date/{YYYY-MM-DD}?api_token={key}&include=participants;scores;state;league.country;odds.bookmaker;odds.market` | every **60 s** (first run 3 s after boot) |
| Fast (in-play only, + stats) | `GET /livescores/inplay?api_token={key}&include=participants;scores;state;league.country;odds;statistics.type` | every **12 s** (skipped while a full poll runs) |

Both polls are overlap-guarded. The date used is today in UTC.

## 3. What each fixture ingestion does (single path)

For every fixture returned (`ingestFixture`):

1. **Upsert `sports_events`** keyed on `external_id` (the SportMonks fixture
   id): teams (participants by `meta.location` home/away), CURRENT scores,
   league, mapped status (`NS→not_started`, `INPLAY_*/HT→in_play`,
   `FT/AET/FT_PEN→finished`, etc.), `start_time`, `current_time` (state
   short name), `finished_at` when finished.
2. **Upsert `betting_markets`** for the 1X2 market (SportMonks `market_id 1`,
   labels Home/Draw/Away). The first bookmaker with a complete three-way set
   is used. Unique index `(event_id, market_type)` makes this an in-place
   upsert.
3. **Append `odds_snapshots`** (`source: 'sportmonks'`) — insert-only, never
   overwrite — but only when the `name:price` fingerprint changed since the
   last snapshot (in-memory dedup, same pattern as before). **Every snapshot
   now has a real, non-null `event_id`** because the event row is upserted
   first.
4. **Upsert `match_stats`** (fast poll only): one row per
   `(event_id, type_id, location)` — corners, shots, possession, etc. —
   with the raw SportMonks `data` payload as JSON.

## 4. How updates reach clients

- In-process `EventEmitter` (Redis stand-in) emits `oddsUpdate` and
  `scoreUpdate`; `server/routes.ts` bridges them to WebSockets:
  - **`/ws/live-updates`** — both `{type:"oddsUpdate"}` and
    `{type:"scoreUpdate"}` messages (new, preferred).
  - **`/ws/odds`** — odds only (kept for existing clients).
- HTTP:
  - `GET /api/live-events` — in-play matches **read from our own DB**
    (last good data; survives provider outages) with 1X2 odds from
    `betting_markets`. Same response shape as before.
  - `GET /api/odds/latest` — latest snapshots fallback (unchanged).
  - `GET /api/sports-data/status` — `{ lastSuccessfulFetch, providerStatus }`.

## 5. Failure handling (new)

- **Retry with backoff**: each provider request gets 3 attempts (1.5 s / 3 s
  backoff) for transient failures (network errors, 429, 5xx). Other 4xx fail
  immediately.
- **No empty-cache poisoning**: a failed poll is just skipped — stored data
  is never cleared, so routes keep serving the last good state.
- **Honest freshness**: `lastSuccessfulFetch` is exposed via
  `/api/sports-data/status` and `X-Last-Successful-Fetch` /
  `X-Provider-Status` headers on `/api/live-events` (`stale` after 3 min
  without a successful fetch) so "no games" and "provider down" are
  distinguishable.

## 6. Known limitations

1. Free plan = Danish + Scottish leagues only until the subscription is
   upgraded (no code change needed then).
2. Only the 1X2 market is ingested; other markets are ignored.
3. Still polling (60 s / 12 s), no provider webhooks.
4. Fixture discovery is "today (UTC)" only; matches are picked up on the day
   they are played.
5. The legacy Odds API code paths still exist in the repo but are inert.
