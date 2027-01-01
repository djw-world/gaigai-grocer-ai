# GaiGai Grocer — SG Grocery Run & Macro Helper

A self-hosted, mobile-first web app / PWA built for Singapore home cooks who track macros and want deduplicated, distance-first grocery runs across local chains (FairPrice, Cold Storage, Sheng Siong, RedMan by Phoon Huat, Scoop Wholefoods, Don Don Donki, Meidi-Ya, and NEA Wet Markets).

## Key Features

- **3-Tab Linear Mobile UX (`Meals` · `Ingredients` · `Cart`):** Clean bottom navigation with zero clutter. The full-screen **Run Plan** overlay launches exclusively from the sticky **"Ready for your grocery run? → Let's do it!"** card inside `Cart`.
- **Serving-vs-Pack Math Engine:** Per-meal rough macros (`kcal`, `P / C / F`) are calculated strictly from recipe-level `serving_qty_g` (never retail pack weight). `Cart` groups items by meal (plus an `Added individually` bucket), keeps quantities clean without the word "used", omits combined cart-wide macro totals, and provides a collapsed-by-default **Pack Breakdown** card (`needed → Buy X × Yg pack + ~Zg left over` + rough SGD total).
- **Deduplicated Multi-Store Singapore Route (Run Plan Overlay):** Accepts a 6-digit Singapore postal code, flattens quantities across all meals into `packs_to_buy = ceil(total_needed_g / pack_size_g)`, assigns staples to the nearest supermarket and splits specialty items (like oat flour or matcha) to the closest specialty store only when needed, renders an interactive **OneMap Singapore** map with `walk`, `drive`, `cycle`, and `pt` polylines, clickable numbered store pins, checkable pack lists, SGD subtotals, and **Open in Google Maps** links.
- **Two-Tier Ingredient & Brand Schema + SQLite Cache:** Separates canonical generic `ingredients` from branded `products` (SKUs linked via `canonical_ingredient_id`) and `user_ingredient_preferences`. Repeated lookups hit local SQLite (180-day macro TTL, 30-day price TTL) with **0 LLM tokens consumed**; cache misses batch into a single local **Ollama (`ornith:9b`)** request.
- **Manual Custom Menus & Edit Flow:** Create and edit custom menus manually (swap ingredients, adjust serving grams) with `private` or `public` visibility toggles—no LLM breakdown needed.
- **Guest-First Google Social Login & SQLite Sync:** Visitors browse seeded meals, build a cart, and launch the Run Plan with zero login wall. Signing in with **Google via Supabase Auth** verifies identity-only JWTs (`sub`, `email`) and persists custom menus, brand/price preferences, active cart, and last-used 6-digit SG postal code in local SQLite (with non-empty guest cart reset confirmation on sign-in). See [docs/auth-cloudflare-setup.md](./docs/auth-cloudflare-setup.md).

## Architecture

```text
├── shared/   # Shared TypeScript types + serving-vs-pack calculator engine
├── server/   # Express API, SQLite (better-sqlite3 WAL), seed catalog, OneMap & Ollama services
├── client/   # Mobile-first React + Vite PWA + Leaflet OneMap Singapore map
└── tests/    # Unit, SQLite cache-hit, and API integration test suites (Vitest)
```

## Quick Start (Local Development)

### Prerequisites
- Node.js 22+
- Optional: local [Ollama](https://ollama.com/) instance running `ornith:9b` (`ollama pull ornith:9b`)
- Optional: free [OneMap Singapore API](https://www.onemap.gov.sg/apidocs/register) account for live Routing API polylines (app falls back cleanly to Singapore postal-sector geocoding & estimated routes when unconfigured)

### Install & Run

```bash
cp .env.example .env
npm install
npm run seed          # Seeds 170 SG staples, 30 branded SKUs, 18 starter meals, 66 SG stores
npm run dev           # Starts Express API (:3000) and Vite frontend (:5173)
```

Open `http://localhost:5173` on desktop or mobile emulator.

## Self-Hosting via Docker Compose (TrueNAS SCALE & Windows Docker)

1. Copy `.env.example` to `.env` and fill in your credentials (never hardcode keys):
   ```bash
   cp .env.example .env
   ```
   Key variables:
   - `PORT=3000`
   - `ONEMAP_EMAIL` / `ONEMAP_PASSWORD` — OneMap Singapore credentials (bearer token auto-refreshes every 3 days).
   - `OLLAMA_BASE_URL` — e.g. `http://host.docker.internal:11434` (Windows Docker Desktop / local host) or `http://<truenas-lan-ip>:11434` (TrueNAS SCALE LAN Ollama).
   - `OLLAMA_MODEL=ornith:9b`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET` — Optional for guest-only runs; required to enable Google OAuth login & SQLite cross-device sync (see [docs/auth-cloudflare-setup.md](./docs/auth-cloudflare-setup.md)).

2. Start with Docker Compose (either pull the prebuilt GHCR image or build locally):
   ```bash
   # Pull latest published image from GHCR (published via Actions → Release App / Publish to GHCR)
   docker compose pull && docker compose up -d

   # Or build locally from source
   docker compose up -d --build
   ```
   Or include a bundled Ollama container:
   ```bash
   docker compose --profile with-ollama up -d --build
   docker exec -it sg-grocery-ollama ollama pull ornith:9b
   ```

3. Persistent SQLite storage is stored in the `grocery_data` Docker volume at `/data/grocery.db`.

### CI/CD, GHCR Releases & GitHub Pages Preview
- **GHCR Release & Publish (Full Stack Docker):** Run **Actions → Release App** (`major` / `minor` / `patch` / `prerelease`) to verify (`typecheck`, `lint`, `test`), bump workspace versions, tag `vX.Y.Z`, and push `ghcr.io/djw-world/gaigai-grocer-ai:<version>` + `:latest`. Or run **Actions → Publish to GHCR** directly. See [docs/ghcr-workflow-setup.md](./docs/ghcr-workflow-setup.md).
- **GitHub Pages Quick Preview (Static Frontend):** Separate pipeline in [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) builds `shared` + `client` with `VITE_STATIC_MODE=true` (curated SG preview catalog, `localStorage` persistence, estimated OneMap Run Plan routes, and a header **Preview** badge). Enable **Settings → Pages → Source: GitHub Actions**, then trigger **Actions → Deploy Preview to GitHub Pages** (or push to `main`). Optional: pass an `api_base_url` input (or `PREVIEW_API_BASE_URL` repo variable) to connect the Pages frontend to a live HTTPS backend instead of static preview mode.

### TrueNAS SCALE Tips
- Deploy as a **Custom App (YAML / Docker Compose)** using `ghcr.io/djw-world/gaigai-grocer-ai:latest` (or a pinned version tag) and pointing `grocery_data` to a host dataset (e.g., `/mnt/pool/apps/sg-grocer/data:/data`) for easy ZFS snapshots.
- Set `OLLAMA_BASE_URL` to your existing TrueNAS Ollama app internal service URL or LAN IP.

## Verification & Quality Checks

```bash
npm run typecheck     # Strict TypeScript check across shared, server, client
npm run lint          # ESLint across all packages and tests
npm test              # Vitest unit, cache-hit (0 LLM tokens), and API integration tests
npm run build         # Full production build (shared + Vite client + Express server)
docker compose config # Validate Docker Compose YAML
```

## Refreshing Live Singapore Store Branches (Optional)

The app ships with 66 curated Singapore store branches across supermarkets, RedMan/Phoon Huat, Scoop Wholefoods, Don Don Donki, Meidi-Ya, and NEA Wet Markets. To enrich from live OpenStreetMap Overpass API and NEA `data.gov.sg` GeoJSON:

```bash
curl -X POST http://localhost:3000/api/stores/refresh
```