# Architectural Decisions

## 2026-12-30 — SG Grocery Run & Macro Helper (`sg-grocery-macro-helper`)

1. **Workspace Monorepo (`shared` + `server` + `client`):**
   - Keeps serving-vs-pack calculation math in `shared/` so frontend previews and backend Run Plan calculations share the exact same formulas with zero drift.
2. **SQLite via `better-sqlite3` with WAL mode:**
   - Single-file persistent SQLite database mounted on `/data/grocery.db` fits TrueNAS SCALE & Windows Docker Compose without external database containers.
3. **Leaflet + OneMap Singapore Tiles:**
   - Lightweight raster tile integration with OneMap Default basemap (`https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png`), crisp vector polylines, custom HTML markers, and automatic OpenStreetMap tile fallback if OneMap tiles are blocked/offline.
4. **Vanilla CSS Design System:**
   - Avoids Tailwind setup bloat while giving complete control over warm culinary typography, mobile safe-area bottom nav, tabular numerals, and responsive layout.
5. **Single-Container Production App + Optional Ollama Service:**
   - Express serves both `/api/*` and the built Vite SPA on port `3000` for trivial TrueNAS SCALE deployment; `OLLAMA_BASE_URL` defaults to host/LAN Ollama (`ornith:9b`), with an optional `ollama` Docker Compose profile.
6. **Target Repo Path:**
   - PRD references `/projects/sg-grocery-macro-helper`; implemented in the connected project repository `djw-world/gaigai-grocer-ai` on branch `agent/sg-grocery-macro-helper`.

## 2026-12-30 — GHCR Deployment Pipeline (`chore/ghcr-deployment-pipeline`)

1. **Mirrored `djw-world/home` GHCR Release Architecture:**
   - Added `.github/workflows/publish-to-ghcr.yml` (reusable `workflow_call` + manual `workflow_dispatch`, Buildx with GHA cache, `GITHUB_TOKEN`, `vars.GHCR_NAMESPACE || github.repository_owner` lowercased) and `.github/workflows/release.yml` (manual `workflow_dispatch` with `major`/`minor`/`patch`/`prerelease`).
2. **Adapted Release Tagging from Nx/pnpm to npm Workspaces:**
   - Because this repository uses npm workspaces (`shared`, `server`, `client`) rather than Nx + pnpm, `release.yml` runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, bumps versions across root + workspaces via `npm version`, commits/tags `vX.Y.Z`, and passes the exact tag ref + version to `publish-to-ghcr.yml`.
3. **Prerelease Safety & Compose Image Reference:**
   - Prerelease tags containing `-` do not overwrite `:latest`. `docker-compose.yml` adds `image: ghcr.io/${GHCR_NAMESPACE:-djw-world}/gaigai-grocer-ai:${IMAGE_TAG:-latest}` alongside `build:` so hosts (e.g. TrueNAS SCALE) can pull directly or build locally.
4. **Ignore-File Fix & Restored Seed Data (`server/src/data/seed-*.ts`):**
   - Local `docker build` revealed that unanchored `data/` in `.gitignore` and `data` in `.dockerignore` excluded `server/src/data/seed-*.ts` from PR #1. Anchored both rules to `/data`, reconstructed all 4 seed modules (170 SG staples, 30 branded SKUs, 18 starter meals, 52 SG store branches), and verified `npm run typecheck`, `npm run lint`, `npm test` (15/15), `npm run build`, and `docker build`.
5. **Separate GitHub Pages Quick Preview Pipeline (`.github/workflows/deploy-pages.yml`):**
   - Added an independent GitHub Pages workflow building `shared` + `client` with `VITE_STATIC_MODE=true` and auto-configured `VITE_BASE_PATH` (`actions/configure-pages@v5`), without modifying the GHCR pipeline.
   - `client/src/api/client.ts` dynamically imports `staticAdapter.ts` only when `VITE_STATIC_MODE === 'true'`, so normal Docker production builds tree-shake the preview catalog out completely. Supports optional `api_base_url` / `PREVIEW_API_BASE_URL` override to point Pages at a live backend.

## 2026-12-30 — Self-Hosted MVP Reliability & Store Sync Fixes (`fix/mvp-store-sync-and-polish`)

1. **Islandwide Store Discovery & Startup Sync (`storeSync.ts`, `seed-stores.ts`, `index.ts`):**
   - Removed the `out center 150;` Overpass truncation cap, extended the query to `node`/`way`/`relation` supermarkets and specialty chains, excluded petrol-kiosk convenience outlets (`FairPrice Xpress`, `Cheers`), enriched OSM branch names/addresses from OSM tags, and deduplicated OSM entries within 80m of curated seed branches.
   - Expanded curated `SEED_STORES` (66 branches including Sheng Siong KINEX, DON DON DONKI PLQ, Haig Road Market, and additional heartland branches), made `seedDatabase()` run idempotently on every boot so persistent `/data/grocery.db` volumes pick up upgrades automatically, and added non-blocking background store sync on boot (`AUTO_SYNC_STORES=true`) plus an in-app **Sync SG Stores** button.
2. **OneMap SGT Transit Routing & Geocoding Resilience (`onemap.ts`, `docker-compose.yml`):**
   - Formatted OneMap `pt` date/time explicitly in `Asia/Singapore` (UTC+8) and set `TZ=Asia/Singapore` in `docker-compose.yml` so Docker's UTC default doesn't send midnight timestamps during SG daytime.
   - Invalidated cached OneMap tokens on HTTP 401/403, added an OSM Nominatim postal-code fallback for exact 6-digit geocoding before `ONEMAP_EMAIL`/`ONEMAP_PASSWORD` are configured, and populated all Singapore postal sectors `01`–`83`.
3. **Catalog, Resolver & Cart Polish (`ingredientResolver.ts`, `runPlanner.ts`, `client/`):**
   - Guarded `ingredientResolver.ts` against SQLite `PRIMARY KEY` collisions when Ollama returns a display name slug matching another ingredient ID.
   - Removed the silent 60-item cap in `IngredientsTab` (progressive "Show more"), fixed `'Oils & Sauces'` → `'Pantry & Sauces'` default weights, fixed gram input backspacing, stopped freezing stale `preferred_product_id` snapshots in Cart, aligned `runPlanner` default `userId` to `'local-user'`, used leg-by-leg `prevPoint` origins for multi-stop Google Maps links, and scoped Run Plan picked counts to active stops.

## 2027-01-01 — Edit Custom Menu (`agent/edit-custom-menu`)

1. **Transactional Full-Item Replacement on `PATCH /api/meals/:id` (`server/src/routes/meals.ts`):**
   - Extended `PATCH /api/meals/:id` to accept optional `servings` and `items` (min 1 ingredient, all canonical IDs validated before mutating) and replace `menu_items` inside a SQLite transaction alongside metadata updates. Seeded starter menus remain read-only (`403`).
2. **Unified Create/Edit Modal with In-Place Swap & Dynamic Brand Preferences (`NewMenuModal.tsx`):**
   - Reused `NewMenuModal` in edit mode (mounted in `App.tsx` so both `MealsTab` and `CartTab` can edit custom menus) with one-tap in-place ingredient swapping (preserving gram weight), improved search ranking/limit (up to 20 matches), and without freezing `preferred_product_id` into `menu_items`.
3. **Cart Sync & Static Preview Parity (`useCart.ts`, `staticAdapter.ts`):**
   - Added `syncMenuInCart` so editing a custom menu automatically updates any matching entry already in the Cart while keeping the user's planned servings count, plus `updateCustomMenuStatic` for GitHub Pages preview mode.

## 2027-01-01 — Overpass Failover & NEA GeoJSON Store Sync Fix (`fix/store-sync-overpass-nea`)

1. **NEA `data.gov.sg` GeoJSON Dataset ID (`config.ts`, `.env.example`, `storeSync.ts`):**
   - Replaced the legacy CSV dataset ID `d_68a42f09f350881996d83f9cd73ab02f` ("List of Government Markets Hawker Centres", whose `name_of_centre,...` CSV header caused `JSON.parse` to throw `Unexpected token 'a'`) with the official GeoJSON dataset `d_4a086da0a5553be1d89383cd90d07ecd` ("Hawker Centres (GEOJSON)").
   - Auto-upgrades `NEA_MARKETS_DATASET_ID=d_68a42f09f350881996d83f9cd73ab02f` in existing user `.env` files to `d_4a086da0a5553be1d89383cd90d07ecd`, supports both direct GeoJSON attributes (including numeric block/postal values and 3D coordinates) and HTML `Description` tables, skips demolished/closed sites, and validates JSON before parsing.
2. **Overpass API Resilience (`storeSync.ts`, `config.ts`):**
   - Added a custom `User-Agent` header (`GaiGaiGrocer/1.0`) and `Accept: application/json`, narrowed the brand regex clauses to `["shop"]` elements to cut server load, added automatic multi-mirror failover (`overpass-api.de` → `overpass.private.coffee` → `maps.mail.ru/osm/tools/overpass`), detected Overpass HTTP 200 `remark` timeouts, and surfaced underlying `err.cause` codes (e.g. `ECONNRESET`) in warnings instead of bare `fetch failed`.
3. **OneMap Auth Diagnostics (`onemap.ts`, `runPlanner.ts`):**
   - Exposed `isConfigured()` / `getLastAuthError()` and logged non-OK OneMap `/getToken` responses so configured-but-failing credentials report the real auth issue instead of asking the user to configure `.env`.

## 2027-01-01 — Material 3 Expressive Design System (`feat/design-system-m3-expressive`)

1. **Synced Design System Skill (`.agents/skills/design-system/DESIGN.md` + `SKILL.md`):**
   - Synced `DESIGN.md` (Antigravity / Pixel Material 3 Expressive) from Google Drive into `.agents/skills/design-system/DESIGN.md` alongside a lightweight `SKILL.md` discovery wrapper so workspace skills automatically expose it.
2. **Brand Seed `#166547` Dynamic Tonal Roles & Automatic Light/Dark Theme (`tokens.css`, `App.tsx`):**
   - Derived full Material 3 semantic tonal hierarchies (`surface` → `surfaceContainerLow` → `surfaceContainer` → `surfaceContainerHigh` → `surfaceContainerHighest`, `primary`/`primaryContainer`, `secondaryContainer`, `tertiary`/`tertiaryContainer`, `errorContainer`) for both **Dark Theme** (Primary Antigravity Feel) and **Light Theme** (Pixel Daytime Default) from the app's signature Pandan Emerald `#166547` seed hex.
   - Removed all hardcoded hex/rgba colors across `global.css`, `NewMenuModal.tsx`, and `OneMapView.tsx` (map polylines and offline cartographic grid read active CSS custom properties at runtime). Added automatic `prefers-color-scheme` support plus a single 48×48 Light/Dark toggle in the minimal scroll-reactive Top App Bar.
3. **Pure CSS Variables vs. Adding Tailwind CSS (`tokens.css`, `global.css`):**
   - Retained zero-dependency semantic CSS variables (`tokens.css` + `global.css`, explicitly permitted by `DESIGN.md` Section 6) rather than introducing Tailwind into an already-built 7-component Vite client, avoiding dependency/Dockerfile churn while achieving 100% Material 3 Expressive tonal containment, `Inter` + `JetBrains Mono` typography scale, `20–28px` / `9999px` pill geometry, active nav pill indicator, `48px` mobile touch targets, and `880px` 2-column tablet/desktop responsiveness.

## 2027-01-01 — Guest-First Google Social Login & User State Persistence (`agent/sg-grocery-macro-helper-auth`)

1. **Runtime Public Auth Config (`GET /api/auth/config`) for Prebuilt GHCR Images:**
   - Because `Dockerfile` compiles the Vite SPA once at image build time, exposing `SUPABASE_URL` and `SUPABASE_ANON_KEY` via `GET /api/auth/config` lets TrueNAS SCALE / Docker Compose users enable Google Sign-In via runtime `.env` variables without rebuilding the container image (while `SUPABASE_JWT_SECRET` stays strictly server-side).
2. **Dual HS256 + Asymmetric JWKS Verification (`server/src/middleware/auth.ts`):**
   - Used `jose` to verify both legacy symmetric `HS256` tokens (`SUPABASE_JWT_SECRET`) and modern asymmetric `ES256`/`RS256`/`EdDSA` Supabase tokens (`SUPABASE_JWKS_URL` defaulting to `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`). Extracts only `sub` (`userId`) and `email`; ignores any custom state claims and any client-supplied `user_id`/`author_id`.
3. **Fail-Closed Ownership & Race-Free Reset-on-Login Hydration (`me.ts`, `meals.ts`, `useCart.ts`, `App.tsx`):**
   - Protected mutations (`POST/PATCH/DELETE /api/meals`, `PUT /api/ingredients/:id/preference`, `GET/PUT /api/me/state`, `GET/PUT /api/me/cart`) always require a valid Bearer JWT and enforce `author_id === req.auth.userId`.
   - `useCart` tracks a `mutationVersion` counter incremented only on local user mutations (never on remote hydration), guaranteeing that signing in never echoes a local guest cart over the account's SQLite cart before `GET /api/me/cart` finishes loading. Non-empty guest carts show a confirmation warning both pre-OAuth and (if unconfirmed) post-login before discarding.
4. **Target Repo Path & Mobile Meals Overflow Fix (`global.css`):**
   - PRD referenced `/projects/sg-grocery-macro-helper`; implemented in connected repo `djw-world/gaigai-grocer-ai` on branch `agent/sg-grocery-macro-helper-auth`.
   - Fixed mobile horizontal overflow caused by `.card-grid` using `1fr` (`minmax(auto, 1fr)`) instead of `minmax(0, 1fr)` with wide `.macro-strip` children, added `env(safe-area-inset-top, 0px)` to `.app-header`, and stacked `.auth-modal-actions` vertically on mobile screens.


