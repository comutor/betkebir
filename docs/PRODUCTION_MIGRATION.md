# Production Migration Record

This is the complete operational record of the betKebir production migration
performed on August 19–20, 2026. It covers the move to a clean private GitHub
repository, an empty Neon production database, and Railway hosting, including
the failures encountered and how each was resolved.

This document intentionally contains no passwords, API key values, cookie
values, session values, database connection strings, or other credentials.
Secret names are included because operators need to know what to configure;
their values belong only in the relevant provider or Railway secret store.

## 1. Final outcome

| Area | Final state |
|---|---|
| Source repository | Private `comutor/betkebir`, branch `main`, with fresh history |
| Public application | `https://betkebir-production.up.railway.app` |
| Application hosting | Railway, Amsterdam / EU West |
| Production database | New empty Neon PostgreSQL database, Frankfurt |
| Active football provider | SportMonks |
| Package manager | pnpm 10.26.1, pinned in `package.json` |
| Railway builder | Railpack |
| Pre-deploy command | `pnpm run db:init` |
| Start command | `node dist/index.js` |
| Health check | `/api/health` |
| Real-money MoMo | Disabled; no production MoMo variables were added |
| Legacy Odds API | Optional and disabled when no key is configured |

The legacy repository was not copied or force-pushed into the production
repository. Its history contained workspace and session-related material that
did not belong in a release repository. The production repository was instead
created with one clean root and populated through atomic GitHub commits.

The user can delete the legacy GitHub repository. The workspace's `origin` now
points at `https://github.com/comutor/betkebir.git`; Replit and backup remotes
remain unchanged. The local workspace still has its historical commit graph, so
it must never be force-pushed over the clean repository. Use a clean clone that
descends from the production repository for normal future Git pushes.

## 2. Release boundaries and decisions

### 2.1 No development data migration

Production started from a brand-new empty Neon database. The following
development records were deliberately not copied:

- users and login sessions
- wallet balances
- bets and bet selections
- deposits and withdrawals
- payment-provider records
- test or seeded records

The production initializer in `scripts/init-production-db.ts` is intentionally
conservative:

- an empty database receives the production schema without seed data;
- an already initialized database is left unchanged; and
- a partial or unexpectedly populated database causes the initializer to stop
  rather than pretending the database is a clean production target.

### 2.2 Region pairing

Neon Frankfurt and Railway Amsterdam / EU West were selected to keep the
application and database geographically close while remaining reasonably near
East African users.

### 2.3 Production variables

The production service uses these Railway variables:

```text
DATABASE_URL
NODE_ENV=production
SESSION_SECRET
SITE_URL
SPORTMONK_API_KEY
```

`SITE_URL` is the public HTTPS Railway origin shown above.

The following were intentionally not configured:

- `MOMO_*` variables — real-money collection and disbursement remain disabled
  until production merchant credentials, reconciliation, review, and operating
  controls are deliberately enabled.
- `ODDS_API_KEY` — the legacy provider is not part of the active SportMonks
  football pipeline.

### 2.4 Repository exclusions

The clean repository excludes:

- Replit workspace state and agent memory
- cookies and test-session files
- generated builds and dependency directories
- mockup artifacts and unused uploaded media
- local environment files and credentials
- the legacy Git history

Production uses a new session secret and a new database, so development cookies
from the legacy workspace cannot authenticate against production.

## 3. Migration chronology

1. The production boundary was agreed: a private clean repository, empty Neon
   database, Railway hosting, and no live MoMo configuration.
2. The deployable file set was exported to `comutor/betkebir` using GitHub's
   Git data API. The workspace's legacy remote was not pushed.
3. The empty-database initializer and Railway health check were added.
4. Railway's production-only dependency behavior was reproduced locally.
5. Required build and pre-deploy tools were moved into production dependencies.
6. Railway's npm installation failure was isolated and the project was migrated
   to a pinned pnpm toolchain and lockfile.
7. pnpm exposed a Vite/Vitest incompatibility hidden by npm; Vitest was moved to
   the Vite 5-compatible line.
8. Startup was made independent of the unused legacy Odds API key.
9. Railway deployed successfully and the public application, SportMonks data,
   health endpoint, and anonymous auth behavior were checked.
10. `SITE_URL` was set to the public HTTPS origin. A temporary cache-bypass
    variable was removed and a normal cached deployment was verified.
11. Completion review found stale npm instructions and an undeclared direct
    dependency. Both were corrected and the exact clean install sequence was
    rerun.
12. A second review found ignored files that were still tracked in the legacy
    workspace. They were removed from Git tracking while remaining available
    locally; the clean repository was independently audited across its complete
    history.
13. The workspace `origin` was changed to the clean production repository after
    the user decided to delete the legacy repository.

## 4. Detailed incident and resolution log

### 4.1 Legacy history contained release-inappropriate material

**Symptom**

The existing repository history contained cookie/session artifacts and Replit
workspace files. Adding `.gitignore` would not remove material already present
in Git history.

**Cause**

The workspace repository had accumulated local testing and Replit-specific
files before the production migration.

**Resolution**

- A new private repository was created with fresh history.
- Only reviewed production source and maintenance files were written to it.
- The workspace's legacy branch was never pushed to the clean repository.
- The clean repository's full history was recursively audited for cookies,
  sessions, Replit state, agent memory, artifacts, and uploaded media.

**Verification**

The history audit found one clean root and zero forbidden paths in every
then-existing commit. The repository was confirmed private with `main` as its
default branch.

### 4.2 Railway management tooling was unavailable

**Symptom**

The configured Railway management connection reported that it could not reach
the Railway MCP server and exposed no callable management tools.

**Cause**

The external management connection was unavailable during the migration; this
was not an application-code failure.

**Resolution**

Railway variables, deployment actions, and deployment-log inspection were
performed in the Railway dashboard. GitHub deployment status was used to monitor
each deployment from the automation side.

**Verification**

The GitHub deployment context reported success for the production service, and
the live health checks passed after each final configuration change.

### 4.3 Railway npm installation crashed after about four minutes

**Symptom**

Railway's npm installer ran for roughly 4 minutes 13 seconds and ended with
npm's internal error:

```text
Exit handler never called!
```

The build then continued with an incomplete dependency directory.

**Cause**

The failure was inside npm's installation path on Railway. Because the install
layer was incomplete, later build errors were downstream symptoms.

**Resolution**

- The project was migrated to pnpm 10.26.1.
- `packageManager` was pinned in `package.json`.
- `pnpm-lock.yaml` became the only package lockfile.
- `package-lock.json` was removed to prevent competing installer detection.
- No custom Railway install shell command was added; Railpack detects pnpm from
  the package manager declaration and lockfile.

**Verification**

A frozen pnpm install completed in seconds locally, and Railway subsequently
installed, built, initialized, and started the application successfully.

### 4.4 `vite: not found` appeared after the failed install

**Symptom**

Railway reported:

```text
vite: not found
```

**Cause**

At first this looked like a dependency-classification error. The immediate
cause was the earlier incomplete npm install. A separate issue also existed:
Railway production installs omit development dependencies, while this project
needs build and database-initialization tools during deployment.

**Resolution**

Vite, esbuild, tsx, drizzle-kit, Tailwind/PostCSS tooling, and required Vite
plugins were retained in production dependencies. The pnpm installer change
fixed the incomplete install itself.

**Verification**

An isolated production-only check passed:

```bash
pnpm install --prod --frozen-lockfile
pnpm run build
```

The Vite, esbuild, tsx, and drizzle-kit executables were present even with
development dependencies skipped.

### 4.5 pnpm exposed an invalid Vite/Vitest peer combination

**Symptom**

pnpm reported that Vitest 4.1.10 expected Vite 6 or newer while the application
uses Vite 5.4.14.

**Cause**

npm had hidden the incompatibility by nesting another Vite version. pnpm's
stricter and more transparent dependency graph exposed the invalid peer
combination.

**Resolution**

Vitest was changed to 3.2.7, which officially supports Vite 5. The application
remained on Vite 5.4.14.

**Verification**

All 28 tests across three test files passed with the corrected dependency
combination.

### 4.6 Server startup required an unused legacy Odds API key

**Symptom**

The server constructor threw during startup when `ODDS_API_KEY` was absent,
even though the active football routes and betting validation use SportMonks.

**Cause**

The legacy Odds API service treated its key as universally required at object
construction time. That requirement no longer matched the active architecture.

**Resolution**

- Missing `ODDS_API_KEY` now disables the legacy service instead of crashing
  the application.
- Legacy list calls return no events rather than fabricating bettable matches.
- Direct legacy provider operations that genuinely need a key still fail
  explicitly.
- The active SportMonks path and settlement-safe provider identifiers were not
  changed.

**Verification**

A missing-key smoke test confirmed startup continued, the legacy event list was
empty, and direct provider-specific access failed with an explicit error.
Railway then started successfully without `ODDS_API_KEY`.

### 4.7 The deployment README still instructed operators to use npm

**Symptom**

Completion review found that the README still instructed operators to run
`npm ci` and claimed an npm build override was versioned in `railway.json`.
This could not work after `package-lock.json` was removed, and the claimed build
override did not exist.

**Cause**

The package-manager migration was completed before all deployment documentation
was updated.

**Resolution**

- All install, development, validation, and deployment examples were changed to
  pnpm.
- The README now accurately states that Railpack auto-detects the build from
  `packageManager` and `pnpm-lock.yaml`.
- `railway.json` uses `pnpm run db:init` for pre-deploy.
- Railway starts the compiled application directly with `node dist/index.js`.

**Verification**

The exact documented sequence was run in a clean temporary checkout:

```bash
pnpm install --frozen-lockfile
pnpm run check
pnpm test
NODE_ENV=production pnpm run build
```

The corrected `railway.json` then deployed successfully on Railway.

### 4.8 Clean pnpm type-checking exposed an undeclared `nanoid`

**Symptom**

The clean pnpm type check failed with:

```text
Cannot find module 'nanoid' or its corresponding type declarations.
```

**Cause**

`server/vite.ts` imports `nanoid` directly, but it was only available as a
transitive dependency. npm's hoisting had hidden the missing declaration.

**Resolution**

`nanoid` 3.3.18 was declared as a direct dependency and recorded in the pnpm
lockfile.

**Verification**

The next clean frozen install passed TypeScript checking, all tests, and the
production build.

### 4.9 `.gitignore` did not remove files already tracked

**Symptom**

A second completion review found 388 ignored-but-tracked workspace paths,
including cookies, test sessions, Replit state, mockup artifacts, agent memory,
and uploaded screenshots.

**Cause**

`.gitignore` only prevents untracked files from being added. It does not remove
paths already present in the Git index.

**Resolution**

- Every ignored-but-tracked path was removed from the legacy workspace Git
  index without deleting the local file.
- The clean production repository was audited independently rather than
  assuming the workspace index represented its contents.
- The release repository was not rebuilt from the legacy commit graph.

**Verification**

The workspace reported zero ignored-but-tracked paths and no tracked
cookie/session or Replit-workspace paths. The clean repository's entire history
also reported zero forbidden paths.

### 4.10 A temporary cache bypass had to be removed

**Symptom**

`NO_CACHE=1` was temporarily added while troubleshooting Railway builds. Leaving
it enabled would make routine deployments unnecessarily slow and would hide
whether normal cached builds worked.

**Cause**

The variable was a diagnostic measure, not a production requirement.

**Resolution**

The cache-bypass variable was removed. `SITE_URL` was set to the final public
HTTPS origin and a normal configuration deployment was started.

**Verification**

The normal cached deployment succeeded. Health, homepage, provider status, and
anonymous auth checks all passed afterward.

## 5. Non-blocking warnings observed

These warnings were recorded but were not root causes of deployment failure:

- The Replit shell used Node 24 while `package.json` deliberately requires Node
  20. Railway uses the declared Node 20 line; local validation still completed.
- pnpm warned that some dependency install scripts were ignored. The actual
  TypeScript check, tests, Vite build, and esbuild server bundle all passed.
- Vite warned that the main browser bundle exceeded 500 kB after minification.
  This is a performance optimization opportunity, not a deployment blocker.
- The dependency security audit remained non-zero. Dependency remediation is
  tracked as a separate project task and was not hidden or folded into the
  migration.

## 6. Clean repository milestone commits

These atomic clean-repository commits capture the main deployment corrections:

| Commit | Purpose |
|---|---|
| `fe6f7f914a21e85d92b033d3bd15fe61d1751319` | Install production build and pre-deploy tools |
| `06a517329dca0383f39549c6ccc3aba689124fbc` | Use pnpm for reliable Railway installs |
| `a0dca875da508a3954bc9f3bd0e84096f59238e8` | Allow startup without the legacy Odds API |
| `3203041e26a4a3f1a91033286487852a01a7ca17` | Document and verify the pnpm deployment workflow |

Local workspace commits are intentionally not part of this list because the
workspace retains a separate legacy history.

## 7. Final validation evidence

### 7.1 Clean dependency and build checks

- frozen pnpm install: passed
- production-only frozen pnpm install: passed
- `pnpm run check`: passed
- `pnpm test`: 28 tests passed across 3 files
- `pnpm run build`: passed
- required production build/pre-deploy executables: present

### 7.2 Live production checks

After the final normal-cache deployment:

- `GET /api/health` returned HTTP 200 with `{"status":"ok"}`.
- The homepage returned HTTP 200.
- `GET /api/sports-data/status` returned HTTP 200 with provider status `ok`
  and a fresh successful-fetch timestamp.
- `GET /api/football/countries` returned two countries and eight games at the
  time of verification.
- `GET /api/auth/me` without a session returned HTTP 401 JSON:
  `{"message":"Not authenticated"}` rather than falling through to the
  frontend application.
- The Railway deployment status reported success for the production service.

### 7.3 Repository and security checks

- clean GitHub repository: private
- default branch: `main`
- history shape: one fresh root, not the legacy workspace history
- forbidden workspace/session paths in the full release history: zero
- ignored-but-tracked paths in the workspace after cleanup: zero
- static application security scan findings during final migration review: zero
- privacy/dataflow scan findings during final migration review: zero

The dependency audit reported outstanding high-severity package findings.
Those remain visible and are handled by the separate dependency-remediation
task.

## 8. Deliberately deferred checks and controls

The migration did not create an arbitrary disposable production user because
the goal was a clean real production database. The first intended production
operator/user should verify:

1. signup and login;
2. session persistence after a Railway restart; and
3. logout and anonymous access afterward.

No password or credential should be shared in chat while doing this.

No live deposit or withdrawal was attempted. MoMo must remain disabled until
production merchant credentials and the following operating controls are ready:

- idempotent payment callbacks and polling
- reconciliation and missing-money alerts
- manual review and recovery procedures
- production support ownership
- controlled end-to-end payment testing

## 9. Operating rules after the migration

1. Treat `comutor/betkebir` as the only release repository.
2. Never force-push the legacy workspace history into the clean repository.
3. Use pnpm 10.26.1 and keep `package.json` and `pnpm-lock.yaml` synchronized.
4. Before release, run:

   ```bash
   pnpm install --frozen-lockfile
   pnpm run check
   pnpm test
   pnpm run build
   ```

5. Let Railpack detect pnpm and the build; do not add an npm lockfile or npm
   install override.
6. Keep database schema changes additive and production initialization
   idempotent and fail-closed.
7. Keep real-money variables absent until payment controls are deliberately
   enabled.
8. Verify `/api/health`, `/api/sports-data/status`, the homepage, and anonymous
   `/api/auth/me` after every production configuration change.
9. Never copy cookies, sessions, environment files, workspace state, agent
   memory, mockup artifacts, or uploaded scratch media into the release
   repository.