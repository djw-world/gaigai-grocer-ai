# Build Log: `sg-grocery-macro-helper`

- **Status:** `DONE`
- **Timestamp:** 2026-12-30 03:06 UTC
- **Branch:** `agent/sg-grocery-macro-helper` (never committed directly to `main`)
- **PRD:** `builds/done/2026-12-30-sg-grocery-macro-helper.md`
- **Plan:** `builds/pending/sg-grocery-macro-helper-PLAN.md`

## Summary of Implementation

1. **Bootstrapped Agent Skills & Governance:**
   - Synced `AGENTS.md` and `.agents/skills/` (`tech-plan`, `autonomous-builder` + `update-status.sh`, `code-review`) from Google Drive `cowork-antigravity-skills`.
   - Registered skills in workspace and Antigravity skill registry.
2. **Phase 1 — Foundation (`shared/` + `server/`):**
   - Two-tier SQLite schema (`ingredients`, `products`, `user_ingredient_preferences`, `menus`, `menu_items`, `store_branches`, `geocode_cache`, `route_cache`) with WAL mode.
   - Curated Singapore seed catalog: **170 SG staple ingredients**, **30 branded SG SKUs**, **18 starter SG meals**, and **52 SG store branches** across supermarkets, RedMan/Phoon Huat, Scoop Wholefoods, Don Don Donki, Meidi-Ya, and NEA Wet Markets (+ live Overpass/NEA sync service).
   - Shared pure serving-vs-pack calculation engine (`shared/src/calculator.ts`).
   - OneMap Singapore geocoding & routing wrapper (3-day auto-refresh token via `.env`, polyline decoder, SQLite cache, and graceful postal-sector/estimated fallbacks).
   - Local Ollama (`ornith:9b`) batch-lookup adapter & SQLite TTL cache (30-day price TTL, 180-day macro TTL; `cache_hit = true`, 0 LLM tokens on repeat lookups).
3. **Phase 2 — Core Build (`client/` + Docker):**
   - Mobile-first 3-tab React + Vite PWA (`Meals`, `Ingredients`, `Cart`) — no `Run Plan` tab in bottom nav.
   - Clean `Cart` grouped by meal + `Added individually` bucket, clean recipe quantities (no "used"), per-meal rough macros only (no combined cart-wide macro sum), collapsed-by-default **Pack Breakdown** card, and sticky `"Ready for your grocery run? -> Let's do it!"` CTA card.
   - Full-screen **Run Plan** overlay with 6-digit SG postal input, transport mode selector (`walk`, `drive`, `cycle`, `pt`), interactive Leaflet + OneMap Singapore map with polylines and clickable numbered store pins, checkable pack lists, SGD subtotals, and Google Maps handoff links.
   - Manual custom menu creator (`private | public` visibility toggle, no LLM breakdown).
   - Portable multi-stage `Dockerfile`, `docker-compose.yml` (TrueNAS SCALE & Windows Docker compatible, persistent `/data/grocery.db` volume, optional `ollama` profile), `.env.example`, and deployment `README.md`.
4. **Phase 3 — Verification & Code Review:**
   - Fixed HTML5 `step` validation bug on custom menu gram inputs (`step=1`), mobile button label wrapping, toast z-index overlap, and search placeholder clipping caught during `390×844` mobile browser QA.
   - Hardened Leaflet popup rendering in `OneMapView.tsx` to use DOM `textContent` instead of raw HTML string interpolation (preventing XSS from external store/address names).

## Commands Run & Results

| Command | Result |
| :--- | :--- |
| `npm run seed` | PASS — 170 ingredients, 30 products, 18 meals, 52 stores |
| `npm run typecheck` | PASS — 0 errors (`shared`, `server`, `client`) |
| `npm run lint` | PASS — 0 errors, 0 warnings |
| `npm test` | PASS — 3 test files, 15/15 tests passing (`calculator`, `cache-ollama`, `api-runplan` incl. live TCP HTTP POST) |
| `npm run build` | PASS — `shared`, Vite `client`, and `server` compiled cleanly |
| `docker compose config` | PASS — valid Compose config |
| Mobile Browser QA (`390×844`) | PASS — verified 3-tab nav, meals, branded SKUs, clean Cart, collapsed Pack Breakdown, Run Plan overlay layout (note: sandboxed browser proxy blocks localhost POST mutations with 403, independently verified via live TCP `fetch()` test) |

## Blockers

None. Ready for review and merge from `agent/sg-grocery-macro-helper`.
