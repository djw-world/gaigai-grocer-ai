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
