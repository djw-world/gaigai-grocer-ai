# Project Context

- **Repository:** `djw-world/gaigai-grocer-ai`
- **Active Feature Branch:** `feat/design-system-m3-expressive` (branched from `main`; syncs `.agents/skills/design-system/DESIGN.md` from Drive and applies Material 3 Expressive visual tokens, Light/Dark themes, tonal containment, pill/large-radius geometry, and responsive desktop layout across `client/`)
- **Completed Build:** `sg-grocery-macro-helper` (SG Grocery Run & Macro Helper v1)
- **Deployment Pipeline:** GitHub Actions `.github/workflows/release.yml` + `.github/workflows/publish-to-ghcr.yml` publishing `ghcr.io/djw-world/gaigai-grocer-ai`, plus separate `.github/workflows/deploy-pages.yml` for GitHub Pages static preview (`VITE_STATIC_MODE=true`)
- **Stack:** TypeScript npm workspaces (`shared/` + `server/` Express + SQLite `better-sqlite3` + `client/` React 19 + Vite 6 + Material 3 Expressive CSS tokens + Leaflet/OneMap Singapore) + Docker Compose (TrueNAS SCALE & Windows compatible)
- **Design System:** `.agents/skills/design-system/DESIGN.md` (Material 3 Expressive / Antigravity-Pixel visual system, Brand Seed `#166547` Pandan Emerald, automatic Light/Dark theme + in-app toggle)
- **Seed Data:** 170 SG staples (HPB/USDA baselines), 30 branded SKUs, 18 starter SG meals, 66 curated SG store branches (+ automatic background & manual Overpass/NEA islandwide sync)
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (25/25 passing), `npm run build` + `VITE_STATIC_MODE=true` build verified.
