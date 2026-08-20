import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { storage } from "./storage";
import { oddsApiService } from "./services/oddsApi";
import { apiSportsService } from "./services/apiSports";
import { sportMonkService } from "./services/sportMonk";
import { aviatorGame } from "./services/aviatorGame";
import { oddsIngestionService } from "./services/oddsIngestionService";
import { validateSportsSelection } from "./services/betValidation";
import { sportmonkIngestionService } from "./services/sportmonkIngestionService";
import { winBonusService } from "./services/winBonusService";
import { spribeService } from "./services/spribeService";
import { insertBetslipItemSchema, insertUserSchema, insertUserBetSchema } from "@shared/schema";
import { describeSelection } from "@shared/marketDisplay";
import { isMomoConfigured, isMomoCollectionConfigured, disburse, requestToPay, newReferenceId, MomoAmbiguousError } from "./services/momoService";
import type { StoredGame, StoredCountry, NormalizedMatch } from "@shared/sportTypes";
import { hasDuplicateEventSelections } from "@shared/betslipRules";

export async function registerRoutes(app: Express): Promise<Server> {
  // Configure session middleware. Sessions MUST be signed with the private
  // SESSION_SECRET — a hard-coded secret would let anyone who reads the
  // source forge a session for any user (including tellers/admins).
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    throw new Error('SESSION_SECRET environment variable is required to sign sessions');
  }
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    // Replit and Railway serve the app behind an HTTPS-terminating proxy.
    app.set('trust proxy', 1);
  }
  const PostgresSessionStore = connectPgSimple(session);
  app.use(session({
    store: new PostgresSessionStore({
      conString: process.env.DATABASE_URL,
      tableName: 'user_sessions',
      createTableIfMissing: true,
      pruneSessionInterval: 15 * 60,
      errorLog: (...args: unknown[]) => console.error('[session-store]', ...args),
    }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: isProd,
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
  }));

  // Simple authentication middleware
  // req.session uses custom fields (userId, user) declared outside express-session's
  // built-in SessionData; keep the parameter typed loosely to avoid having to
  // augment the module just for auth middleware.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isAuthenticated = (req: any, res: Response, next: NextFunction) => {
    if (req.session?.user || req.session?.userId) {
      next();
    } else {
      res.status(401).json({ message: "Not authenticated" });
    }
  };

  // Sports events endpoints - now serving real data
  app.get("/api/sports-events", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Live Events Endpoint — served from our own DB, which the SportMonks
  // ingestion service keeps up to date (12s in-play poll). Surviving a
  // provider outage: we keep returning the last good data and expose
  // freshness headers so clients can tell "no games" from "provider down".
  app.get("/api/live-events", async (req, res) => {
    try {
      const events = await sportmonkIngestionService.getLiveEvents();
      const last = sportmonkIngestionService.lastSuccessfulFetch;
      res.setHeader('Cache-Control', 'public, max-age=10');
      if (last) {
        res.setHeader('X-Last-Successful-Fetch', last.toISOString());
        const stale = Date.now() - last.getTime() > 3 * 60 * 1000;
        res.setHeader('X-Provider-Status', stale ? 'stale' : 'ok');
      } else {
        res.setHeader('X-Provider-Status', 'unknown');
      }
      res.json(events);
    } catch (error) {
      console.error('Error reading live events from DB:', error);
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.json([]);
    }
  });

  // Match statistics (corners, shots, possession, ...) for a live event.
  // :externalId is the SportMonks fixture id (client strips the 'live-' prefix).
  app.get("/api/live-events/:externalId/stats", async (req, res) => {
    try {
      const stats = await sportmonkIngestionService.getEventStats(req.params.externalId);
      if (stats === null) return res.status(404).json({ message: "Event not found" });
      res.setHeader('Cache-Control', 'public, max-age=10');
      res.json(stats);
    } catch (error) {
      console.error('Error reading match stats:', error);
      res.status(500).json({ message: "Failed to load match stats" });
    }
  });

  // Sports data pipeline health — lets the client (or you) check whether
  // the provider feed is fresh, separate from whether any games are live.
  app.get("/api/sports-data/status", (_req, res) => {
    const last = sportmonkIngestionService.lastSuccessfulFetch;
    res.json({
      lastSuccessfulFetch: last ? last.toISOString() : null,
      providerStatus: !last
        ? 'unknown'
        : Date.now() - last.getTime() > 3 * 60 * 1000
          ? 'stale'
          : 'ok',
    });
  });

  app.get("/api/sports-events/:sport", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Cricket endpoints - using Odds API
  app.get("/api/sports/cricket", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Tennis endpoints - using Odds API
  app.get("/api/sports/tennis", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Real sports data from Odds API
  app.get("/api/odds/sports", async (req, res) => {
    try {
      const sports = await oddsApiService.getSports();
      res.json(sports);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch sports from API" });
    }
  });

  // Latest odds snapshots — polling fallback for clients whose WebSocket
  // connection to /ws/odds is down. Reads the SportMonks ingestion store, so
  // fallback prices are identical to the ones broadcast over the socket.
  // Must be registered BEFORE /api/odds/:sportKey.
  app.get("/api/odds/latest", async (_req, res) => {
    try {
      const snapshots = await sportmonkIngestionService.getRecentSnapshots();
      res.json({ snapshots });
    } catch (error) {
      console.error("Latest odds error:", error);
      res.status(500).json({ message: "Failed to fetch latest odds" });
    }
  });

  // Legacy Odds-API-backed odds routes (/api/odds/:sportKey and
  // /api/odds/upcoming/popular) are removed: the provider key is
  // deactivated and their payloads carried ids that placement validation
  // cannot accept. All public listings are store-backed projections.

  // Get matches by date for ALL filter - Live API Integration (with query parameters)
  app.get('/api/events/by-date', async (req, res) => {
    try {
      const dateParam = req.query.date as string;
      const targetDate = dateParam ? new Date(dateParam) : new Date();

      // Set target date to start of day for comparison
      targetDate.setHours(0, 0, 0, 0);

      const allEvents: NormalizedMatch[] = [];

      // STORE-ONLY: events come exclusively from the SportMonks ingestion
      // catalog (football), so every listed event is snapshot-backed and
      // placeable. Other sports are omitted until they have an equivalent
      // provider-ID/snapshot validation pipeline. No fallback odds — events
      // without complete provider odds are never listed.
      const footballData = await sportmonkIngestionService.getUpcomingEventsByCountry().catch((error) => {
        console.error('SportMonks store error (handled):', error);
        return [] as StoredCountry[];
      });

      let eventId = 1;

      for (const country of footballData ?? []) {
        for (const match of country.games ?? []) {
          const matchDate = new Date(match.commence_time);
          matchDate.setHours(0, 0, 0, 0);
          if (matchDate.getTime() !== targetDate.getTime()) continue;

          const outcomes = match.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
          const home = outcomes.find((o) => o.name === match.home_team)?.price;
          const draw = outcomes.find((o) => o.name === 'Draw')?.price;
          const away = outcomes.find((o) => o.name === match.away_team)?.price;
          if (!home || !draw || !away) continue; // no fabricated odds, ever

          allEvents.push({
            id: eventId++,
            externalEventId: match.id,
            sport: 'Football',
            status: match.isLive ? 'live' : 'upcoming',
            homeTeam: match.home_team,
            awayTeam: match.away_team,
            homeScore: null,
            awayScore: null,
            homeTeamId: match.home_team_id,
            awayTeamId: match.away_team_id,
            homeTeamLogo: match.home_team_logo,
            awayTeamLogo: match.away_team_logo,
            league: match.league_name || match.sport_title,
            country: country.country,
            startTime: new Date(match.commence_time),
            currentTime: match.liveMinute ?? null,
            odds: { home, draw, away },
          });
        }
      }

      // Define league popularity order (most popular to least)
      const leaguePopularityOrder = [
        // Football
        'Premier League', 'La Liga', 'Bundesliga', 'Serie A', 'Ligue 1', 'Champions League', 'Europa League',
        'Brasileirão', 'Primera División', 'Eredivisie', 'Primeira Liga', 'Liga MX',
        // Basketball
        'NBA', 'EuroLeague', 'WNBA', 'NBL',
        // Tennis
        'Wimbledon', 'US Open', 'French Open', 'Australian Open', 'ATP', 'WTA',
        // Ice Hockey
        'NHL', 'KHL', 'SHL'
      ];

      // Sort events by league popularity, then by sport, then by start time
      allEvents.sort((a, b) => {
        const aPopularity = leaguePopularityOrder.indexOf(a.league ?? '');
        const bPopularity = leaguePopularityOrder.indexOf(b.league ?? '');

        // If both leagues are in popularity list, sort by popularity
        if (aPopularity !== -1 && bPopularity !== -1) {
          return aPopularity - bPopularity;
        }

        // If only one is in popularity list, prioritize it
        if (aPopularity !== -1) return -1;
        if (bPopularity !== -1) return 1;

        // If neither is in popularity list, sort by sport then time
        if (a.sport !== b.sport) {
          return a.sport.localeCompare(b.sport);
        }
        return new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
      });

      res.json(allEvents);
    } catch (error) {
      console.error('Error fetching events by date:', error);
      res.status(500).json({ message: 'Failed to fetch events' });
    }
  });

  app.get("/api/odds/soccer/leagues", async (req, res) => {
    try {
      const leagues = await oddsApiService.getSoccerLeagues();
      res.json(leagues);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch soccer leagues" });
    }
  });

  // Football games by country — served ONLY from the SportMonks
  // ingestion-backed catalog: the exact events/markets/snapshots bet
  // placement validates against, so every displayed game is placeable.
  app.get("/api/football/countries", async (req, res) => {
    try {
      const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
      res.json(countries);
    } catch (error) {
      console.error("Error fetching football data:", error);
      res.status(500).json({ error: "Failed to fetch football data" });
    }
  });

  // Real markets for one event, backed by the ingestion store. Returns ONLY
  // markets that placement validation will accept — never fabricated odds.
  app.get("/api/events/:externalEventId/markets", async (req, res) => {
    try {
      const details = await sportmonkIngestionService.getEventMarkets(req.params.externalEventId);
      if (!details) {
        return res.status(404).json({ error: "Event not found" });
      }
      res.json(details);
    } catch (error) {
      console.error("Error fetching event markets:", error);
      res.status(500).json({ error: "Failed to fetch event markets" });
    }
  });

  // Match Insights: normalized H2H / form / team stats / recent matches for a
  // fixture. Presentation data only — every value comes from real provider
  // fixtures; unavailable datasets are null so the UI hides them.
  app.get("/api/events/:externalEventId/insights", async (req, res) => {
    try {
      const { getMatchInsights } = await import("./services/matchInsightsService");
      const insights = await getMatchInsights(req.params.externalEventId);
      if (!insights) {
        return res.status(404).json({ error: "Event not found" });
      }
      res.set("Cache-Control", "public, max-age=300");
      res.json(insights);
    } catch (error) {
      console.error("Error fetching match insights:", error);
      res.status(500).json({ error: "Failed to fetch match insights" });
    }
  });

  // SportMonk competitions endpoint for feeding data into existing structure
  app.get("/api/sportmonk/competitions", async (req, res) => {
    try {
      if (!sportMonkService.isEnabled()) {
        return res.json({ message: "SportMonk service not available", data: [] });
      }

      const competitionsData = await sportMonkService.getCompetitionsByCountry();
      res.json(competitionsData);
    } catch (error) {
      console.error("Error fetching SportMonk competitions:", error);
      res.status(500).json({ error: "Failed to fetch SportMonk competitions" });
    }
  });

  // League-specific matches endpoint
  app.get("/api/league/:leagueKey/matches", async (req, res) => {
    try {
      const { leagueKey } = req.params;

      // Map frontend league IDs to actual API keys
      const leagueApiKeyMap: { [key: string]: string } = {
        'premier-league': 'soccer_epl',
        'la-liga': 'soccer_spain_la_liga',
        'bundesliga': 'soccer_germany_bundesliga',
        'serie-a': 'soccer_italy_serie_a',
        'ligue-1': 'soccer_france_ligue_one',
        'brasileirao': 'soccer_brazil_campeonato',
        'primera-division-argentina': 'soccer_argentina_primera_division',
        'a-league': 'soccer_australia_aleague',
        'mls': 'soccer_usa_mls',
        'eredivisie': 'soccer_netherlands_eredivisie',
        'primeira-liga': 'soccer_portugal_primeira_liga',
        'bundesliga-austria': 'soccer_austria_bundesliga',
        'nba': 'basketball_nba',
        'wnba': 'basketball_wnba',
        'nbl-australia': 'basketball_nbl',
        'euroleague': 'basketball_euroleague',
        'nhl': 'icehockey_nhl',
        'champions-league': 'soccer_uefa_champions_league',
        'europa-league': 'soccer_uefa_europa_league',
        'conference-league': 'soccer_uefa_conference_league',
        // Additional football leagues
        'scottish-premiership': 'soccer_scotland_premiership',
        'belgian-pro-league': 'soccer_belgium_first_div',
        'swiss-super-league': 'soccer_switzerland_superleague',
        'danish-superliga': 'soccer_denmark_superliga',
        'norwegian-eliteserien': 'soccer_norway_eliteserien',
        'swedish-allsvenskan': 'soccer_sweden_allsvenskan',
        'finnish-veikkausliiga': 'soccer_finland_veikkausliiga',
        'czech-first-league': 'soccer_czech_first_league',
        'greek-super-league': 'soccer_greece_super_league',
        'turkish-super-lig': 'soccer_turkey_super_league',
        'russian-premier-league': 'soccer_russia_premier_league',
        'polish-ekstraklasa': 'soccer_poland_ekstraklasa',
        'ukrainian-premier-league': 'soccer_ukraine_premier_league',
        'hungarian-nb-i': 'soccer_hungary_nb_i',
        'croatian-hnl': 'soccer_croatia_hnl',
        'serbian-superliga': 'soccer_serbia_superliga',
        'bulgarian-first-league': 'soccer_bulgaria_first_league',
        'romanian-liga-1': 'soccer_romania_liga_1',
        'slovenian-prvaliga': 'soccer_slovenia_prvaliga',
        'slovakian-super-liga': 'soccer_slovakia_super_liga',
        // South American leagues
        'primera-division-uruguay': 'soccer_uruguay_primera_division',
        'primera-division-chile': 'soccer_chile_primera_division',
        'primera-division-colombia': 'soccer_colombia_primera_a',
        'primera-division-peru': 'soccer_peru_primera_division',
        'serie-a-ecuador': 'soccer_ecuador_serie_a',
        'liga-profesional-bolivia': 'soccer_bolivia_liga_profesional',
        'primeira-divisao-paraguay': 'soccer_paraguay_primera_division',
        'primera-division-venezuela': 'soccer_venezuela_primera_profesional',
        // Asian leagues
        'j-league': 'soccer_japan_j_league',
        'k-league': 'soccer_south_korea_k_league',
        'chinese-super-league': 'soccer_china_super_league',
        'indian-super-league': 'soccer_india_super_league',
        'thai-premier-league': 'soccer_thailand_premier_league',
        'singapore-premier-league': 'soccer_singapore_premier_league',
        'malaysian-super-league': 'soccer_malaysia_super_league',
        'indonesian-liga-1': 'soccer_indonesia_liga_1',
        'vietnamese-v-league': 'soccer_vietnam_v_league',
        'uae-pro-league': 'soccer_uae_pro_league',
        'saudi-pro-league': 'soccer_saudi_arabia_pro_league',
        'qatari-stars-league': 'soccer_qatar_stars_league',
        'iranian-pro-league': 'soccer_iran_pro_league',
        'iraqi-premier-league': 'soccer_iraq_premier_league',
        // African leagues
        'south-african-psl': 'soccer_south_africa_psl',
        'egyptian-premier-league': 'soccer_egypt_premier_league',
        'nigerian-npfl': 'soccer_nigeria_npfl',
        'kenyan-premier-league': 'soccer_kenya_premier_league',
        'ghanaian-premier-league': 'soccer_ghana_premier_league',
        'moroccan-botola': 'soccer_morocco_botola_pro',
        'tunisian-ligue-1': 'soccer_tunisia_ligue_1',
        'algerian-ligue-1': 'soccer_algeria_ligue_1',
        // Basketball leagues
        'nba-g-league': 'basketball_nba_g_league',
        'ncaa-basketball': 'basketball_ncaa',
        'fiba-world-cup': 'basketball_fiba_world_cup',
        'eurobasket': 'basketball_eurobasket',
        'olympics-basketball': 'basketball_olympics',
        // Tennis tournaments
        'australian-open': 'tennis_australian_open',
        'french-open': 'tennis_french_open',
        'wimbledon': 'tennis_wimbledon',
        'us-open-tennis': 'tennis_us_open',
        'atp-masters-1000': 'tennis_atp_masters_1000',
        'wta-1000': 'tennis_wta_1000',
        'atp-finals': 'tennis_atp_finals',
        'wta-finals': 'tennis_wta_finals',
        'davis-cup': 'tennis_davis_cup',
        'fed-cup': 'tennis_fed_cup',
        'olympics-tennis': 'tennis_olympics',
        // Hockey leagues
        'khl': 'icehockey_khl',
        'shl': 'icehockey_sweden_hockey_league',
        'liiga': 'icehockey_finland_liiga',
        'czech-extraliga': 'icehockey_czech_extraliga',
        'slovakia-extraliga': 'icehockey_slovakia_extraliga',
        'swiss-national-league': 'icehockey_switzerland_nl',
        'deutsche-eishockey-liga': 'icehockey_germany_del',
        'austrian-ebel': 'icehockey_austria_ebel',
        'continental-cup': 'icehockey_continental_cup',
        'champions-hockey-league': 'icehockey_chl',
        'iihf-world-championship': 'icehockey_iihf_world_championship',
        'world-juniors': 'icehockey_world_juniors',
        'olympics-hockey': 'icehockey_olympics',
        // Cricket tournaments
        'ipl': 'cricket_ipl',
        'big-bash-league': 'cricket_big_bash',
        'county-championship': 'cricket_county_championship',
        't20-blast': 'cricket_t20_blast',
        'hundred': 'cricket_hundred',
        'caribbean-premier-league': 'cricket_cpl',
        'pakistan-super-league': 'cricket_psl',
        'bangladesh-premier-league': 'cricket_bpl',
        'sri-lanka-premier-league': 'cricket_slpl',
        'afghanistan-premier-league': 'cricket_apl',
        'world-cup-cricket': 'cricket_world_cup',
        't20-world-cup': 'cricket_t20_world_cup',
        'champions-trophy': 'cricket_champions_trophy',
        'olympics-cricket': 'cricket_olympics'
      };

      const apiKey = leagueApiKeyMap[leagueKey];
      if (!apiKey) {
        return res.status(404).json({ error: `League ${leagueKey} not found` });
      }

      // STORE-ONLY: league matches are a projection of the SportMonks
      // ingestion catalog — provider event ids, never fabricated odds.
      const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
      const transformedMatches: NormalizedMatch[] = [];
      for (const country of countries) {
        for (const match of country.games ?? []) {
          const outcomes = match.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
          const home = outcomes.find((o) => o.name === match.home_team)?.price;
          const draw = outcomes.find((o) => o.name === 'Draw')?.price;
          const away = outcomes.find((o) => o.name === match.away_team)?.price;
          if (!home || !draw || !away) continue;

          transformedMatches.push({
            id: match.id,
            externalEventId: match.id,
            sport: 'Football',
            status: match.isLive ? 'live' : 'upcoming',
            homeTeam: match.home_team,
            awayTeam: match.away_team,
            homeScore: null,
            awayScore: null,
            homeTeamId: match.home_team_id,
            awayTeamId: match.away_team_id,
            homeTeamLogo: match.home_team_logo,
            awayTeamLogo: match.away_team_logo,
            league: match.league_name || match.sport_title,
            country: country.country,
            startTime: new Date(match.commence_time),
            currentTime: match.liveMinute ?? null,
            odds: { home, draw, away },
          });
        }
      }

      // Sort by start time
      transformedMatches.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

      res.json(transformedMatches);
    } catch (error) {
      console.error(`Error fetching matches for league ${req.params.leagueKey}:`, error);
      res.status(500).json({ error: 'Failed to fetch league matches' });
    }
  });

  // Helper function to get country from API key
  function getCountryFromApiKey(apiKey: string): string {
    const countryMap: { [key: string]: string } = {
      'soccer_epl': 'England',
      'soccer_spain_la_liga': 'Spain',
      'soccer_germany_bundesliga': 'Germany',
      'soccer_italy_serie_a': 'Italy',
      'soccer_france_ligue_one': 'France',
      'soccer_brazil_campeonato': 'Brazil',
      'soccer_argentina_primera_division': 'Argentina',
      'soccer_australia_aleague': 'Australia',
      'soccer_usa_mls': 'USA',
      'soccer_netherlands_eredivisie': 'Netherlands',
      'soccer_portugal_primeira_liga': 'Portugal',
      'soccer_austria_bundesliga': 'Austria',
      'basketball_nba': 'USA',
      'basketball_wnba': 'USA',
      'basketball_nbl': 'Australia',
      'basketball_euroleague': 'Europe',
      'icehockey_nhl': 'North America',
      'soccer_uefa_champions_league': 'Europe',
      'soccer_uefa_europa_league': 'Europe',
      'soccer_uefa_conference_league': 'Europe'
    };
    return countryMap[apiKey] || 'International';
  }

  // Top Leagues endpoint - Using Odds API with comprehensive league database
  app.get('/api/top-leagues/:sport', async (req, res) => {
    try {
      const { sport } = req.params;
      const topLeagueMatches: NormalizedMatch[] = [];
      let eventId = 1;

      // STORE-ONLY: football top leagues are a projection of the SportMonks
      // ingestion catalog — every listed match carries the provider event id
      // that placement validation requires, and no odds are ever fabricated.
      if (sport === 'football') {
        const countries = await sportmonkIngestionService.getUpcomingEventsByCountry().catch((error) => {
          console.error('SportMonks store error (handled):', error);
          return [] as StoredCountry[];
        });
        for (const country of countries) {
          for (const match of country.games ?? []) {
            const outcomes = match.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
            const home = outcomes.find((o) => o.name === match.home_team)?.price;
            const draw = outcomes.find((o) => o.name === 'Draw')?.price;
            const away = outcomes.find((o) => o.name === match.away_team)?.price;
            if (!home || !draw || !away) continue; // no fabricated odds, ever

            topLeagueMatches.push({
              id: eventId++,
              externalEventId: match.id,
              sport: 'Football',
              status: match.isLive ? 'live' : 'upcoming',
              homeTeam: match.home_team,
              awayTeam: match.away_team,
              homeScore: null,
              awayScore: null,
              homeTeamId: match.home_team_id,
              awayTeamId: match.away_team_id,
              homeTeamLogo: match.home_team_logo,
              awayTeamLogo: match.away_team_logo,
              league: match.league_name || match.sport_title,
              country: country.country,
              startTime: new Date(match.commence_time),
              currentTime: match.liveMinute ?? null,
              odds: { home, draw, away },
            });
          }
        }
      }

      // Non-football sports are omitted until they have a provider-ID/
      // snapshot-backed pipeline equivalent to football — no listing may show
      // odds that placement validation cannot accept.

      // Remove duplicates based on team names and start time
      const uniqueMatches = topLeagueMatches.filter((match, index, self) =>
        index === self.findIndex((m) =>
          m.homeTeam === match.homeTeam &&
          m.awayTeam === match.awayTeam &&
          new Date(m.startTime).getTime() === new Date(match.startTime).getTime()
        )
      );

      // Sort by start time
      uniqueMatches.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

      res.json(uniqueMatches);
    } catch (error) {
      console.error('Error fetching top leagues:', error);
      res.status(500).json({ message: 'Failed to fetch top leagues data' });
    }
  });

  // Upcoming matches shelf — STORE-ONLY projection of the SportMonks
  // ingestion catalog: UPCOMING fixtures only (live/finished never appear),
  // sorted by kickoff time ascending, carrying the provider event id
  // placement validation requires. Never fabricated odds or synthetic ids.
  app.get("/api/featured-matches", async (req, res) => {
    try {
      const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
      const upcoming: StoredGame[] = [];
      for (const country of countries) {
        for (const match of country.games ?? []) {
          if (match.isLive) continue; // live matches belong to the Live feed
          upcoming.push(match);
        }
      }
      upcoming.sort(
        (a, b) => new Date(a.commence_time).getTime() - new Date(b.commence_time).getTime()
      );

      const featuredMatches = upcoming.map((match) => {
        const outcomes = match.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
        return {
          id: match.id, // provider event id — same key placement validates
          externalEventId: match.id,
          homeTeam: match.home_team,
          awayTeam: match.away_team,
          home_team_id: match.home_team_id,
          away_team_id: match.away_team_id,
          home_team_logo: match.home_team_logo,
          away_team_logo: match.away_team_logo,
          league: match.league_name || match.sport_title,
          sport: 'Football',
          status: 'upcoming',
          commence_time: match.commence_time,
          odds: {
            home: outcomes.find((o) => o.name === match.home_team)?.price?.toFixed(2),
            draw: outcomes.find((o) => o.name === 'Draw')?.price?.toFixed(2),
            away: outcomes.find((o) => o.name === match.away_team)?.price?.toFixed(2),
          },
        };
      }).filter((m) => m.odds.home && m.odds.draw && m.odds.away);

      // Shelf, not a full listing — the earliest kickoffs lead.
      res.json(featuredMatches.slice(0, 12));
    } catch (error) {
      console.error('Error fetching featured matches:', error);
      res.status(500).json({ message: 'Failed to fetch featured matches' });
    }
  });

  // Live matches endpoint for betslip updates
  app.get("/api/live-matches", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Competitions endpoint now returns static success for frontend handling
  app.get("/api/competitions/countries/:sport", async (req, res) => {
    // Frontend now handles all competition data directly
    res.json({ success: true });
  });

  // CENTRAL DATA HUB: Competitions endpoint - Primary collection point for all API data
  app.get('/api/competitions/:sport', async (req, res) => {
    try {
      const { sport } = req.params;
      let competitionMatches: NormalizedMatch[] = [];
      let eventId = 1;

      console.log(`Fetching competitions data for ${sport} - Central Data Hub`);

      // STORE-ONLY: the competitions hub serves exclusively the SportMonks
      // ingestion catalog — provider event ids, never fabricated odds.
      // Non-football sports are omitted until they have an equivalent
      // provider-ID/snapshot-backed pipeline.
      if (sport === 'football') {
        const countries = await sportmonkIngestionService.getUpcomingEventsByCountry();
        for (const country of countries) {
          for (const match of country.games ?? []) {
            const outcomes = match.bookmakers?.[0]?.markets?.[0]?.outcomes ?? [];
            const home = outcomes.find((o) => o.name === match.home_team)?.price;
            const draw = outcomes.find((o) => o.name === 'Draw')?.price;
            const away = outcomes.find((o) => o.name === match.away_team)?.price;
            if (!home || !draw || !away) continue;

            const league = match.league_name || match.sport_title;
            competitionMatches.push({
              id: match.id,
              externalEventId: match.id,
              sport: 'Football',
              status: match.isLive ? 'live' : 'upcoming',
              homeTeam: match.home_team,
              awayTeam: match.away_team,
              homeScore: null,
              awayScore: null,
              homeTeamId: match.home_team_id,
              awayTeamId: match.away_team_id,
              homeTeamLogo: match.home_team_logo,
              awayTeamLogo: match.away_team_logo,
              league,
              leagueId: `${country.country}-${league}`,
              leagueName: league,
              country: country.country,
              startTime: new Date(match.commence_time),
              commenceTime: match.commence_time,
              currentTime: match.liveMinute ?? null,
              source: 'store',
              odds: { home, draw, away },
              markets: { fullTime: { home, draw, away } },
            });
          }
        }
      }

      // Sort by country and league, then by start time with priority for SportMonk data
      competitionMatches.sort((a, b) => {
        // Prioritize SportMonk data (Danish Superliga, Scottish Premiership)
        if (a.source === 'SportMonk' && b.source !== 'SportMonk') return -1;
        if (b.source === 'SportMonk' && a.source !== 'SportMonk') return 1;

        // Then sort by country and league
        if (a.country !== b.country) {
          return (a.country || '').localeCompare(b.country || '');
        }
        if (a.league !== b.league) {
          return (a.league ?? '').localeCompare(b.league ?? '');
        }
        return new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
      });

      console.log(`Competitions central hub returning ${competitionMatches.length} matches`);
      res.json(competitionMatches.slice(0, 200));
    } catch (error) {
      console.error('Error fetching competitions:', error);
      res.status(500).json({ message: 'Failed to fetch competitions data' });
    }
  });

  // DATA DISTRIBUTION ENDPOINT: Copy data from competitions to other sections
  app.get('/api/data-distribution/:section', async (req, res) => {
    try {
      const { section } = req.params;
      const { sport = 'football', country, league, leagueId, date } = req.query as Record<string, string | undefined>;

      console.log(`Data distribution request for ${section} - sport: ${sport}, country: ${country}, league: ${league}`);

      // Fetch from central competitions hub
      const competitionsResponse = await fetch(`http://localhost:5000/api/competitions/${sport}`);
      if (!competitionsResponse.ok) {
        throw new Error('Failed to fetch from competitions hub');
      }
      const competitionsData: NormalizedMatch[] = await competitionsResponse.json();

      if (!Array.isArray(competitionsData)) {
        throw new Error('Competitions data is not an array');
      }

      let distributedData: NormalizedMatch[] = [];

      switch (section) {
        case 'home':
          // Home section gets featured matches from competitions data
          distributedData = competitionsData
            .filter((match) => {
              // Prioritize SportMonk data and top leagues
              return match.source === 'SportMonk' ||
                     ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Danish Superliga', 'Scottish Premiership'].includes(match.league ?? '');
            })
            .slice(0, 6);
          break;

        case 'all':
          // All section gets matches filtered by date
          const targetDate = date ? new Date(date as string) : new Date();
          distributedData = competitionsData.filter((match) => {
            const matchDate = new Date(match.startTime);
            return matchDate.toDateString() === targetDate.toDateString();
          });
          break;

        case 'top-leagues':
          // Top leagues gets matches from premier competitions
          const topLeagues = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Danish Superliga', 'Scottish Premiership'];
          distributedData = competitionsData.filter((match) =>
            topLeagues.includes(match.league ?? '')
          );
          break;

        case 'countries':
          // Countries section gets data organized by league ID and country
          if (leagueId) {
            console.log(`Filtering by league ID: "${leagueId}"`);

            // Filter by exact league ID first
            distributedData = competitionsData.filter((match) =>
              match.leagueId === leagueId
            );

            console.log(`Found ${distributedData.length} matches for league ID: ${leagueId}`);
            if (distributedData.length > 0) {
              console.log('Sample matches:', distributedData.slice(0, 2).map(m => `${m.homeTeam} vs ${m.awayTeam} (${m.leagueName})`));
            }
          } else if (country && league) {
            console.log(`Filtering for country: "${country}", league: "${league}"`);

            // Show available league IDs and countries for debugging
            const uniqueLeagueIds = [...new Set(competitionsData.map(m => m.leagueId).filter(Boolean))];
            const uniqueCountries = [...new Set(competitionsData.map(m => m.country).filter(Boolean))];
            console.log(`Available league IDs:`, uniqueLeagueIds.slice(0, 10));
            console.log(`Available countries:`, uniqueCountries.slice(0, 10));

            // Filter by country and league name as fallback
            distributedData = competitionsData.filter((match) => {
              const countryMatch = match.country && match.country.toLowerCase().includes(country.toLowerCase());
              const leagueMatch = match.leagueName && match.leagueName.toLowerCase().includes(league.toLowerCase());
              return countryMatch && leagueMatch;
            });

            console.log(`Found ${distributedData.length} matches for ${country} - ${league}`);
          } else if (country) {
            distributedData = competitionsData.filter((match) =>
              match.country && match.country.toLowerCase().includes(country.toLowerCase())
            );
          }
          break;

        case 'live':
          // Live section gets only live matches from competitions
          distributedData = competitionsData.filter((match) =>
            match.status === 'live'
          );
          break;

        default:
          distributedData = competitionsData.slice(0, 50);
      }

      console.log(`Distributing ${distributedData.length} matches to ${section} section`);
      res.json(distributedData);
    } catch (error) {
      console.error(`Error in data distribution for ${req.params.section}:`, error);
      res.status(500).json({ error: 'Failed to distribute data' });
    }
  });

  // Pure football (soccer) matches only - Nations League and FIFA competitions
  app.get("/api/football/matches", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Basketball games by league priority
  app.get("/api/basketball/leagues", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Ice Hockey games by league priority
  app.get("/api/hockey/leagues", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Sports overview - upcoming events
  app.get("/api/sports-events", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Sports overview - popular events
  app.get("/api/popular-events", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Sports overview - live events
  // (duplicate legacy /api/live-events removed — store-backed handler above serves it)

  // Tennis games by tournament priority
  app.get("/api/tennis/tournaments", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Baseball games by league priority
  app.get("/api/baseball/leagues", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Volleyball games by league priority
  app.get("/api/volleyball/leagues", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // International competitions with real data
  app.get("/api/international/competitions", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Top countries with real data
  app.get("/api/countries/top", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Other countries with real data
  app.get("/api/countries/other", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Mock football data endpoints for development
  app.get("/api/mock/football/events", async (req, res) => {
    try {
      const footballEvents = await storage.getEventsByCategory("football");
      res.json(footballEvents);
    } catch (error) {
      console.error("Error fetching mock football events:", error);
      res.status(500).json({ error: "Failed to fetch football events" });
    }
  });

  app.get("/api/mock/football/live", async (req, res) => {
    try {
      const liveEvents = await storage.getLiveEvents();
      const liveFootball = liveEvents.filter(event => event.sport === "football");
      res.json(liveFootball);
    } catch (error) {
      console.error("Error fetching live football:", error);
      res.status(500).json({ error: "Failed to fetch live football" });
    }
  });

  app.get("/api/mock/football/upcoming", async (req, res) => {
    try {
      const allEvents = await storage.getSportsEvents();
      const upcomingFootball = allEvents.filter(event =>
        event.sport === "football" && event.status === "upcoming"
      );
      res.json(upcomingFootball);
    } catch (error) {
      console.error("Error fetching upcoming football:", error);
      res.status(500).json({ error: "Failed to fetch upcoming football" });
    }
  });

  app.get("/api/mock/football/markets/:eventId", async (req, res) => {
    try {
      const eventId = parseInt(req.params.eventId);
      const markets = await storage.getBettingMarkets(eventId);
      res.json(markets);
    } catch (error) {
      console.error("Error fetching betting markets:", error);
      res.status(500).json({ error: "Failed to fetch betting markets" });
    }
  });

  // Authentication endpoints
  app.post("/api/auth/signup", async (req, res) => {
    try {
      const result = insertUserSchema.safeParse(req.body);

      if (!result.success) {
        return res.status(400).json({
          message: "Invalid input",
          errors: result.error.errors
        });
      }

      const userData = result.data;

      // Check if phone number already exists
      const existingPhoneUser = await storage.getUserByPhoneNumber(userData.phoneNumber || '');
      if (existingPhoneUser) {
        return res.status(409).json({ message: "This phone number is already registered. Please use a different phone number or try logging in." });
      }

      // Check if password already exists
      const existingPasswordUser = await storage.getUserByPassword(userData.password);
      if (existingPasswordUser) {
        return res.status(409).json({ message: "This password is already in use. Please choose a different password for security reasons." });
      }

      // Create new user
      const newUser = await storage.createUser(userData);

      // Set user session
      (req.session as any).userId = newUser.id;
      (req.session as any).user = { id: newUser.id };

      res.status(201).json({
        message: "User created successfully",
        user: {
          id: newUser.id,
          firstName: newUser.firstName,
          lastName: newUser.lastName,
          username: newUser.username,
          balance: newUser.balance,
          country: newUser.country,
          phoneNumber: newUser.phoneNumber
        }
      });
    } catch (error) {
      console.error("Signup error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { phoneNumber, password } = req.body;

      if (!phoneNumber || !password) {
        return res.status(400).json({ message: "Phone number and password are required" });
      }

      const user = await storage.getUserByPhoneNumber(phoneNumber);
      if (!user || user.password !== password) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      // Set user session
      (req.session as any).userId = user.id;
      (req.session as any).user = { id: user.id };

      res.json({
        message: "Login successful",
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          username: user.username,
          balance: user.balance,
          country: user.country,
          phoneNumber: user.phoneNumber
        }
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });


  // Reset password endpoint
  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const { phoneNumber, newPassword } = req.body;

      if (!phoneNumber || !newPassword) {
        return res.status(400).json({ message: "Phone number and new password are required" });
      }

      const user = await storage.getUserByPhoneNumber(phoneNumber);
      if (!user) {
        return res.status(404).json({ message: "No account found with this phone number" });
      }

      // Check if new password is already in use by another user
      const existingPasswordUser = await storage.getUserByPassword(newPassword);
      if (existingPasswordUser && existingPasswordUser.id !== user.id) {
        return res.status(409).json({ message: "This password is already in use. Please choose a different password." });
      }

      await storage.updateUserPassword(user.id, newPassword);

      res.json({
        message: "Password updated successfully"
      });
    } catch (error) {
      console.error("Reset password error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Change password endpoint (requires authentication)
  app.post("/api/auth/change-password", isAuthenticated, async (req: any, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const userId = req.session.user?.id || req.session.userId;

      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current password and new password are required" });
      }

      if (newPassword.length < 4) {
        return res.status(400).json({ message: "New password must be at least 4 characters long" });
      }

      // Get current user with database fallback for testing
      let user;
      try {
        user = await storage.getUser(userId);
      } catch (error) {
        console.error('Database connection issue, using test user for change password:', error);
        // Fallback for testing during database migration
        if (userId === 1) {
          user = {
            id: 1,
            firstName: 'Test',
            lastName: 'User',
            username: 'testuser',
            phoneNumber: '+211923864463',
            password: 'password1',
            country: 'south-sudan',
            promoCode: null,
            balance: '100000'
          };
        }
      }

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      // Verify current password
      if (user.password !== currentPassword) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }

      // For testing during database migration, skip password uniqueness check and update
      if (userId === 1) {
        console.log('Test user password change request - simulating success');
      } else {
        // Check if new password is already in use by another user
        const existingPasswordUser = await storage.getUserByPassword(newPassword);
        if (existingPasswordUser && existingPasswordUser.id !== user.id) {
          return res.status(409).json({ message: "This password is already in use. Please choose a different password." });
        }

        // Update password
        await storage.updateUserPassword(user.id, newPassword);
      }

      // Destroy session for security (user will need to log back in)
      req.session.destroy((err: any) => {
        if (err) {
          console.error("Session destroy error:", err);
        }
        res.clearCookie('connect.sid');
        res.json({
          message: "Password changed successfully. Please log in again with your new password.",
          requiresReauth: true
        });
      });
    } catch (error) {
      console.error("Change password error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Could not log out" });
      }
      res.clearCookie('connect.sid');
      res.json({ message: "Logout successful" });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId || (req.session as any)?.user?.id;
      if (!userId) {
        return res.status(401).json({ message: "Not authenticated" });
      }

      const user = await storage.getUser(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      res.json({
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          username: user.username,
          balance: user.balance,
          country: user.country,
          phoneNumber: user.phoneNumber
        }
      });
    } catch (error) {
      console.error("Auth check error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Balance management endpoints
  app.get("/api/user/balance", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) {
        return res.status(401).json({ message: "Not authenticated" });
      }

      const balance = await storage.getUserBalance(userId);
      res.json({ balance });
    } catch (error) {
      console.error("Get balance error:", error);
      // Return fallback balance for testing during database migration
      if ((req.session as any)?.userId === 1) {
        res.json({ balance: '100000' });
      } else {
        res.status(500).json({ message: "Failed to fetch balance" });
      }
    }
  });

  // NOTE: the old public POST /api/user/balance/update route was removed —
  // it let any logged-in user credit themselves arbitrary amounts. All balance
  // mutations now go through purpose-specific routes (deposit, withdraw,
  // bet placement, settlement) that call storage.updateUserBalance internally.

  // Statement: full money-movement log for the authenticated user
  app.get("/api/user/transactions", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) {
        return res.status(401).json({ message: "Not authenticated" });
      }

      const { filter = 'all', range = 'all' } = req.query as Record<string, string>;
      const limit = Math.min(parseInt(req.query.limit as string) || 200, 500);
      let transactions = await storage.getBalanceTransactions(userId, limit);

      if (filter !== 'all') {
        transactions = transactions.filter(t => t.type === filter);
      }

      if (range !== 'all') {
        const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
        const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
        transactions = transactions.filter(t => t.createdAt && new Date(t.createdAt).getTime() >= cutoff);
      }

      res.json({
        transactions: transactions.map(t => ({
          id: t.id,
          type: t.type,
          amount: t.amount,
          description: t.description || `${t.type.charAt(0).toUpperCase() + t.type.slice(1)} transaction`,
          date: t.createdAt,
          status: 'completed',
          balance: t.balanceAfter
        }))
      });
    } catch (error) {
      console.error("Get transactions error:", error);
      res.status(500).json({ message: "Failed to fetch transactions" });
    }
  });

  // ---- Deposits ------------------------------------------------------------
  // The old self-service instant-credit /api/user/deposit is GONE. Money now
  // enters only via (a) a mobile money request -> confirm flow, or (b) a
  // teller-issued one-time voucher code. Server-side limits per currency:
  const DEPOSIT_LIMITS: Record<string, { min: number; max: number }> = {
    UGX: { min: 500, max: 5_000_000 },
    SSP: { min: 100, max: 5_000_000 },
  };
  const WITHDRAW_LIMITS: Record<string, { min: number; max: number }> = {
    UGX: { min: 10_000, max: 7_000_000 },
    SSP: { min: 100, max: 5_000_000 },
  };
  const currencyForCountry = (country?: string | null) =>
    (country || '').toLowerCase() === 'uganda' ? 'UGX' : 'SSP';

  const parseMoney = (value: unknown): number | null => {
    const n = parseFloat(String(value).replace(/,/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  };

  // Step 1: request a mobile money deposit (validates limits, creates a
  // pending request against the user's registered number — no credit yet).
  app.post("/api/user/deposit/mobile-money", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ message: "Not authenticated" });
      if (!user.phoneNumber) {
        return res.status(400).json({ message: "No registered mobile money number on this account" });
      }

      const currency = currencyForCountry(user.country);
      const limits = DEPOSIT_LIMITS[currency];
      const numAmount = parseMoney(req.body?.amount);
      if (numAmount == null) {
        return res.status(400).json({ message: "Invalid deposit amount" });
      }
      if (numAmount < limits.min || numAmount > limits.max) {
        return res.status(400).json({
          message: `Deposit must be between ${currency} ${limits.min.toLocaleString()} and ${currency} ${limits.max.toLocaleString()}`
        });
      }

      // Real MTN Collections when configured: the customer approves the
      // payment on their phone and MTN checks the wallet balance (including
      // MTN's fee) at approval time. The reference is stored atomically with
      // the row so it is provider-owned from birth (simulated confirm is
      // locked out) and the polling job can reconcile it even if we crash.
      const useProvider = isMomoCollectionConfigured();
      const referenceId = useProvider ? newReferenceId() : undefined;

      const deposit = await storage.createMobileMoneyDeposit(
        userId, user.phoneNumber, numAmount.toFixed(2), currency, referenceId
      );

      if (useProvider) {
        try {
          await requestToPay(numAmount.toFixed(2), currency, user.phoneNumber, referenceId!);
        } catch (err) {
          if (err instanceof MomoAmbiguousError) {
            // MTN may have received it — leave pending; poller reconciles
            console.error(`MoMo request-to-pay ambiguous for deposit ${deposit.id}:`, err);
          } else {
            console.error(`MoMo request-to-pay rejected for deposit ${deposit.id}:`, err);
            await storage.settleProviderDeposit(deposit.id, 'failed');
            return res.status(502).json({
              message: "The mobile money provider could not start the deposit. Please try again."
            });
          }
        }
      }

      res.json({
        depositId: deposit.id,
        status: deposit.status,
        amount: deposit.amount,
        currency,
        phoneNumber: deposit.phoneNumber,
        settlement: useProvider ? 'provider' : 'simulated',
        message: "Deposit request created. Approve the prompt on your phone to complete it."
      });
    } catch (error) {
      console.error("Mobile money deposit request error:", error);
      res.status(500).json({ message: "Deposit request failed" });
    }
  });

  // Step 2: confirm the pending request. SIMULATED telco confirmation — when a
  // real telco/merchant API is connected, its webhook replaces this endpoint.
  // Only the owner of a pending request can confirm it, exactly once.
  // SECURITY: because a self-callable confirm would let users invent money,
  // this simulated endpoint is DISABLED in production. In production the
  // request stays pending until a real provider webhook credits it (see the
  // "real mobile money settlement" follow-up task).
  app.post("/api/user/deposit/mobile-money/confirm", async (req, res) => {
    try {
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({
          message: "Your deposit request was received and is awaiting confirmation from your mobile money provider."
        });
      }
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const depositId = parseInt(String(req.body?.depositId), 10);
      if (!Number.isInteger(depositId)) {
        return res.status(400).json({ message: "Invalid deposit reference" });
      }

      const { deposit, newBalance } = await storage.confirmMobileMoneyDeposit(userId, depositId);
      res.json({
        message: "Deposit confirmed",
        status: deposit.status,
        amount: deposit.amount,
        newBalance
      });
    } catch (error: any) {
      if (error?.message === 'DEPOSIT_NOT_FOUND') {
        return res.status(404).json({ message: "Deposit request not found" });
      }
      if (error?.message === 'DEPOSIT_NOT_PENDING') {
        return res.status(409).json({ message: "This deposit was already processed" });
      }
      if (error?.message === 'PROVIDER_OWNED') {
        return res.status(409).json({ message: "This deposit is being confirmed by your mobile money provider" });
      }
      console.error("Mobile money deposit confirm error:", error);
      res.status(500).json({ message: "Deposit confirmation failed" });
    }
  });

  // Status polling for provider-backed deposits: the client checks this
  // while the customer approves the payment on their phone.
  app.get("/api/user/deposit/mobile-money/:id/status", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const depositId = parseInt(String(req.params.id), 10);
      if (!Number.isInteger(depositId)) return res.status(400).json({ message: "Invalid deposit reference" });

      const deposit = await storage.getMobileMoneyDeposit(userId, depositId);
      if (!deposit) return res.status(404).json({ message: "Deposit request not found" });

      const user = await storage.getUser(userId);
      res.json({ status: deposit.status, amount: deposit.amount, newBalance: user?.balance });
    } catch (error) {
      console.error("Deposit status error:", error);
      res.status(500).json({ message: "Could not check deposit status" });
    }
  });

  // Redeem a teller-issued voucher code (Code Deposit tab). Single-use,
  // tied to the account it was issued for.
  app.post("/api/user/deposit/voucher", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const code = String(req.body?.code || '').trim().toUpperCase();
      if (!code || code.length < 6) {
        return res.status(400).json({ message: "Enter a valid voucher code" });
      }

      const { voucher, newBalance } = await storage.redeemDepositVoucher(userId, code);
      res.json({
        message: "Voucher redeemed",
        amount: voucher.amount,
        currency: voucher.currency,
        newBalance
      });
    } catch (error: any) {
      const msg = error?.message;
      if (msg === 'VOUCHER_NOT_FOUND' || msg === 'VOUCHER_WRONG_ACCOUNT') {
        // Same message for both: don't leak that a code exists for another account
        return res.status(404).json({ message: "This code is not valid for your account. Check it and try again." });
      }
      if (msg === 'VOUCHER_ALREADY_USED') {
        return res.status(409).json({ message: "This code has already been used." });
      }
      if (msg === 'VOUCHER_NOT_ACTIVE') {
        return res.status(409).json({ message: "This code is no longer valid." });
      }
      console.error("Voucher redeem error:", error);
      res.status(500).json({ message: "Could not redeem the code. Please try again." });
    }
  });

  // Teller-only: issue a one-time voucher code for a customer account.
  // Protected — requires a logged-in user with the 'teller' or 'admin' role.
  app.post("/api/teller/vouchers", async (req, res) => {
    try {
      const sessionUserId = (req.session as any)?.userId;
      if (!sessionUserId) return res.status(401).json({ message: "Not authenticated" });
      const teller = await storage.getUser(sessionUserId);
      if (!teller || (teller.role !== 'teller' && teller.role !== 'admin')) {
        return res.status(403).json({ message: "Not authorized" });
      }

      const accountId = parseInt(String(req.body?.accountId), 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid account ID" });
      }
      const customer = await storage.getUser(accountId);
      if (!customer) return res.status(404).json({ message: "Account not found" });

      const currency = currencyForCountry(customer.country);
      const limits = DEPOSIT_LIMITS[currency];
      const numAmount = parseMoney(req.body?.amount);
      if (numAmount == null || numAmount < limits.min || numAmount > limits.max) {
        return res.status(400).json({
          message: `Amount must be between ${currency} ${limits.min.toLocaleString()} and ${currency} ${limits.max.toLocaleString()}`
        });
      }

      const voucher = await storage.issueDepositVoucher(
        sessionUserId, accountId, numAmount.toFixed(2), currency
      );
      res.json({
        code: voucher.code,
        accountId: voucher.userId,
        amount: voucher.amount,
        currency: voucher.currency,
        issuedAt: voucher.issuedAt
      });
    } catch (error) {
      console.error("Voucher issue error:", error);
      res.status(500).json({ message: "Could not issue voucher" });
    }
  });


  // Get user bets endpoint (first-registered route wins in Express — keep in
  // sync with the duplicate below; both serve the detailed merged shape)
  app.get("/api/user/bets", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const status = req.query.status as string;
      const bets = await storage.getUserBetsDetailed(userId, status);
      res.json(bets);
    } catch (error) {
      console.error("Error fetching user bets:", error);
      res.status(500).json({ error: "Failed to fetch bets" });
    }
  });

  // Bet placement: validates odds against the latest odds snapshot (when the
  // selection carries an externalEventId), runs the money movement in a DB
  // transaction, records the bet as accepted/rejected, and returns the status
  // synchronously. Every outcome is written to bet_status_history.
  const ODDS_MAX_AGE_MS = 5 * 60 * 1000; // snapshot considered current within 5 min
  const ODDS_TOLERANCE = 0.05; // reject if price moved more than 5%

  // Server-authoritative ACCA win bonus quote for the betslip preview. The
  // client displays this verbatim; it never computes the bonus itself.
  app.post("/api/user/bets/bonus-quote", async (req: any, res) => {
    try {
      const { selections, stake } = req.body || {};
      if (!Array.isArray(selections) || selections.length === 0) {
        return res.json({ qualifyingLegCount: 0, bonusPercent: 0, bonusAmount: "0.00" });
      }
      // Currency/country is derived server-side from the logged-in account —
      // the request body cannot pick a different country's tier table.
      let currency = 'SSP';
      const sessionUserId = req.session?.user?.id;
      if (sessionUserId) {
        const user = await storage.getUser(sessionUserId);
        currency = user?.country === 'Uganda' ? 'UGX' : 'SSP';
      } else if (req.body?.currency === 'UGX') {
        currency = 'UGX'; // logged-out preview only; placement re-derives
      }
      const quote = await winBonusService.quote(
        selections,
        parseFloat(stake) || 0,
        currency
      );
      res.json(quote);
    } catch (error) {
      console.error("Bonus quote error:", error);
      res.status(500).json({ message: "Failed to compute bonus" });
    }
  });

  app.post("/api/user/bets/place", isAuthenticated, async (req: any, res) => {
    const userId = req.session.user.id;
    const betData = req.body;
    try {
      // Validate required fields
      if (!betData?.betType || !Array.isArray(betData.selections) || betData.selections.length === 0 || !betData.totalStake || !betData.potentialReturn) {
        return res.status(400).json({ message: "Missing required bet data" });
      }

      // Validate stake is positive
      const stake = parseFloat(betData.totalStake);
      if (isNaN(stake) || stake <= 0) {
        return res.status(400).json({ message: "Invalid stake amount" });
      }

      // BUSINESS RULE: at most ONE selection per event in a single bet.
      // Enforced client-side too; this is the authoritative check, using the
      // exact same shared identity rule as the client.
      const normalizedSelections = betData.selections.map((s: any) => ({
        eventName: String(s.eventName || ''),
        externalEventId: s.externalEventId ? String(s.externalEventId) : undefined,
      }));
      if (hasDuplicateEventSelections(normalizedSelections)) {
        return res.status(400).json({
          message: "Invalid bet: only one selection per match is allowed",
        });
      }

      // FAIL CLOSED: every sports selection must reference a provider event
      // (externalEventId) backed by a server-side snapshot from a fresh feed.
      // The snapshot price is CANONICAL — client odds only detect drift.
      for (const selection of betData.selections) {
        const result = await validateSportsSelection(selection);
        if (!result.ok) {
          if (result.status === 409) {
            const reason = `Odds changed: submitted ${selection.odds}, current ${result.currentOdds?.price} (${selection.selection})`;
            const rejected = await storage.recordRejectedBet(userId, betData, reason);
            return res.status(409).json({
              status: 'rejected',
              message: result.message,
              bet: rejected,
              currentOdds: result.currentOdds,
            });
          }
          return res.status(result.status).json({ message: result.message });
        }
        // Within tolerance: the snapshot price is canonical for payout math
        selection.odds = result.canonicalOdds.toFixed(2);
        // Market name is server-authoritative (settlement parses lines from it)
        if (result.marketName) selection.marketName = result.marketName;
        // Snapshot the human-readable description NOW, from the canonical
        // market data — historical bets must never be re-described from
        // whatever the provider calls this market later.
        selection.displayText = describeSelection(selection).displayText;
      }

      // Currency derived from the account, never from the request body
      const bettingUser = await storage.getUser(userId);
      betData.currency = bettingUser?.country === 'Uganda' ? 'UGX' : 'SSP';

      // Server-computed potential return — never trust the client's figure.
      // Integer-cent math, same model as the bonus, to avoid float drift.
      const totalOdds = betData.selections.reduce(
        (acc: number, s: any) => acc * parseFloat(s.odds), 1
      );
      const stakeCents = Math.round(stake * 100);
      betData.potentialReturn = (Math.round(stakeCents * totalOdds) / 100).toFixed(2);

      // Server-computed ACCA win bonus (accumulators only)
      if (betData.betType === 'accumulator') {
        const bonus = await winBonusService.quote(betData.selections, stake, betData.currency);
        betData.bonusPercent = bonus.bonusPercent.toFixed(2);
        betData.bonusAmount = bonus.bonusAmount;
      } else {
        betData.bonusPercent = "0.00";
        betData.bonusAmount = "0.00";
      }

      const result = await storage.placeBet(userId, betData);

      res.json({
        status: 'accepted',
        message: "Bet placed successfully",
        bet: result.bet,
        newBalance: result.newBalance
      });
    } catch (error) {
      console.error("Place bet error:", error);
      if (error instanceof Error && error.message === "Insufficient balance") {
        try {
          await storage.recordRejectedBet(userId, betData, 'Insufficient balance');
        } catch { /* audit best-effort */ }
        return res.status(400).json({ status: 'rejected', message: "Insufficient balance" });
      }
      res.status(500).json({ status: 'failed', message: "Failed to place bet" });
    }
  });

  app.get("/api/odds/basketball/leagues", async (req, res) => {
    try {
      const leagues = await oddsApiService.getBasketballLeagues();
      res.json(leagues);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch basketball leagues" });
    }
  });

  // Betting markets endpoints
  app.get("/api/betting-markets/:eventId", async (req, res) => {
    try {
      const eventId = parseInt(req.params.eventId);
      if (isNaN(eventId)) {
        return res.status(400).json({ message: "Invalid event ID" });
      }
      const markets = await storage.getBettingMarkets(eventId);
      res.json(markets);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch betting markets" });
    }
  });

  // Betslip endpoints
  app.get("/api/betslip/:userId", async (req, res) => {
    try {
      const userId = parseInt(req.params.userId);
      if (isNaN(userId)) {
        return res.status(400).json({ message: "Invalid user ID" });
      }
      const items = await storage.getBetslipItems(userId);
      res.json(items);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch betslip items" });
    }
  });

  // ---------------------------------------------------------------------
  // Withdrawals: two flows, both hold the money at request time.
  //  A) Shop:  password -> 6-digit code (SMS, simulated in dev) -> teller
  //     redeems at the counter. Unused codes expire after 5 minutes and the
  //     money is returned automatically by the withdrawal expiry job.
  //  B) Mobile money: password -> pending disbursement -> (simulated) telco
  //     confirmation completes or fails; failure returns the money.
  // ---------------------------------------------------------------------

  // Shared validation for both withdrawal flows
  const validateWithdrawRequest = async (req: any, res: any): Promise<{ user: any; currency: string; numAmount: number } | null> => {
    const userId = (req.session as any)?.userId;
    if (!userId) { res.status(401).json({ message: "Not authenticated" }); return null; }

    const user = await storage.getUser(userId);
    if (!user) { res.status(401).json({ message: "Not authenticated" }); return null; }
    if (!user.phoneNumber) {
      res.status(400).json({ message: "No registered mobile money number on this account" });
      return null;
    }

    // Password re-confirmation is required for money-out actions
    const password = String(req.body?.password ?? '');
    if (!password || password !== user.password) {
      res.status(403).json({ message: "Incorrect password" });
      return null;
    }

    const currency = currencyForCountry(user.country);
    const limits = WITHDRAW_LIMITS[currency];
    const numAmount = parseMoney(req.body?.amount);
    if (numAmount == null) {
      res.status(400).json({ message: "Invalid withdrawal amount" });
      return null;
    }
    if (numAmount < limits.min || numAmount > limits.max) {
      res.status(400).json({
        message: `Withdrawal must be between ${currency} ${limits.min.toLocaleString()} and ${currency} ${limits.max.toLocaleString()}`
      });
      return null;
    }
    return { user, currency, numAmount };
  };

  // A) Shop withdrawal request: hold money + generate the SMS code.
  // The code is NEVER returned in the response; SMS delivery is simulated in
  // development (logged server-side) until a real SMS gateway is connected.
  // Which withdrawal methods are currently operational. SMS delivery and
  // telco disbursement are simulated (dev-only) until real providers are
  // connected, so in production neither method is offered — the UI hides
  // them instead of letting customers hit a dead end.
  app.get("/api/user/withdraw/availability", (_req, res) => {
    const isProdEnv = process.env.NODE_ENV === 'production';
    res.json({
      shop: !isProdEnv, // real SMS delivery pending (separate task)
      // Mobile money is live once MTN MoMo credentials are configured;
      // in development the simulated flow also works without them.
      mobileMoney: !isProdEnv || isMomoConfigured(),
    });
  });

  app.post("/api/user/withdraw/shop", async (req, res) => {
    try {
      // SMS delivery is simulated (dev-only server log) until a real gateway
      // is connected. Block BEFORE any money is held in production — holding
      // funds while never delivering the code would strand customers' money.
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({
          message: "Shop withdrawals are almost ready — SMS delivery is being set up. Please check back soon."
        });
      }
      const v = await validateWithdrawRequest(req, res);
      if (!v) return;
      const { user, currency, numAmount } = v;

      // Dev/test hook: allow a short expiry for automated expiry testing
      let expiresInMs = 5 * 60 * 1000;
      if (process.env.NODE_ENV !== 'production' && req.body?.testExpiresInMs) {
        const t = parseInt(String(req.body.testExpiresInMs), 10);
        if (Number.isInteger(t) && t > 0) expiresInMs = t;
      }

      const { withdrawal, code, newBalance } = await storage.requestShopWithdrawal(
        user.id, numAmount.toFixed(2), currency, user.phoneNumber, expiresInMs
      );

      // Simulated SMS delivery: server log only, never in the API response.
      // TODO: replace with a real SMS gateway (MTN/Digitel/Zain routes).
      if (process.env.NODE_ENV !== 'production') {
        // Dev-only simulated SMS sink: written to an ephemeral local file,
        // never to shared console/workflow logs, and never in production.
        const { appendFile } = await import('fs/promises');
        await appendFile('/tmp/simulated-sms.log',
          `${new Date().toISOString()} to ${user.phoneNumber}: Your betKebir withdrawal code is ${code}. It expires in 5 minutes.\n`
        ).catch(() => {});
      }

      res.json({
        message: "Withdrawal code sent by SMS to your registered number",
        withdrawalId: withdrawal.id,
        amount: withdrawal.amount,
        currency,
        expiresAt: withdrawal.otpExpiresAt,
        newBalance,
      });
    } catch (error: any) {
      if (error?.message === 'Insufficient balance') {
        return res.status(400).json({ message: "Insufficient balance" });
      }
      console.error("Shop withdrawal error:", error);
      res.status(500).json({ message: "Withdrawal request failed" });
    }
  });

  // B) Mobile money withdrawal request: hold money, mark pending.
  app.post("/api/user/withdraw/mobile-money", async (req, res) => {
    try {
      const momoReady = isMomoConfigured();
      // Without a real disbursement provider, block BEFORE any money is held
      // in production — holds that can never settle strand customer funds.
      // In development, the simulated confirm flow still works.
      if (process.env.NODE_ENV === 'production' && !momoReady) {
        return res.status(503).json({
          message: "Mobile money payouts are not yet enabled. Please use shop withdrawal."
        });
      }
      const v = await validateWithdrawRequest(req, res);
      if (!v) return;
      const { user, currency, numAmount } = v;

      // Only MTN has a real payout path; other networks stay dev-simulated
      const network = ['MTN', 'Digitel', 'Zain'].includes(String(req.body?.network))
        ? String(req.body.network) : 'MTN';
      const useProvider = momoReady && network === 'MTN';
      if (process.env.NODE_ENV === 'production' && !useProvider) {
        return res.status(503).json({
          message: "Only MTN mobile money payouts are available right now."
        });
      }

      // For provider payouts the reference is stored ATOMICALLY with the
      // hold, so the row is provider-owned from birth (no simulated-confirm
      // race) and the polling job can reconcile it even if we die mid-call.
      const referenceId = useProvider ? newReferenceId() : undefined;
      const { withdrawal, newBalance } = await storage.requestMobileMoneyWithdrawal(
        user.id, numAmount.toFixed(2), currency, user.phoneNumber, network, referenceId
      );

      if (useProvider) {
        try {
          await disburse(numAmount.toFixed(2), currency, user.phoneNumber, referenceId!);
        } catch (err) {
          if (err instanceof MomoAmbiguousError) {
            // MTN may have received the transfer — do NOT reverse. The row
            // stays pending; the polling job reconciles by reference, and
            // the 15-minute needs_review net returns the money if MTN
            // never saw it.
            console.error(`MoMo disburse ambiguous for withdrawal ${withdrawal.id}:`, err);
          } else {
            // Definitive rejection (or failure before anything was sent):
            // return the money immediately
            console.error(`MoMo disburse rejected for withdrawal ${withdrawal.id}:`, err);
            await storage.settleProviderWithdrawal(withdrawal.id, 'failed');
            return res.status(502).json({
              message: "The mobile money provider could not accept the payout. Your money was not taken — please try again."
            });
          }
        }
      }

      res.json({
        message: "Withdrawal is being sent to your mobile money wallet",
        withdrawalId: withdrawal.id,
        amount: withdrawal.amount,
        currency,
        newBalance,
        settlement: useProvider ? 'provider' : 'simulated',
      });
    } catch (error: any) {
      if (error?.message === 'Insufficient balance') {
        return res.status(400).json({ message: "Insufficient balance" });
      }
      console.error("Mobile money withdrawal error:", error);
      res.status(500).json({ message: "Withdrawal request failed" });
    }
  });

  // Simulated telco settlement — DEV ONLY, and only for withdrawals that are
  // not provider-backed (real MTN MoMo rows are settled by the polling job).
  app.post("/api/user/withdraw/mobile-money/confirm", async (req, res) => {
    try {
      if (process.env.NODE_ENV === 'production') {
        return res.status(503).json({
          message: "Mobile money payouts are settled automatically."
        });
      }
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const withdrawalId = parseInt(String(req.body?.withdrawalId), 10);
      if (!Number.isInteger(withdrawalId)) {
        return res.status(400).json({ message: "Invalid withdrawal" });
      }
      // Optional dev hook to simulate a failed payout
      const success = req.body?.simulateFailure ? false : true;

      const { withdrawal, newBalance } = await storage.settleMobileMoneyWithdrawal(userId, withdrawalId, success);
      res.json({
        status: withdrawal.status,
        newBalance,
        message: withdrawal.status === 'completed'
          ? "Money sent to your mobile money wallet"
          : "Payout failed — the money has been returned to your balance",
      });
    } catch (error: any) {
      if (error?.message === 'WITHDRAWAL_NOT_FOUND') return res.status(404).json({ message: "Withdrawal not found" });
      if (error?.message === 'WITHDRAWAL_NOT_PENDING') return res.status(409).json({ message: "Withdrawal already settled" });
      if (error?.message === 'PROVIDER_OWNED') return res.status(409).json({ message: "This payout is being settled by the provider" });
      console.error("Mobile money settle error:", error);
      res.status(500).json({ message: "Could not settle withdrawal" });
    }
  });

  // Customer's own withdrawal history (drives the Payment area + countdown)
  app.get("/api/user/withdrawals", async (req, res) => {
    try {
      const userId = (req.session as any)?.userId;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });
      const list = await storage.getUserWithdrawals(userId);
      // Never expose the code hash
      res.json(list.map(w => ({
        id: w.id,
        method: w.method,
        amount: w.amount,
        currency: w.currency,
        status: w.status,
        phoneNumber: w.phoneNumber,
        network: w.network,
        expiresAt: w.otpExpiresAt,
        createdAt: w.createdAt,
      })));
    } catch (error) {
      console.error("Withdrawals list error:", error);
      res.status(500).json({ message: "Could not load withdrawals" });
    }
  });

  // Teller redemption of a shop withdrawal code. Rate-limited per teller
  // (in-memory) so 6-digit codes can't be brute-forced. No UI yet — used by
  // the future teller screen.
  const redeemAttempts = new Map<number, { count: number; lockedUntil: number }>();
  const REDEEM_MAX_FAILURES = 5;
  const REDEEM_LOCKOUT_MS = 10 * 60 * 1000;

  app.post("/api/teller/withdrawals/redeem", async (req, res) => {
    try {
      const sessionUserId = (req.session as any)?.userId;
      if (!sessionUserId) return res.status(401).json({ message: "Not authenticated" });
      const teller = await storage.getUser(sessionUserId);
      if (!teller || (teller.role !== 'teller' && teller.role !== 'admin')) {
        return res.status(403).json({ message: "Not authorized" });
      }

      const now = Date.now();
      const attempts = redeemAttempts.get(sessionUserId);
      if (attempts && attempts.lockedUntil > now) {
        return res.status(429).json({ message: "Too many wrong codes. Try again later." });
      }

      const code = String(req.body?.code ?? '').replace(/\D/g, '');
      if (code.length !== 6) {
        return res.status(400).json({ message: "Enter the 6-digit code" });
      }

      try {
        const { withdrawal } = await storage.redeemShopWithdrawal(sessionUserId, code);
        redeemAttempts.delete(sessionUserId);
        return res.json({
          message: "Code redeemed — pay out the cash",
          amount: withdrawal.amount,
          currency: withdrawal.currency,
          accountId: withdrawal.userId,
          redeemedAt: withdrawal.redeemedAt,
        });
      } catch (err: any) {
        // Count failures toward the lockout
        const a = redeemAttempts.get(sessionUserId) || { count: 0, lockedUntil: 0 };
        a.count += 1;
        if (a.count >= REDEEM_MAX_FAILURES) {
          a.lockedUntil = now + REDEEM_LOCKOUT_MS;
          a.count = 0;
        }
        redeemAttempts.set(sessionUserId, a);

        if (err?.message === 'CODE_ALREADY_USED') return res.status(409).json({ message: "This code was already used" });
        if (err?.message === 'CODE_EXPIRED' || err?.message === 'CODE_NOT_ACTIVE') {
          return res.status(410).json({ message: "This code has expired. The money was returned to the customer's balance." });
        }
        if (err?.message === 'CODE_NOT_FOUND') return res.status(404).json({ message: "Code not recognized" });
        throw err;
      }
    } catch (error) {
      console.error("Redeem withdrawal error:", error);
      res.status(500).json({ message: "Could not redeem code" });
    }
  });

  // Reverse a completed shop withdrawal when cash could NOT actually be paid
  // out (till empty, teller error, customer left). Tellers may reverse only
  // their own redemptions within 30 minutes; admins may reverse any. The
  // money goes back to the customer exactly once, with a statement entry.
  app.post("/api/teller/withdrawals/:id/reverse", async (req, res) => {
    try {
      const sessionUserId = (req.session as any)?.userId;
      if (!sessionUserId) return res.status(401).json({ message: "Not authenticated" });
      const teller = await storage.getUser(sessionUserId);
      if (!teller || (teller.role !== 'teller' && teller.role !== 'admin')) {
        return res.status(403).json({ message: "Not authorized" });
      }

      const withdrawalId = parseInt(String(req.params.id), 10);
      if (!Number.isInteger(withdrawalId)) {
        return res.status(400).json({ message: "Invalid withdrawal" });
      }
      const reason = String(req.body?.reason || '').trim().slice(0, 200) || 'cash not paid out';

      const { withdrawal } = await storage.reverseShopWithdrawal(
        sessionUserId, teller.role === 'admin', withdrawalId, reason
      );
      res.json({
        message: "Withdrawal reversed — the money is back in the customer's balance",
        withdrawalId: withdrawal.id,
        amount: withdrawal.amount,
        currency: withdrawal.currency,
      });
    } catch (error: any) {
      if (error?.message === 'WITHDRAWAL_NOT_FOUND') return res.status(404).json({ message: "Withdrawal not found" });
      if (error?.message === 'ALREADY_REVERSED') return res.status(409).json({ message: "Already reversed" });
      if (error?.message === 'NOT_COMPLETED') return res.status(409).json({ message: "Only completed shop withdrawals can be reversed" });
      if (error?.message === 'NOT_YOUR_REDEMPTION') return res.status(403).json({ message: "You can only reverse withdrawals you redeemed" });
      if (error?.message === 'REVERSAL_WINDOW_CLOSED') return res.status(403).json({ message: "Reversal window closed — ask an admin" });
      console.error("Reverse withdrawal error:", error);
      res.status(500).json({ message: "Could not reverse withdrawal" });
    }
  });

  app.post("/api/betslip", async (req, res) => {
    try {
      const validation = insertBetslipItemSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({
          message: "Invalid betslip item data",
          errors: validation.error.errors
        });
      }

      const item = await storage.addToBetslip(validation.data);
      res.json(item);
    } catch (error) {
      res.status(500).json({ message: "Failed to add item to betslip" });
    }
  });

  app.delete("/api/betslip/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid betslip item ID" });
      }
      await storage.removeFromBetslip(id);
      res.json({ message: "Item removed from betslip" });
    } catch (error) {
      res.status(500).json({ message: "Failed to remove item from betslip" });
    }
  });

  // Casino games endpoints
  app.get("/api/casino-games", async (req, res) => {
    try {
      const games = await storage.getCasinoGames();
      res.json(games);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch casino games" });
    }
  });

  app.get("/api/casino-games/:category", async (req, res) => {
    try {
      const { category } = req.params;
      const games = await storage.getCasinoGamesByCategory(category);
      res.json(games);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch casino games by category" });
    }
  });

  // User bets endpoints
  app.get("/api/user-bets/:userId", async (req, res) => {
    const { userId } = req.params;
    try {
      const bets = await storage.getUserBets(parseInt(userId));
      res.json(bets);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch user bets" });
    }
  });

  app.post("/api/user-bets", async (req, res) => {
    try {
      const validatedBet = insertUserBetSchema.parse(req.body);
      const bet = await storage.createUserBet(validatedBet);
      res.status(201).json(bet);
    } catch (error) {
      res.status(400).json({ message: "Invalid bet data" });
    }
  });

  app.put("/api/user-bets/:betId/status", async (req, res) => {
    const { betId } = req.params;
    const { status } = req.body;
    try {
      await storage.updateBetStatus(parseInt(betId), status);
      res.json({ message: "Bet status updated" });
    } catch (error) {
      res.status(500).json({ message: "Failed to update bet status" });
    }
  });

  // Create sample bets for demonstration
  app.post("/api/create-sample-bets/:userId", async (req, res) => {
    try {
      const userId = parseInt(req.params.userId);

      const sampleBets = [
        {
          userId,
          betType: 'single' as const,
          selections: JSON.stringify([{
            eventName: 'Manchester United vs Liverpool',
            selection: 'Manchester United Win',
            odds: '2.10'
          }]),
          totalStake: '50.00',
          potentialReturn: '105.00',
          status: 'pending' as const,
          currency: 'SSP',
          placedAt: new Date()
        },
        {
          userId,
          betType: 'accumulator' as const,
          selections: JSON.stringify([
            {
              eventName: 'Arsenal vs Chelsea',
              selection: 'Arsenal Win',
              odds: '1.80'
            },
            {
              eventName: 'Barcelona vs Real Madrid',
              selection: 'Over 2.5 Goals',
              odds: '1.65'
            }
          ]),
          totalStake: '25.00',
          potentialReturn: '74.25',
          status: 'won' as const,
          currency: 'SSP',
          placedAt: new Date(Date.now() - 86400000),
          settledAt: new Date(Date.now() - 3600000)
        },
        {
          userId,
          betType: 'single' as const,
          selections: JSON.stringify([{
            eventName: 'Brazil vs Argentina',
            selection: 'Brazil Win',
            odds: '2.40'
          }]),
          totalStake: '30.00',
          potentialReturn: '72.00',
          status: 'lost' as const,
          currency: 'SSP',
          placedAt: new Date(Date.now() - 172800000),
          settledAt: new Date(Date.now() - 86400000)
        },
        {
          userId,
          betType: 'single' as const,
          selections: JSON.stringify([{
            eventName: 'Lakers vs Warriors',
            selection: 'Lakers +5.5',
            odds: '1.90'
          }]),
          totalStake: '40.00',
          potentialReturn: '76.00',
          status: 'pending' as const,
          currency: 'SSP',
          placedAt: new Date(Date.now() - 7200000)
        }
      ];

      const createdBets = [];
      for (const bet of sampleBets) {
        const createdBet = await storage.createUserBet(bet);
        createdBets.push(createdBet);
      }

      res.json({ message: "Sample bets created successfully", bets: createdBets });
    } catch (error) {
      console.error("Error creating sample bets:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Spribe Aviator endpoints
  app.post("/api/spribe/token", async (req, res) => {
    try {
      // For demo purposes, create a mock user session
      const userId = 1;
      const mockUser = await storage.getUser(userId);

      if (!mockUser) {
        // Create demo user if not exists
        await storage.createUser({
          firstName: "Demo",
          lastName: "User",
          password: "demo_pass",
          phoneNumber: "+256701234567",
          country: "Uganda"
        });
      }

      const tokenData = await spribeService.generateGameToken(userId);
      res.json(tokenData);
    } catch (error) {
      console.error("Error generating Spribe token:", error);
      res.status(500).json({ message: "Failed to generate game token" });
    }
  });

  // Spribe callback endpoints for game integration
  app.post("/api/spribe/balance", async (req, res) => {
    try {
      const { token, session_id } = req.body;

      if (token) {
        const tokenData = spribeService.verifyToken(token);
        const balance = await spribeService.getBalance(tokenData.session_id);
        res.json(balance);
      } else if (session_id) {
        const balance = await spribeService.getBalance(session_id);
        res.json(balance);
      } else {
        res.status(400).json({ error: "Missing token or session_id" });
      }
    } catch (error) {
      console.error("Error getting balance:", error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.post("/api/spribe/bet", async (req, res) => {
    try {
      const { token, session_id, amount, bet_id } = req.body;

      let sessionId = session_id;
      if (token) {
        const tokenData = spribeService.verifyToken(token);
        sessionId = tokenData.session_id;
      }

      const result = await spribeService.placeBet(sessionId, amount, bet_id);
      res.json(result);
    } catch (error) {
      console.error("Error placing bet:", error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.post("/api/spribe/win", async (req, res) => {
    try {
      const { token, session_id, amount, bet_id } = req.body;

      let sessionId = session_id;
      if (token) {
        const tokenData = spribeService.verifyToken(token);
        sessionId = tokenData.session_id;
      }

      const result = await spribeService.payoutWin(sessionId, amount, bet_id);
      res.json(result);
    } catch (error) {
      console.error("Error processing win:", error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Legacy Aviator game endpoints (for fallback)
  app.get("/api/aviator/state", (req, res) => {
    const gameState = aviatorGame.getCurrentGameState();
    const recentResults = aviatorGame.getRecentResults();

    res.json({
      gameState,
      recentResults
    });
  });

  app.post("/api/aviator/bet", (req, res) => {
    const { amount } = req.body;
    const session = req.session as any;

    if (!session.user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    if (!amount || amount <= 0) {
      return res.status(400).json({ message: "Invalid bet amount" });
    }

    const success = aviatorGame.placeBet(session.user.id, amount);

    if (success) {
      res.json({ success: true, message: "Bet placed successfully" });
    } else {
      res.status(400).json({ message: "Unable to place bet" });
    }
  });

  app.post("/api/aviator/cashout", (req, res) => {
    const { betIndex = 0 } = req.body;
    const session = req.session as any;

    if (!session.user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const result = aviatorGame.cashOut(session.user.id, betIndex);

    if (result.success) {
      res.json(result);
    } else {
      res.status(400).json({ message: "Unable to cash out" });
    }
  });

  app.get("/api/aviator/my-bets", (req, res) => {
    const session = req.session as any;

    if (!session.user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const userBets = aviatorGame.getUserBets(session.user.id);
    res.json(userBets);
  });

  const httpServer = createServer(app);

  // WebSocket server for live odds updates (bridges the in-process
  // ingestion pub/sub channel to browsers; clients fall back to polling)
  const oddsWss = new WebSocketServer({ server: httpServer, path: '/ws/odds' });
  const oddsClients = new Set<WebSocket>();

  oddsWss.on('connection', (ws: WebSocket) => {
    oddsClients.add(ws);
    ws.send(JSON.stringify({ type: 'connected' }));
    ws.on('close', () => oddsClients.delete(ws));
    ws.on('error', () => oddsClients.delete(ws));
  });

  // Live updates WebSocket — odds AND score changes from the SportMonks
  // ingestion pipeline. /ws/odds is kept for existing clients (odds only).
  const liveWss = new WebSocketServer({ server: httpServer, path: '/ws/live-updates' });
  const liveClients = new Set<WebSocket>();

  liveWss.on('connection', (ws: WebSocket) => {
    liveClients.add(ws);
    ws.send(JSON.stringify({ type: 'connected' }));
    ws.on('close', () => liveClients.delete(ws));
    ws.on('error', () => liveClients.delete(ws));
  });

  const sendToClients = (clients: Set<WebSocket>, payload: string) => {
    clients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    });
  };

  sportmonkIngestionService.on('oddsUpdate', (update) => {
    const data = JSON.stringify({ type: 'oddsUpdate', data: update });
    sendToClients(oddsClients, data);
    sendToClients(liveClients, data);
  });

  sportmonkIngestionService.on('scoreUpdate', (update) => {
    sendToClients(liveClients, JSON.stringify({ type: 'scoreUpdate', data: update }));
  });

  // Old Odds API ingestion is decommissioned (file kept for rollback):
  // oddsIngestionService.start();
  sportmonkIngestionService.start();

  // WebSocket server for real-time Aviator updates
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/aviator' });

  const connectedClients = new Set<WebSocket>();

  wss.on('connection', (ws: WebSocket) => {
    connectedClients.add(ws);

    // Send current game state immediately
    const gameState = aviatorGame.getCurrentGameState();
    const recentResults = aviatorGame.getRecentResults();

    ws.send(JSON.stringify({
      type: 'gameState',
      data: { gameState, recentResults }
    }));

    ws.on('close', () => {
      connectedClients.delete(ws);
    });

    ws.on('error', (error) => {
      console.error('WebSocket error:', error);
      connectedClients.delete(ws);
    });
  });

  // Broadcast game events to all connected clients
  function broadcast(message: any) {
    const data = JSON.stringify(message);
    connectedClients.forEach(ws => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });
  }

  // Listen to aviator game events
  aviatorGame.on('roundWaiting', (data) => {
    broadcast({ type: 'roundWaiting', data });
  });

  aviatorGame.on('roundStarted', (data) => {
    broadcast({ type: 'roundStarted', data });
  });

  aviatorGame.on('multiplierUpdate', (data) => {
    broadcast({ type: 'multiplierUpdate', data });
  });

  aviatorGame.on('roundCrashed', (data) => {
    broadcast({ type: 'roundCrashed', data });
  });

  aviatorGame.on('betPlaced', (data) => {
    broadcast({ type: 'betPlaced', data });
  });

  aviatorGame.on('betCashedOut', (data) => {
    broadcast({ type: 'betCashedOut', data });
  });

  // Cricket sports endpoint
  app.get("/api/sports/cricket", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Tennis sports endpoint
  app.get("/api/sports/tennis", async (_req, res) => {
    // Legacy Odds-API-backed listing disabled: the provider key is
    // deactivated and its payloads carried ids/odds that placement
    // validation cannot accept. Store-backed endpoints serve all listings.
    res.json([]);
  });

  // Bet tracking endpoints
  app.get("/api/user/bets", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const status = req.query.status as string;
      const bets = await storage.getUserBetsDetailed(userId, status);
      res.json(bets);
    } catch (error) {
      console.error("Error fetching user bets:", error);
      res.status(500).json({ error: "Failed to fetch bets" });
    }
  });

  app.get("/api/user/bets/:betId", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.session.user.id;
      const betId = parseInt(req.params.betId);
      const bets = await storage.getUserBetsDetailed(userId);
      const bet = bets.find(b => b.id === betId);

      if (!bet) {
        return res.status(404).json({ error: "Bet not found" });
      }

      res.json(bet);
    } catch (error) {
      console.error("Error fetching bet details:", error);
      res.status(500).json({ error: "Failed to fetch bet details" });
    }
  });

  // Force settle a match (for testing)
  app.post("/api/admin/settle-match", async (req, res) => {
    try {
      const { eventId, homeScore, awayScore } = req.body;

      if (!eventId || homeScore === undefined || awayScore === undefined) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      // Import settlement job here to avoid circular dependencies
      const { betSettlementJob } = await import('./services/betSettlementJob');
      await betSettlementJob.forceSettleMatch(eventId, homeScore, awayScore);

      res.json({ message: "Match settled successfully" });
    } catch (error) {
      console.error("Error settling match:", error);
      res.status(500).json({ error: "Failed to settle match" });
    }
  });


  return httpServer;
}
