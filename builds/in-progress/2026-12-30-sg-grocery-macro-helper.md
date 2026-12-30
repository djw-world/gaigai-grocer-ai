# **PRD: SG Grocery Run & Macro Helper**

* Date: 2026-12-30  
* Slug: sg-grocery-macro-helper  
* Status: Approved

# **1\. Problem**

Home cooks in Singapore who track macros face two connected friction points: figuring out which nearby stores carry a full ingredient list without unnecessary multi-store trips, and quickly estimating the protein, carbs, and fat of a home-cooked meal without weighing every gram. Current tools split these tasks across separate recipe sites, macro trackers, and map apps, forcing manual cross-referencing.

# **2\. Success Criteria**

* **3-Tab Linear Flow:** App opens with exactly three bottom navigation tabs (`Meals`, `Ingredients`, `Cart`). No `Run Plan` tab exists in the primary navigation bar; the grocery run plan launches exclusively as a full-screen overlay from the sticky **"Ready for your grocery run? \-\> Let's do it\!"** CTA card inside `Cart`.  
* **Accurate Per-Meal Macros & Clean Cart:** Adding a meal calculates rough per-serving macros (`P / C / F` and kcal) using recipe-level `serving_qty_g` (never retail pack weight). The `Cart` groups items by meal (plus an `Added individually` bucket), displays clean recipe quantities without the word "used", omits any combined cart-wide macro sum, and includes a collapsed-by-default **Pack Breakdown** card (`needed` \-\> `Buy X x Yg pack` \+ `~Zg left over`).  
* **Deduplicated Multi-Store Map Route (Run Plan Overlay):** Entering a 6-digit Singapore postal code flattens and deduplicates quantities across all cart meals into `packs_to_buy = ceil(total_needed_g / pack_size_g)`, assigns items to the closest capable store chain (splitting specialty items like oat flour to the nearest secondary store only when needed), renders an interactive OneMap Singapore map with polyline routes (`walk`, `drive`, `cycle`, `pt`) and clickable store pins showing checkable item lists, checkout SGD subtotals, and "Open in Google Maps" links.  
* **Scalable Two-Tier Ingredient & Brand Schema:** Database separates canonical generic `ingredients` from branded `products` (SKUs linked via `canonical_ingredient_id`) plus per-user `user_ingredient_preferences`. Repeated lookups hit the local SQLite cache (`cache_hit = true`) with 0 LLM tokens consumed.  
* **Manual Custom Menus:** Users can create custom menus by manually adding ingredients (no LLM breakdown required) with a `private` or `public` visibility toggle so shared menus can be added straight to the cart.  
* **Self-Hosted Deployment:** Runs locally via Docker Compose on TrueNAS SCALE using local Ollama (`ornith:9b`) for cache misses only, with persistent SQLite storage.

# **3\. Scope**

## **In Scope (v1)**

* **Navigation & Core UX (3-Tab Flow):**  
  * `Meals` tab: Browse starter seeded SG meals (\~15–20 common dishes) with basic style filters (e.g., High-Protein, Quick, Breakfast, Asian/Western), plus **\+ New Menu** to manually create `private` or `public` custom menus.  
  * `Ingredients` tab: Search canonical ingredients (and optional linked branded products) to add directly to the Cart.  
  * `Cart` tab: Grouped by Meal (+ `Added individually` bucket). Shows clean recipe quantities (`150g Chicken Breast`, `90g Jasmine Rice`) and per-meal rough macros (`P / C / F`). No combined checkout macro total. Includes a **collapsed-by-default Pack Breakdown card** (`needed` vs. `left over`) and the sticky **"Ready for your grocery run? \-\> Let's do it\!"** CTA card.  
* **Run Plan Overlay (Priority 1 — Core Wedge):**  
  * Full-screen modal triggered from Cart.  
  * Singapore 6-digit postal code input (no multi-country selector in v1).  
  * Deduplicates `total_needed_g` across all meals into whole retail packs (`packs_to_buy`).  
  * Interactive OneMap Singapore basemap (MapLibre GL / Leaflet) with OneMap Routing API polyline paths (`walk`, `drive`, `cycle`, `pt`).  
  * Distance-first grouping across SG store chains (`general_supermarket`, `specialty_baking_health`, `japanese_asian`, `wet_market`), linking out to Google Maps per stop.  
  * Checkout/pack price display in SGD (rough average/range).  
* **Two-Tier Data Model & Caching Layer:**  
  * `ingredients` (canonical generic): `id`, `name`, `default_store_tag`, `macros_per_100g`, `updated_at`.  
  * `products` (branded SKUs): `id`, `canonical_ingredient_id`, `brand`, `pack_size_g`, `pack_price_sgd_min`, `pack_price_sgd_max`, `barcode`, `store_tags`, `macros_per_100g_override`, `verified`, `updated_at`.  
  * `user_ingredient_preferences`: `user_id`, `canonical_ingredient_id`, `preferred_product_id`, `custom_price_sgd`.  
  * Local SQLite persistent cache (30-day TTL for prices, 180-day TTL for macros). Batch uncached lookups into a single local Ollama (`ornith:9b`) call.  
* **Data Sources for v1 Seeding:**  
  * Store locations: OpenStreetMap (Overpass API) for Singapore chain branches \+ NEA Hawker Centres / Markets GeoJSON (`data.gov.sg`).  
  * Macros baseline: HPB Singapore Food Insights Database (SG FoodID) \+ USDA baselines.  
  * Stockability & starter prices: Curated v1 seed JSON (\~150–200 SG staples \+ \~15–20 starter meals) with chain-level tags and rough SGD pack prices.

## **Out of Scope (v1)**

* Multi-country / non-Singapore postal codes.  
* Live supermarket SKU scraping or real-time shelf inventory APIs.  
* Takeout / ready-to-eat price comparison badge (parked as future idea).  
* Aisle-by-aisle in-store sorting.  
* Combined cart-wide checkout macro totals.  
* LLM-based dish-to-ingredient breakdown for custom menus.  
* Barcode camera scanning and automated Open Food Facts sync (schema is ready for v2).  
* Raw-to-cooked weight loss / oil absorption math.

# **4\. Constraints**

* **Target repo / path:** `/projects/sg-grocery-macro-helper`  
* **Tech stack:**  
  * Frontend: Mobile-first responsive web app / PWA (React \+ Vite or Next.js \+ Tailwind, MapLibre GL / Leaflet with OneMap Singapore tiles).  
  * Backend & Cache: Node.js or FastAPI \+ SQLite (file-backed Docker volume).  
  * Location & Routing: OneMap Singapore basemap tiles \+ Routing API (free registered token, auto-refreshed every 3 days) \+ Overpass API (OpenStreetMap) for branch coordinates.  
  * LLM Layer: Self-hosted local Ollama (`ornith:9b`) over LAN/container networking for cache misses only.  
* **Environment:** Portable Docker Compose setup for self-hosting on TrueNAS SCALE (with local Windows Docker compatibility).  
* **Security & permissions:** No hardcoded API keys or OneMap tokens; all credentials configured via `.env`.

# **5\. Phased Build Plan**

* **Phase 1 — Foundation:** Docker Compose scaffolding, SQLite schema (`ingredients`, `products`, `user_ingredient_preferences`, `menus`, `menu_items`), seed script (\~150–200 SG staples \+ \~15–20 starter meals \+ chain-level stockability matrix), OneMap geocoding/routing wrapper, and Ollama (`ornith:9b`) batch-lookup adapter.  
* **Phase 2 — Core Build:**  
  * 3-tab mobile UI (`Meals`, `Ingredients`, `Cart`) with manual custom menu builder (`private | public`).  
  * Serving-vs-pack calculation engine: per-meal rough macros from `serving_qty_g`, deduplicated `packs_to_buy` and leftovers in the collapsible **Pack Breakdown** card.  
  * Full-screen **Run Plan** overlay with interactive OneMap route view, clickable store pins, checkable pack lists, and Google Maps handoff links.  
* **Phase 3 — Polish & End-to-End Testing:** Cache-hit verification tests (0 LLM calls on repeat lookups), unit tests for `serving_qty_g` vs. `pack_size_g` deduplication math, edge-case handling (unknown ingredients, unmapped postal codes, Ollama timeouts), mobile viewport QA, linting, typechecks, and deployment README.

# **6\. Open Questions (Resolved)**

1. **LLM Provider Default (Resolved):** Use self-hosted local Ollama (`ornith:9b`) on TrueNAS SCALE for cache misses only. No cloud LLM API required for v1.  
2. **Grocery Store Data Source (Resolved):** Curated chain-level stockability matrix paired with OpenStreetMap (Overpass API) and NEA GeoJSON for real branch coordinates, rendered via OneMap Singapore basemap \+ Routing API.  
3. **Price Display (Resolved):** Show checkout/pack price in SGD (approximate average/range) inside the Pack Breakdown and Run Plan.  
4. **Custom Menu Flow (Resolved):** Manual ingredient entry by users (no LLM breakdown) with `private | public` visibility toggle.  
5. **Brand Scalability (Resolved):** Two-tier schema (`ingredients` canonical generic \+ `products` branded SKUs \+ `user_ingredient_preferences`) so brands and future Open Food Facts imports plug in without refactoring recipes or cart math.

