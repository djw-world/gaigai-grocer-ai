# Build Log — `sg-grocery-macro-helper-auth`

- **Status:** `DONE`
- **Date:** 2027-01-01 16:30 UTC
- **Branch:** `agent/sg-grocery-macro-helper-auth`
- **PRD:** `builds/done/2027-01-01-sg-grocery-macro-helper-auth.md`
- **Plan:** `builds/pending/sg-grocery-macro-helper-auth-PLAN.md`

## Summary of Changes

1. **Backend Supabase JWT Verification & Ownership Guards**
   - Added `server/src/middleware/auth.ts` using `jose` supporting both legacy `HS256` (`SUPABASE_JWT_SECRET`) and asymmetric `ES256`/`RS256`/`EdDSA` via Supabase JWKS (`SUPABASE_JWKS_URL` or auto-derived `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`).
   - Strictly extracts identity claims only (`sub` → `userId`, `email`). Mutable user state is never embedded in or read from JWTs.
   - Added `user_state` (`user_id`, `last_postal_code`, `updated_at`) and `cart_items` (keyed by `user_id`) SQLite tables in `server/src/db/schema.ts`.
   - Added authenticated `GET/PUT /api/me/state` and `GET/PUT /api/me/cart` in `server/src/routes/me.ts`, plus public runtime `GET /api/auth/config` in `server/src/app.ts` (never exposing `SUPABASE_JWT_SECRET`).
   - Enforced `user_id` ownership on `POST/PATCH/DELETE /api/meals`, private menu visibility on `GET /api/meals`, and `PUT /api/ingredients/:ingredientId/preference`; ignored spoofed `user_id`/`author_id` inputs.
   - Enabled `app.set('trust proxy', 1)` for Cloudflare Tunnel / TLS reverse proxy deployments.

2. **Frontend Guest-First Google OAuth Flow & State Sync**
   - Added `client/src/auth/AuthContext.tsx` (`@supabase/supabase-js`, Google OAuth PKCE only) reading runtime `/api/auth/config` (with `VITE_SUPABASE_*` fallback) so prebuilt GHCR Docker images work with `.env` injection without rebuilding.
   - Added `client/src/components/AuthPromptModal.tsx` with contextual prompts (saving/editing custom menu, toggling `Private (Only Me)`, saving brand/custom price preferences), explicit non-empty guest cart reset warning before login (plus post-login defense-in-depth confirmation), and account Sign out sheet.
   - Updated `client/src/App.tsx`, `client/src/store/useCart.ts`, `client/src/api/client.ts`, `MealsTab.tsx`, `NewMenuModal.tsx`, `IngredientsTab.tsx`, and `RunPlanOverlay.tsx` to preserve the strict 3-tab bottom nav (`Meals`, `Ingredients`, `Cart`), hydrate/sync account cart & last-used SG postal code on login, and reset cleanly to guest mode on sign out.

3. **Mobile Meals Screen Layout Fix & Responsive Polish**
   - Fixed mobile horizontal card overflow (`card-grid` `minmax(0, 1fr)`, `min-width: 0` on `.app-main`, `.card`, `.chip-row`, `.macro-strip`, `overflow-x: clip` on `html/body/.app-shell`) that previously caused `.app-header` to appear narrower than the viewport on mobile PWAs.
   - Added `env(safe-area-inset-top, 0px)` to `.app-header`, increased top breathing room in `.app-main`, stacked `.auth-modal-actions` cleanly on narrow screens, and tightened `.segmented-4` mobile button padding.

4. **Infrastructure & Documentation**
   - Updated `.env.example`, `docker-compose.yml`, and `README.md` with Supabase Auth env vars.
   - Added `docs/auth-cloudflare-setup.md` documenting Cloudflare Tunnel HTTPS routing, Google Cloud OAuth 2.0 client setup, Supabase Google provider config, and TrueNAS SCALE `.env` setup.

## Verification Results

- `npm run typecheck` — **PASS** (`shared`, `server`, `client`)
- `npm run lint` — **PASS** (0 errors, 0 warnings)
- `npm test` — **PASS** (`5 test files`, `30/30 tests` passing, including `tests/auth-persistence.test.ts` and updated `tests/api-runplan.test.ts`)
- `npm run build` — **PASS** (`shared`, `client`, `server`)
- `VITE_STATIC_MODE=true npm run build -w client` — **PASS** (GitHub Pages preview parity preserved)
- `docker compose config -q` — **PASS**
- **Live Mobile Browser Verification (`390x844`):** Verified zero horizontal overflow (`html/body/header width: 375px`, symmetric `16px` card margins), header `Sign in` chip + 3 bottom tabs, contextual auth prompts (private menu toggle, brand SKU preference), stacked guest-cart warning modal buttons, and equal-width `Walk | Drive | Cycle | Transit` segmented bar. Verified live `POST /api/run-plan` returns HTTP `200` as guest via direct HTTP check.

## Blockers
None.
