# Project Context

- **Repository:** `djw-world/gaigai-grocer-ai`
- **Active Feature Branch:** `agent/sg-grocery-macro-helper` (`main` untouched)
- **Completed Build:** `sg-grocery-macro-helper` (SG Grocery Run & Macro Helper v1)
- **Stack:** TypeScript npm workspaces (`shared/` + `server/` Express + SQLite `better-sqlite3` + `client/` React 19 + Vite 6 + Leaflet/OneMap Singapore) + Docker Compose (TrueNAS SCALE & Windows compatible)
- **Seed Data:** 170 SG staples (HPB/USDA baselines), 30 branded SKUs, 18 starter SG meals, 52 curated SG store branches (+ live Overpass/NEA refresh endpoint)
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (15/15 passing), `npm run build`, `docker compose config`, and mobile `390×844` browser QA completed.
