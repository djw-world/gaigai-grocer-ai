# Technical Implementation Plan: SG Grocery Run & Macro Helper

- **PRD:** `2026-12-30-sg-grocery-macro-helper.md`
- **Slug:** `sg-grocery-macro-helper`
- **Branch:** `agent/sg-grocery-macro-helper` (never commit directly to `main`)
- **Date:** 2026-12-30

## 1. Repository Audit & Existing Code Reused

- Inspected repository root (`djw-world/gaigai-grocer-ai`): clean initial repo containing only `README.md`, `LICENSE`, and `.gitignore`.
- No application source code or package manifests exist yet; bootstrapping cleanly from scratch.
- Reusing bootstrapped workspace skills in `.agents/skills/` (`tech-plan`, `autonomous-builder`, `code-review`) and `builds/` status tracking (`update-status.sh`).
- Note: PRD references `/projects/sg-grocery-macro-helper`; in this workspace the connected project repo root (`gaigai-grocer-ai`) is used directly.

## 2. Architecture & Files to Create / Modify

Monorepo using npm workspaces (`shared`, `server`, `client`) with strict TypeScript:

### Root & Infrastructure
- `package.json` — Workspace config + root scripts (`dev`, `build`, `lint`, `typecheck`, `test`, `seed`).
- `tsconfig.base.json` — Shared strict TypeScript compiler options.
- `eslint.config.mjs` — Flat ESLint v9 config for TypeScript + React hooks.
- `.env.example` — Template for `PORT`, `SQLITE_DB_PATH`, `ONEMAP_EMAIL`, `ONEMAP_PASSWORD`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `OLLAMA_TIMEOUT_MS`.
- `Dockerfile` — Multi-stage Node 22 build (builds `shared`, `client`, `server`; serves SPA + API on port `3000`).
- `docker-compose.yml` — Portable TrueNAS SCALE & Windows Docker Compose config with persistent SQLite volume (`grocery_data:/data`), healthcheck, and optional `ollama` profile.
- `.dockerignore` — Keeps Docker build context lean.
- `.gitignore` — Extend with SQLite (`*.db`, `*.db-wal`, `*.db-shm`, `data/`), `dist/`, and Vite artifacts.
- `README.md` — Architecture overview, local dev, Docker Compose deployment on TrueNAS SCALE & Windows, OneMap & Ollama setup, and testing instructions.

### Shared Calculation Engine (`shared/`)
- `shared/package.json`, `shared/tsconfig.json`
- `shared/src/types.ts` — Domain types for `Ingredient`, `Product`, `UserIngredientPreference`, `Menu`, `MenuItem`, `CartState`, `MealMacroSummary`, `PackBreakdownItem`, `RunPlanRequest`, `RunPlanResponse`, `StoreStop`, `TransportMode`.
- `shared/src/calculator.ts` — Pure calculation engine:
  - `calculateItemMacros(servingQtyG, macrosPer100g)` — Always uses recipe-level `serving_qty_g`, never retail pack weight.
  - `calculateMealMacros(items)` — Per-meal rough `kcal`, `protein_g`, `carbs_g`, `fat_g`.
  - `computePackBreakdown(cartMeals, individualItems, catalog)` — Deduplicates `total_needed_g` across all meals + individual bucket, computes `packs_to_buy = Math.ceil(total_needed_g / pack_size_g)`, `total_bought_g`, `leftover_g`, and SGD checkout price min/max/avg.
  - `isValidSgPostalCode(code)` — Strict 6-digit Singapore postal code validation (`^\d{6}$`).
- `shared/src/index.ts` — Barrel exports.

### Backend & SQLite Cache (`server/`)
- `server/package.json`, `server/tsconfig.json`
- `server/src/config.ts` — Typed `.env` config loader (no hardcoded credentials).
- `server/src/db/schema.ts` — SQLite schema (`ingredients`, `products`, `user_ingredient_preferences`, `menus`, `menu_items`, `store_branches`, `geocode_cache`, `route_cache`).
- `server/src/db/database.ts` — SQLite connection manager (`better-sqlite3` with WAL mode & foreign keys) supporting in-memory `:memory:` DBs for tests.
- `server/src/data/seed-ingredients.ts` — 160+ curated Singapore staple ingredients (HPB SG FoodID & USDA macro baselines, chain-level `default_store_tag`, realistic SG pack sizes & SGD price ranges).
- `server/src/data/seed-products.ts` — 30+ branded Singapore SKUs (`products` linked via `canonical_ingredient_id`) with brand, pack size, SGD price range, store tags, and optional macro overrides.
- `server/src/data/seed-meals.ts` — 18 starter seeded SG meals across `High-Protein`, `Quick`, `Breakfast`, `Asian`, `Western` (including specialty-item dishes like oat flour pancakes/oats to showcase multi-store splitting).
- `server/src/data/seed-stores.ts` — Curated real SG store branch dataset (FairPrice, Cold Storage, Sheng Siong, Giant, Phoon Huat / RedMan, Scoop Wholefoods, Don Don Donki, Meidi-Ya, NEA Wet Markets) covering major SG regions + Overpass API & data.gov.sg NEA Markets live sync helper.
- `server/src/db/seed.ts` — Idempotent seed runner & CLI entrypoint.
- `server/src/services/ollama.ts` — Local Ollama (`ornith:9b`) batch-lookup adapter with timeout handling, structured JSON extraction, and graceful failure fallback.
- `server/src/services/ingredientResolver.ts` — Two-tier SQLite cache resolver (180-day macro TTL, 30-day price TTL); returns `cache_hit: true` with `0` LLM tokens on hits; batches uncached names into a single Ollama call.
- `server/src/services/onemap.ts` — OneMap Singapore geocoding, 3-day token auto-refresh, Routing API (`walk`, `drive`, `cycle`, `pt`), polyline decoder, SQLite geocode/route caching, and postal-sector fallback when offline/unconfigured.
- `server/src/services/storeSync.ts` — Overpass API + data.gov.sg NEA Hawker/Markets fetcher with graceful fallback to seeded branches.
- `server/src/services/runPlanner.ts` — Distance-first multi-store assignment & route planner (primary supermarket covers staples; specialty items like oat flour or matcha split to nearest specialty store only when needed; generates Google Maps handoff links & per-stop SGD subtotals).
- `server/src/routes/meals.ts` — `GET /api/meals`, `POST /api/meals` (manual custom menus with `private | public`), `PATCH /api/meals/:id`, `DELETE /api/meals/:id`.
- `server/src/routes/ingredients.ts` — `GET /api/ingredients`, `POST /api/ingredients/resolve` (batch cache/Ollama lookup), `PUT /api/preferences/:ingredientId` (preferred branded SKU / custom SGD price).
- `server/src/routes/runPlan.ts` — `POST /api/run-plan`, `GET /api/stores`, `POST /api/stores/refresh`.
- `server/src/app.ts` — Express app factory (testable without binding a port) + static client serving in production + error middleware.
- `server/src/index.ts` — HTTP server bootstrap.

### Frontend Mobile-First PWA (`client/`)
- `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/public/manifest.webmanifest`, `client/public/icon.svg`
- `client/src/styles/tokens.css`, `client/src/styles/global.css` — Mobile-first design system (warm market-editorial palette, tabular macro numerals, safe-area bottom nav, tactile micro-interactions).
- `client/src/api/client.ts` — Typed REST API client.
- `client/src/store/useCart.ts` — Persistent localStorage cart state (grouped by meal + `Added individually` bucket, servings stepper, custom menu sync).
- `client/src/components/BottomNav.tsx` — Strictly 3 tabs: `Meals`, `Ingredients`, `Cart` (no `Run Plan` tab).
- `client/src/components/MealsTab.tsx` — Filterable seeded + public/private meals, per-serving macros, `+ New Menu` trigger, `+ Add to Cart`.
- `client/src/components/NewMenuModal.tsx` — Manual custom menu creator with `Private | Public` toggle and ingredient picker (no LLM breakdown).
- `client/src/components/IngredientsTab.tsx` — Canonical ingredient search, expandable branded SKUs, preferred brand / custom SGD price editor, cache-aware lookup, direct add to Cart.
- `client/src/components/CartTab.tsx` — Grouped by Meal + `Added individually`, clean quantities (never "used"), per-meal macros only (no combined cart macro total), collapsed-by-default **Pack Breakdown** card (`needed -> Buy X x Yg pack + ~Zg left over` + SGD), sticky `"Ready for your grocery run? -> Let's do it!"` CTA card.
- `client/src/components/RunPlanOverlay.tsx` — Full-screen modal with 6-digit SG postal input, transport mode selector (`walk`, `drive`, `cycle`, `pt`), interactive Leaflet + OneMap Singapore map with polylines & clickable pins, checkable stop pack lists, SGD checkout subtotals, and `"Open in Google Maps"` links.
- `client/src/components/OneMapView.tsx` — Leaflet map component with OneMap Singapore Default tiles (plus OSM fallback), custom numbered store pins, user location pin, and route polylines.
- `client/src/App.tsx`, `client/src/main.tsx`

### Tests (`tests/`)
- `tests/calculator.test.ts` — Unit tests for serving-vs-pack macros, deduplication across meals + individual items, `ceil(total_needed_g / pack_size_g)`, leftovers, branded macro overrides, SGD totals, postal validation.
- `tests/cache-ollama.test.ts` — Cache-hit verification (0 LLM tokens / 0 Ollama calls on repeat lookups), TTL expiration, batching multiple uncached items into 1 Ollama call, Ollama timeout fallback.
- `tests/api-runplan.test.ts` — End-to-end API tests for seeded catalog, custom menu `private | public` visibility, user brand preferences, multi-store split (e.g., chicken + rice + oat flour -> FairPrice + Phoon Huat), invalid/unmapped postal code error handling.

## 3. Dependencies (with Justification)

- **Runtime (Server):** `express` (lightweight HTTP API + static serving), `better-sqlite3` (fast embedded file-backed SQLite with WAL mode), `cors` (dev cross-origin support), `dotenv` (`.env` credential loading), `zod` (strict request validation).
- **Runtime (Client):** `react`, `react-dom` (UI), `leaflet` (lightweight interactive map compatible with OneMap Singapore raster tiles & polylines), `lucide-react` (crisp UI icons).
- **Dev / Quality:** `typescript`, `vite`, `@vitejs/plugin-react`, `tsx` (fast TS dev server), `vitest` (unit + integration testing), `supertest` (HTTP API testing), `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `@types/*`.

## 4. Edge Cases & Error Handling

- **Empty Cart:** Cart shows helpful empty state with CTA to browse Meals or Ingredients; sticky Run Plan CTA stays disabled/hidden when cart is empty.
- **Invalid / Non-SG Postal Codes:** Rejects anything not matching `^\d{6}$` with clear inline validation message; unmapped Singapore postal codes gracefully fall back to SG postal-sector coordinates or return a descriptive 400 error if outside valid SG sectors (`01`–`82`).
- **Unknown Ingredients & Ollama Timeouts:** If Ollama (`ornith:9b`) is unreachable or times out (`OLLAMA_TIMEOUT_MS`), resolver returns a graceful fallback estimate flagged `source: "fallback"` without crashing the app, and does not poison the long-term cache.
- **OneMap Unconfigured / Offline:** Automatically uses OneMap tiles in browser (with OSM fallback) and falls back cleanly to Haversine + realistic mode-based travel-time/polyline estimation when `ONEMAP_EMAIL`/`ONEMAP_PASSWORD` are unset or OneMap API is unavailable.
- **Multi-Store Split Boundaries:** If all items are stocked by the nearest `general_supermarket`, produces a clean 1-stop trip; only adds a secondary store stop when specialty items (e.g., oat flour, matcha powder, miso paste) require it.
- **Zero-Serving / Negative Qty Protection:** Clamps/validates all `serving_qty_g > 0`, `servings >= 1`, `pack_size_g > 0` to avoid `NaN` or division by zero.

## 5. Verification Commands

- `npm run typecheck` — Runs `tsc --noEmit` across `shared`, `server`, and `client`.
- `npm run lint` — Runs ESLint across all TypeScript/TSX files.
- `npm test` — Runs Vitest unit, cache-hit, and API integration test suites.
- `npm run build` — Builds `shared`, `client` (Vite production bundle), and `server`.
- `docker compose config` — Validates Docker Compose configuration syntax.
- Live browser QA on mobile (`390x844`) and desktop viewports against running local server.

## 6. Rollback & Branch Strategy

- All work occurs exclusively on branch `agent/sg-grocery-macro-helper`.
- `main` remains untouched until explicit user review and merge.
- Logical commits at each phase (Bootstrap/Plan -> Phase 1 Foundation -> Phase 2 Core -> Phase 3 Polish & Verification -> Finalize Logs).
