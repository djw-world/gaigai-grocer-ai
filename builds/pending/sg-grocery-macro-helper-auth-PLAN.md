# Technical Plan: Guest-First Google Social Login & User State Persistence

- **PRD Slug:** `sg-grocery-macro-helper-auth`
- **Branch:** `agent/sg-grocery-macro-helper-auth`
- **Target Repo:** `djw-world/gaigai-grocer-ai` (npm workspaces: `shared`, `server`, `client`)

## 1. Files to Create / Modify

### Shared (`shared/`)
- **Modify** `shared/src/types.ts` — Add `AuthConfigResponse`, `AuthUser`, `UserState`, `UserCartPayload`, and `UserCartResponse` shared types.

### Server (`server/`)
- **Modify** `server/package.json` — Add `jose` for standard WebCrypto JWT verification (supports both HS256 via `SUPABASE_JWT_SECRET` and asymmetric ES256/RS256 via Supabase JWKS).
- **Modify** `server/src/config.ts` — Add `supabaseUrl`, `supabaseAnonKey`, `supabaseJwtSecret`, `supabaseJwksUrl` from environment variables.
- **Modify** `server/src/db/schema.ts` — Add `user_state` (`user_id` PK, `last_postal_code`, `updated_at`) and `cart_items` (`id` PK, `user_id`, `item_type`, `menu_id`, `canonical_ingredient_id`, `servings`, `serving_qty_g`, `preferred_product_id`, `payload_json`, `sort_order`, `updated_at`) tables + index.
- **Create** `server/src/middleware/auth.ts` — Implement `verifySupabaseJwt`, `optionalAuthMiddleware`, and `requireAuthMiddleware` extracting ONLY identity claims (`sub` as `userId`, `email`). Never embeds or reads mutable user state from JWT claims.
- **Create** `server/src/routes/me.ts` — Implement `GET /api/me/state`, `PUT /api/me/state`, `GET /api/me/cart`, and `PUT /api/me/cart` protected by `requireAuthMiddleware`.
- **Modify** `server/src/routes/meals.ts` — Apply `optionalAuthMiddleware` on `GET /api/meals` (public only for guests; public + own private for authenticated users; ignore client-supplied `user_id`) and `requireAuthMiddleware` + strict `author_id === req.auth.userId` ownership guards on `POST`, `PATCH /:id`, `DELETE /:id`. Also remove deleted menus from `cart_items`.
- **Modify** `server/src/routes/ingredients.ts` — Apply `optionalAuthMiddleware` on `GET /api/ingredients` (hydrate preferences only for authenticated `req.auth.userId`) and `requireAuthMiddleware` on `PUT /:ingredientId/preference` (force `user_id = req.auth.userId`).
- **Modify** `server/src/routes/runPlan.ts` — Apply `optionalAuthMiddleware` on `POST /api/run-plan` (use `req.auth.userId` for catalog preferences when signed in; auto-upsert `user_state.last_postal_code` for authenticated users; guest mode remains fully functional).
- **Modify** `server/src/app.ts` — Set `app.set('trust proxy', 1)` for Cloudflare Tunnel / reverse proxy, expose `GET /api/auth/config` (runtime public Supabase URL & anon key — never `SUPABASE_JWT_SECRET`), report `auth_configured` in `GET /api/health`, and mount `/api/me`.

### Client (`client/`)
- **Modify** `client/package.json` — Add `@supabase/supabase-js`.
- **Modify** `client/src/vite-env.d.ts` — Add optional `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` declarations.
- **Create** `client/src/auth/AuthContext.tsx` — Runtime Supabase Auth provider fetching `/api/auth/config` (with `VITE_*` fallback), managing Google OAuth sign-in (`provider: 'google'`), session hydration, access token getter for API calls, sign-out, and pre-login confirmation state.
- **Create** `client/src/components/AuthPromptModal.tsx` — Material 3 Expressive modal for:
  1. Contextual sign-in prompt (tailored copy per action: saving custom menu, editing menu, toggling private visibility, saving brand/price preference, or header Sign in).
  2. Non-empty guest cart warning & explicit confirmation before discarding guest cart and loading account's saved cart.
  3. Account sheet for signed-in users showing email, sync status, and Sign out button.
- **Modify** `client/src/api/client.ts` — Inject `Authorization: Bearer <token>` automatically when signed in, remove hardcoded `USER_ID = 'local-user'`, and add `fetchAuthConfig`, `fetchUserState`, `saveUserState`, `fetchUserCart`, `saveUserCart`.
- **Modify** `client/src/store/useCart.ts` — Support `replaceCart(next)` (for reset-on-login hydration without triggering immediate write-back), `isGuestCartNonEmpty`, and clean guest-vs-account cart persistence.
- **Modify** `client/src/App.tsx` — Wire `AuthProvider` + `AppContent`:
  - Add subtle header **Sign in** chip (guest) / user profile chip (signed in) next to the theme toggle (strictly 3 bottom nav tabs unchanged).
  - Hydrate account cart, `last_postal_code`, meals, and preferences on sign-in (discarding local guest cart after confirmation if non-empty).
  - Persist cart mutations (debounced) and postal code updates to SQLite when signed in.
  - Handle Sign out cleanly (clear session, clear cart/postal state, reload public guest catalog).
- **Modify** `client/src/components/MealsTab.tsx` — Restrict Edit/Delete buttons to menus owned by the signed-in user (or static preview), show guest CTA in `My Menus` tab, and pass auth guard callbacks.
- **Modify** `client/src/components/NewMenuModal.tsx` — Trigger contextual login prompt when a guest clicks `Private (Only Me)` or submits `Save Menu` / `Save Changes`.
- **Modify** `client/src/components/IngredientsTab.tsx` — Trigger contextual login prompt when a guest clicks a preferred brand SKU or saves a custom pack price.
- **Modify** `client/src/components/RunPlanOverlay.tsx` — Accept hydrated account `postalCode` + `onPostalCodeUsed` callback so logged-in users automatically get and persist their last-used 6-digit Singapore postal code across devices.
- **Modify** `client/src/styles/global.css` — Add Material 3 Expressive styles for header auth chip, user avatar badge, auth prompt modal, and guest-cart warning box using existing CSS variables only (zero hardcoded hex/rgba).

### Infrastructure, Docs & Tests
- **Modify** `.env.example` — Add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, and optional `SUPABASE_JWKS_URL`.
- **Modify** `docker-compose.yml` — Pass `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`, `SUPABASE_JWKS_URL` through to `app` container environment.
- **Create** `docs/auth-cloudflare-setup.md` — Step-by-step Cloudflare Tunnel (HTTPS) + Google Cloud OAuth + Supabase Auth + TrueNAS SCALE `.env` setup guide.
- **Modify** `README.md` — Document Guest-First Google Social Login, SQLite state persistence, and link to `docs/auth-cloudflare-setup.md`.
- **Modify** `tests/api-runplan.test.ts` — Authenticate protected menu/preference test calls with signed test JWTs while keeping guest browsing & Run Plan tests unauthenticated.
- **Create** `tests/auth-persistence.test.ts` — Comprehensive automated tests covering:
  - Guest-first access (`GET /api/meals`, `GET /api/ingredients`, `POST /api/run-plan`) with zero auth.
  - Strict 401 enforcement on unauthenticated/invalid/expired JWTs for `/api/me/*`, `POST/PATCH/DELETE /api/meals`, `PUT /api/ingredients/:id/preference`.
  - Strict JWT identity-only extraction (spoofed `user_id`/`author_id` ignored, custom state claims ignored).
  - Ownership checks (User B cannot read User A's private menus, cannot edit/delete User A's menus -> 403, cannot overwrite User A's preferences).
  - `GET/PUT /api/me/state` (6-digit SG postal code validation + persistence).
  - `GET/PUT /api/me/cart` (meal + individual item persistence, hydration, cross-user isolation, reset-on-login semantics).
  - Asymmetric JWKS + symmetric HS256 JWT verification paths.
  - `/api/auth/config` never leaks `SUPABASE_JWT_SECRET`.

## 2. Existing Code Reused
- `isValidSgPostalCode` from `@sg-grocer/shared` for validating `user_state.last_postal_code`.
- `loadCatalogFromDb` from `server/src/services/runPlanner.ts` for hydrating user preferences and cart items.
- Existing Material 3 Expressive CSS tokens (`tokens.css` & `global.css`) for modal sheets, tonal chips, alerts, and buttons.
- Existing `IS_STATIC_PREVIEW` + `staticAdapter.ts` path preserved so GitHub Pages static preview continues working offline without Supabase.

## 3. Dependencies
- **`jose` (`server/package.json`)**: Lightweight, zero-dependency, ESM-native JWT/JWK verification supporting both Supabase legacy HS256 secrets and modern asymmetric ES256/RS256 JWKS keys.
- **`@supabase/supabase-js` (`client/package.json`)**: Official Supabase Auth client required by PRD Phase 3 for Google OAuth PKCE redirect handling and automatic token refresh.

## 4. Edge Cases & Error Handling
- **Prebuilt GHCR Docker image + runtime `.env`:** Client loads `SUPABASE_URL` and `SUPABASE_ANON_KEY` at runtime from `GET /api/auth/config`, so TrueNAS SCALE users don't need to rebuild the image to enable Google login.
- **Unconfigured Supabase:** App remains 100% usable in guest mode; clicking Sign in displays a clear setup notice pointing to `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `.env` instead of crashing.
- **Guest cart hydration race condition:** Client suppresses `PUT /api/me/cart` writes until `GET /api/me/cart` finishes hydrating on login, ensuring local guest cart never overwrites SQLite account cart.
- **OAuth redirect with unconfirmed non-empty guest cart:** If a user lands back authenticated while a non-empty guest cart exists without prior confirmation, client pauses hydration and prompts before discarding guest cart.
- **Deleted custom menu in saved cart:** Deleting a custom menu also cleans up matching `cart_items` rows in SQLite and syncs client cart state.
- **Invalid/expired JWT:** Protected routes return HTTP `401`; optional guest routes treat invalid tokens gracefully or allow guest browsing without crashing.

## 5. Verification Commands
```bash
npm run typecheck
npm run lint
npm test
npm run build
VITE_STATIC_MODE=true npm run build -w client
docker compose config
```

## 6. Rollback / Branch Strategy
- All changes committed exclusively on dedicated branch `agent/sg-grocery-macro-helper-auth`.
- Never commit directly to `main`.
