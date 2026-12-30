# Project Context

- **Repository:** `djw-world/gaigai-grocer-ai`
- **Active Feature Branch:** `fix/mvp-store-sync-and-polish` (`main` has merged PR #1 `sg-grocery-macro-helper` and PR #2 `chore/ghcr-deployment-pipeline`)
- **Completed Build:** `sg-grocery-macro-helper` (SG Grocery Run & Macro Helper v1)
- **Deployment Pipeline:** GitHub Actions `.github/workflows/release.yml` + `.github/workflows/publish-to-ghcr.yml` publishing `ghcr.io/djw-world/gaigai-grocer-ai`, plus separate `.github/workflows/deploy-pages.yml` for GitHub Pages static preview (`VITE_STATIC_MODE=true`)
- **Stack:** TypeScript npm workspaces (`shared/` + `server/` Express + SQLite `better-sqlite3` + `client/` React 19 + Vite 6 + Leaflet/OneMap Singapore) + Docker Compose (TrueNAS SCALE & Windows compatible)
- **Seed Data:** 170 SG staples (HPB/USDA baselines), 30 branded SKUs, 18 starter SG meals, 66 curated SG store branches (+ automatic background & manual Overpass/NEA islandwide sync)
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (22/22 passing), `npm run build`, `VITE_STATIC_MODE=true npm run build -w client`, and `docker compose config` verified.
