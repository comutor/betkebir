# betKebir

Mobile-first sportsbook built with React, TypeScript, Express, Drizzle ORM, and PostgreSQL. SportMonks supplies fixtures, live scores, and odds. The same Express service serves the API, WebSocket updates, background settlement jobs, and the production frontend bundle.

## Requirements

- Node.js 20
- A PostgreSQL database (Neon is recommended)
- A SportMonks API key

## Local development

1. Install exact dependencies:

   ```bash
   pnpm install --frozen-lockfile
   ```

2. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

3. Fill in `DATABASE_URL`, `SESSION_SECRET`, and `SPORTMONK_API_KEY` in your local `.env`. Never commit that file.

4. Initialize a brand-new empty database:

   ```bash
   pnpm run db:init
   ```

   This command is intentionally conservative:
   - Empty database: creates the schema without seed data
   - Already initialized database: makes no changes
   - Partially populated database: refuses to continue

5. Start development:

   ```bash
   pnpm run dev
   ```

The app is available on port `5000` unless `PORT` is set.

## Validation

```bash
pnpm run check
pnpm test
pnpm run build
```

## Operations documentation

- [Production migration record](docs/PRODUCTION_MIGRATION.md) — the complete August 2026 GitHub, Neon, and Railway migration, including every material failure and fix
- [Sports data integration](docs/SPORTS_DATA.md) — SportMonks ingestion, live updates, failure handling, and current provider limits

## Railway + Neon production setup

### 1. Create production services

1. Create a new **empty** Neon database. Do not copy development users, balances, bets, deposits, or withdrawals.
2. Create a Railway project from this GitHub repository.
3. Keep the GitHub repository private until production checks pass.

### 2. Configure Railway

These settings are versioned in `railway.json`:

```text
Builder: Railpack
Build command: auto-detected by Railpack
Pre-deploy command: pnpm run db:init
Start command: node dist/index.js
Health check path: /api/health
```

Railpack reads `packageManager` and `pnpm-lock.yaml`, installs with the pinned pnpm version and frozen lockfile, then runs `pnpm run build`. Do not add an npm build override or an npm lockfile.

The pre-deploy command initializes the first empty Neon database and becomes a safe no-op after initialization.

Add these private Railway variables:

```text
DATABASE_URL
SESSION_SECRET
SPORTMONK_API_KEY
SITE_URL
NODE_ENV=production
```

- `DATABASE_URL`: Neon connection string. Add it directly in Railway; never put it in GitHub or chat.
- `SESSION_SECRET`: generate a new strong random value specifically for production.
- `SITE_URL`: after Railway creates the public domain, set this to its full `https://...` URL and redeploy.

Optional provider variables are listed in `.env.example`. Leave MoMo variables unset until production merchant credentials and real-money controls are intentionally enabled.

### 3. First launch

1. Deploy once with `DATABASE_URL`, `SESSION_SECRET`, and `SPORTMONK_API_KEY`.
2. Confirm the pre-deploy database initialization succeeds.
3. Generate a Railway public domain.
4. Set `SITE_URL` to that HTTPS domain.
5. Redeploy.

### 4. Production verification

- `GET /api/health` returns `{"status":"ok"}`
- Signup and login work
- Login remains valid after a Railway restart
- Fixtures and odds populate from SportMonks
- Static league images load
- A controlled test bet appears in Neon
- Background settlement, withdrawal-expiry, and configured payment polling jobs start without errors
- Browser and Railway logs do not contain credentials

## Updating production

Run `pnpm install --frozen-lockfile`, `pnpm run check`, `pnpm test`, and `pnpm run build`, then push reviewed changes to the default GitHub branch. Railway builds and deploys that commit automatically. Keep schema changes additive and include their idempotent production migration in `server/migrations.ts`.

If a deployment fails, use Railway's deployment history to roll back to the previous successful commit. Rotate any exposed credential immediately in its provider and update the Railway variable.

## Repository contents

The production repository should contain the application source and maintenance files only:

- `client/`
- `server/`
- `shared/`
- required `scripts/` and `tests/`
- operational documentation in `docs/`
- package manifests and TypeScript/Vite/Tailwind/PostCSS/Drizzle configuration
- `.env.example`, `.gitignore`, and this README

Do not copy Replit workspace state, existing Git history, cookies, test sessions, generated builds, dependency folders, mockup artifacts, agent memory, or unused uploaded media into the production repository.