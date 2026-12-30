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
