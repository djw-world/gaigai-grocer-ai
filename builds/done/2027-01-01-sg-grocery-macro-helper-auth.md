# PRD: Guest-First Google Social Login & User State Persistence

- **Date:** 2027-01-01
- **Slug:** `sg-grocery-macro-helper-auth`
- **Status:** Approved / Locked
- **Source:** https://docs.google.com/document/d/126hyrezbxD7esx5gXHkWE0b9ecyCqKcv/edit

## 1. Problem
With the core 3-tab app and the **edit added menu** enhancement implemented, **SG Grocery Run & Macro Helper** currently lacks user accounts and cross-device persistence. Users need a low-friction way to save custom/edited menus, ingredient brand preferences, their active cart, and their last-used Singapore postal code without breaking the frictionless guest-first MVP experience.

## 2. Success Criteria
* **Guest-First Flow (No Login Wall):** Users land directly on the 3-tab interface (`Meals`, `Ingredients`, `Cart`) without being forced to sign in. Browsing seeded meals, searching ingredients, building a cart, and launching the **Run Plan Overlay** work fully as a guest.
* **Google OAuth via Supabase Auth:** Clicking **"Sign in with Google"** (accessible from a subtle profile/header control or triggered when saving/editing a private/custom menu or syncing preferences) authenticates via **Supabase Auth** (Google OAuth only) over HTTPS through Cloudflare Tunnel/reverse proxy.
* **Strict JWT vs. SQLite Separation:** JWT tokens contain identity claims only (`user_id` / `sub`, `email`). All mutable user state is persisted in local **SQLite** keyed by `user_id`—never embedded in the JWT.
* **Full Account State Persistence:** Logged-in users have the following persisted and hydrated from SQLite:
  * Custom & edited `menus` (including the **edit added menu** feature and `private` | `public` visibility).
  * `user_ingredient_preferences` (preferred brands/SKUs, custom prices).
  * Active `cart` items and quantities.
  * Last-used 6-digit Singapore postal code.
* **Reset-on-Login Behavior:** When a guest signs in, their local guest Cart is **discarded and replaced** with the last saved Cart and state associated with their `user_id` in SQLite (with a clear confirmation prompt if their guest cart is non-empty).

## 3. Scope

### In Scope (v1)
* **Auth Provider:** Supabase Auth (Google OAuth provider only; configured via `.env`).
* **HTTPS Exposure Requirement:** Documented Cloudflare Tunnel / reverse proxy setup for the user's domain so Google OAuth redirect URIs (`https://<domain>/auth/v1/callback` or Supabase Cloud callback URL) resolve cleanly over HTTPS.
* **Backend JWT Middleware:** Node.js / FastAPI middleware to verify Supabase JWTs on authenticated routes and extract `user_id`.
* **SQLite Schema Additions / Updates:**
  * `user_state` table: `user_id` (PK), `last_postal_code` (6-digit SG string, nullable), `updated_at`.
  * `user_carts` / `cart_items` table keyed by `user_id`.
  * Enforce `user_id` ownership checks on `menus` (create/edit/delete/private read) and `user_ingredient_preferences`.
* **Frontend Auth Triggers & UX:**
  * Header/profile icon or subtle **"Sign in"** chip (does not add a 4th bottom tab; strictly preserves the 3-tab linear flow).
  * Contextual login prompt when a guest attempts to: save a new custom menu, edit an added menu, toggle `private` visibility, or save a preferred brand/price.
  * Non-empty guest cart warning modal before resetting to the account's saved cart on login.
  * Sign out button (clears session and returns to clean guest mode).

### Out of Scope (v1)
* Apple, GitHub, Facebook, or email/password/magic-link login (Google OAuth only).
* Merging guest cart items into an existing logged-in account cart (reset to last saved instead).
* Storing cart, menu, or preference payloads inside JWT claims.
* Full PostgreSQL migration / moving app data into Supabase Database (all app data stays in local SQLite).
* Multi-user shared/collaborative menu editing.

## 4. Constraints
* **Target repo / path:** `/projects/sg-grocery-macro-helper` (mapped to `djw-world/gaigai-grocer-ai`)
* **Networking:** TrueNAS SCALE app must sit behind Cloudflare Tunnel or reverse proxy with HTTPS on the user's custom domain for Google OAuth callbacks.
* **Environment Variables:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_SECRET` (or JWKS endpoint) injected via `.env`—no hardcoded keys.
* **UI Constraint:** Exactly 3 bottom navigation tabs (`Meals`, `Ingredients`, `Cart`) remain unchanged.

## 5. Phased Build Plan
* **Phase 1 — Infrastructure & Auth Setup:** Configure Cloudflare Tunnel / HTTPS domain routing, enable Google OAuth in Supabase project, configure redirect URLs (`https://<domain>`), and add Supabase env vars to Docker Compose `.env`.
* **Phase 2 — Backend Persistence & JWT Verification:** Add JWT verification middleware to backend, add `user_state` and `cart_items` SQLite tables keyed by `user_id`, add ownership guards on custom/edited `menus` and `user_ingredient_preferences`, and expose `GET/PUT /api/me/state` and `GET/PUT /api/me/cart` endpoints.
* **Phase 3 — Frontend Guest-First Auth Flow:** Integrate `@supabase/supabase-js` Google login trigger, preserve guest browsing/cart in `localStorage` until login, implement the contextual login prompt on protected actions (save/edit menu, private toggle, save preferences), and implement the reset-to-account-state flow on login with non-empty guest cart confirmation.
* **Phase 4 — Verification:** Verify guest flow works without login, test Google OAuth round-trip over HTTPS domain, confirm JWT contains identity claims only, verify guest-to-login cart reset behavior, and verify cross-device persistence for menus, preferences, cart, and postal code.

## 6. Open Questions (Resolved)
1. **Guest vs. Forced Login (Resolved):** Guest-first; login prompted only for saving/editing menus or syncing preferences/cart.
2. **Social Provider (Resolved):** Google OAuth only.
3. **Auth Provider (Resolved):** Supabase Auth (chosen over AWS Cognito for simpler setup and developer experience).
4. **HTTPS / Domain (Resolved):** User has a domain and will front the app with Cloudflare Tunnel / reverse proxy.
5. **JWT vs. SQLite (Resolved):** Identity claims only in JWT; all state persisted in SQLite.
6. **Guest Cart on Login (Resolved):** Reset to the last saved state on the account.
