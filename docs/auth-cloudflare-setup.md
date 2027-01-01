# Google Social Login Setup (Supabase Auth + Cloudflare Tunnel HTTPS)

GaiGai Grocer uses a **guest-first** flow: visitors can browse seeded Singapore meals, search ingredients, build a local cart, and generate OneMap grocery Run Plans with zero login wall.

When you configure **Supabase Auth (Google OAuth only)** and expose your TrueNAS SCALE / Docker instance over HTTPS using **Cloudflare Tunnel** (or another TLS reverse proxy), users can sign in with Google to persist and sync their:

- Custom & edited menus (`private` or `public`, enforced by `user_id` ownership)
- Preferred Singapore brands/SKUs and custom pack prices (`user_ingredient_preferences`)
- Active grocery cart (`cart_items`)
- Last-used 6-digit Singapore postal code (`user_state`)

> **Architecture note:** Supabase JWTs carry **identity claims only** (`sub` as `user_id` and `email`). All mutable app data remains in your local SQLite database (`/data/grocery.db`) keyed by `user_id`. No Supabase Postgres database migration is required.

---

## Step 1 — Expose Your App Over HTTPS via Cloudflare Tunnel

Google OAuth requires HTTPS redirect URLs on your domain (e.g. `https://grocer.yourdomain.com`).

1. In the **Cloudflare Zero Trust Dashboard**, go to **Networks → Tunnels** and create (or reuse) a tunnel running on your TrueNAS SCALE / Docker host (`cloudflared`).
2. Add a **Public Hostname** route:
   - **Subdomain / Domain:** `grocer.yourdomain.com`
   - **Service Type:** `HTTP`
   - **URL:** `http://<truenas-lan-ip>:3000` (or `http://sg-grocery-macro-helper:3000` if `cloudflared` shares the same Docker network)
3. Verify `https://grocer.yourdomain.com/api/health` returns `{"status":"ok", ...}`.
   - The Express backend sets `trust proxy = 1` automatically so reverse-proxy forwarding headers work cleanly behind Cloudflare Tunnel.

---

## Step 2 — Configure Google OAuth in Google Cloud Console

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Configure the **OAuth consent screen** (External or Internal) with your app name (e.g. `GaiGai Grocer`) and authorized domain (`yourdomain.com` and `supabase.co`).
3. Create an **OAuth 2.0 Client ID** (Application type: **Web application**):
   - **Authorized JavaScript origins:**
     - `https://grocer.yourdomain.com`
   - **Authorized redirect URIs:**
     - `https://<your-project-ref>.supabase.co/auth/v1/callback`
     *(If self-hosting Supabase Auth on your own domain, use `https://<your-supabase-domain>/auth/v1/callback`.)*
4. Copy the **Client ID** and **Client Secret**.

---

## Step 3 — Enable Google Provider in Supabase Auth

1. Open your Supabase project dashboard → **Authentication → Providers → Google**.
2. Toggle **Google** ON and paste your Google **Client ID** and **Client Secret**. Leave all other providers (Apple, GitHub, Facebook, Email/Password) disabled if you want Google-only auth.
3. Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://grocer.yourdomain.com`
   - **Redirect URLs:** add:
     - `https://grocer.yourdomain.com`
     - `https://grocer.yourdomain.com/**`
     - *(Optional for local dev)* `http://localhost:5173`
4. Copy your project keys from **Project Settings → API** (and **JWT Keys**):
   - **Project URL** → `SUPABASE_URL` (e.g. `https://<project-ref>.supabase.co`)
   - **Anon / Publishable Key** → `SUPABASE_ANON_KEY`
   - **JWT Secret** (for legacy HS256 projects) → `SUPABASE_JWT_SECRET`
     - *Note:* If your Supabase project uses modern asymmetric ECC (`ES256` / `RS256`) JWT signing keys, the backend automatically verifies signatures against `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` (or an explicit `SUPABASE_JWKS_URL`).

---

## Step 4 — Inject `.env` into Docker Compose / TrueNAS SCALE

You do **not** need to rebuild the GHCR Docker image. The server exposes public `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the frontend at runtime via `GET /api/auth/config` while keeping `SUPABASE_JWT_SECRET` strictly server-side.

Add these variables to your `.env` (or TrueNAS SCALE Custom App environment variables):

```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-supabase-anon-key>
SUPABASE_JWT_SECRET=<your-supabase-jwt-secret>
```

Restart the container:

```bash
docker compose up -d
```

Verify auth readiness:

```bash
curl https://grocer.yourdomain.com/api/health
# Expect: "auth_configured": true

curl https://grocer.yourdomain.com/api/auth/config
# Expect: {"enabled":true,"provider":"google","supabase_url":"...","supabase_anon_key":"..."}
```

---

## Reset-on-Login & Guest Behavior

- **Guest mode:** Users land directly on `Meals`, `Ingredients`, and `Cart`. Guest cart and postal code live in `localStorage`.
- **Contextual sign-in:** Attempting to save/edit a custom menu, toggle `Private (Only Me)` visibility, or save a preferred brand/custom price opens the **Sign in with Google** prompt.
- **Guest cart reset on sign-in:** If a guest has items in their local cart when signing in, the UI displays an explicit confirmation warning that their local guest cart will be discarded and replaced by the account's last saved SQLite cart and postal code.
- **Sign out:** Clears the Supabase session and returns cleanly to guest mode without leaking private menus, preferences, or cart items.
