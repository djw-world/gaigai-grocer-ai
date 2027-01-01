# Project Context

- **Repository:** `djw-world/gaigai-grocer-ai`
- **Active Feature Branch:** `agent/sg-grocery-macro-helper-auth` (branched from `main`; implements Guest-First Google Social Login via Supabase Auth, identity-only JWT verification, SQLite `user_state`/`cart_items` persistence, ownership guards, Cloudflare Tunnel HTTPS setup docs, and mobile Meals layout overflow fix)
- **Completed Builds:** `sg-grocery-macro-helper` (v1 MVP), `edit-custom-menu`, `design-system-m3-expressive`, `sg-grocery-macro-helper-auth`
- **Deployment Pipeline:** GitHub Actions `.github/workflows/release.yml` + `.github/workflows/publish-to-ghcr.yml` publishing `ghcr.io/djw-world/gaigai-grocer-ai`, plus separate `.github/workflows/deploy-pages.yml` for GitHub Pages static preview (`VITE_STATIC_MODE=true`)
- **Stack:** TypeScript npm workspaces (`shared/` + `server/` Express + `jose` JWT verification + SQLite `better-sqlite3` + `client/` React 19 + Vite 6 + `@supabase/supabase-js` + Material 3 Expressive CSS tokens + Leaflet/OneMap Singapore) + Docker Compose (TrueNAS SCALE & Windows compatible)
- **Design System:** `.agents/skills/design-system/DESIGN.md` (Material 3 Expressive / Antigravity-Pixel visual system, Brand Seed `#166547` Pandan Emerald, automatic Light/Dark theme + in-app toggle)
- **Seed Data:** 170 SG staples (HPB/USDA baselines), 30 branded SKUs, 18 starter SG meals, 66 curated SG store branches (+ automatic background & manual Overpass/NEA islandwide sync)
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (30/30 passing), `npm run build` + `VITE_STATIC_MODE=true` build + `docker compose config` verified.
