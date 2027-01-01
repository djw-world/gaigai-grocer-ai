import type Database from 'better-sqlite3';
import {
  computePackBreakdown,
  round2,
  type IngredientWithProducts,
  type PackBreakdownItem,
  type Product,
  type RunPlanRequest,
  type RunPlanResponse,
  type StoreBranch,
  type StoreStop,
  type StoreTag,
  type UserIngredientPreference,
} from '@sg-grocer/shared';
import { haversineDistanceM, type OneMapService } from './onemap.js';

interface StoreRow {
  id: string;
  chain_name: string;
  branch_name: string;
  store_tag: StoreTag;
  lat: number;
  lng: number;
  address: string;
  postal_code: string | null;
  source: string;
}

/**
 * Chain-level stockability matrix:
 * - general_supermarket covers all standard supermarket staples (and can satisfy wet_market items
 *   unless the user explicitly needs wet-market-only produce, minimizing unnecessary trips;
 *   however items tagged specialty_baking_health or japanese_asian require their dedicated chains).
 * - wet_market items split to the nearest NEA Wet Market only if within reasonable proximity (<= 2.5km),
 *   otherwise they consolidate cleanly into the nearest general_supermarket to avoid unnecessary detours.
 */
function buildGoogleMapsUrl(
  origin: { lat: number; lng: number },
  dest: StoreBranch,
  mode: RunPlanRequest['mode']
): string {
  const travelmode =
    mode === 'walk'
      ? 'walking'
      : mode === 'cycle'
        ? 'bicycling'
        : mode === 'pt'
          ? 'transit'
          : 'driving';

  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${dest.lat},${dest.lng}`,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function loadCatalogFromDb(
  db: Database.Database,
  userId: string | null = null
): {
  ingredientsById: Map<string, IngredientWithProducts>;
  productsById: Map<string, Product>;
} {
  const ingredientRows = db
    .prepare<[], {
      id: string;
      name: string;
      category: string;
      default_store_tag: StoreTag;
      macros_per_100g: string;
      default_pack_size_g: number;
      default_pack_price_sgd_min: number;
      default_pack_price_sgd_max: number;
      source: string;
      macros_updated_at: string;
      price_updated_at: string;
      updated_at: string;
    }>(`SELECT * FROM ingredients`)
    .all();

  const productRows = db
    .prepare<[], {
      id: string;
      canonical_ingredient_id: string;
      brand: string;
      name: string;
      pack_size_g: number;
      pack_price_sgd_min: number;
      pack_price_sgd_max: number;
      barcode: string | null;
      store_tags: string;
      macros_per_100g_override: string | null;
      verified: number;
      updated_at: string;
    }>(`SELECT * FROM products`)
    .all();

  const prefRows = userId
    ? db
        .prepare<string, UserIngredientPreference>(
          `SELECT user_id, canonical_ingredient_id, preferred_product_id, custom_price_sgd, updated_at
           FROM user_ingredient_preferences WHERE user_id = ?`
        )
        .all(userId)
    : [];

  const prefsByIng = new Map<string, UserIngredientPreference>();
  for (const p of prefRows) {
    prefsByIng.set(p.canonical_ingredient_id, p);
  }

  const productsById = new Map<string, Product>();
  const productsByIng = new Map<string, Product[]>();

  for (const row of productRows) {
    const product: Product = {
      id: row.id,
      canonical_ingredient_id: row.canonical_ingredient_id,
      brand: row.brand,
      name: row.name,
      pack_size_g: row.pack_size_g,
      pack_price_sgd_min: row.pack_price_sgd_min,
      pack_price_sgd_max: row.pack_price_sgd_max,
      barcode: row.barcode,
      store_tags: JSON.parse(row.store_tags) as StoreTag[],
      macros_per_100g_override: row.macros_per_100g_override
        ? JSON.parse(row.macros_per_100g_override)
        : null,
      verified: row.verified === 1,
      updated_at: row.updated_at,
    };
    productsById.set(product.id, product);
    const list = productsByIng.get(product.canonical_ingredient_id) ?? [];
    list.push(product);
    productsByIng.set(product.canonical_ingredient_id, list);
  }

  const ingredientsById = new Map<string, IngredientWithProducts>();
  for (const row of ingredientRows) {
    ingredientsById.set(row.id, {
      id: row.id,
      name: row.name,
      category: row.category,
      default_store_tag: row.default_store_tag,
      macros_per_100g: JSON.parse(row.macros_per_100g),
      default_pack_size_g: row.default_pack_size_g,
      default_pack_price_sgd_min: row.default_pack_price_sgd_min,
      default_pack_price_sgd_max: row.default_pack_price_sgd_max,
      source: row.source,
      macros_updated_at: row.macros_updated_at,
      price_updated_at: row.price_updated_at,
      updated_at: row.updated_at,
      products: productsByIng.get(row.id) ?? [],
      preference: prefsByIng.get(row.id) ?? null,
    });
  }

  return { ingredientsById, productsById };
}

/**
 * Generates a deduplicated, distance-first multi-store Singapore grocery Run Plan.
 */
export async function generateRunPlan(
  db: Database.Database,
  onemap: OneMapService,
  req: RunPlanRequest
): Promise<RunPlanResponse> {
  const warnings: string[] = [];

  // 1. Geocode 6-digit Singapore postal code
  const origin = await onemap.geocodePostalCode(req.postal_code);
  if (origin.geocode_source === 'postal_sector_fallback') {
    warnings.push(
      'OneMap geocoding was unreachable; using Singapore postal-sector centre coordinates.'
    );
  }

  // 2. Flatten & deduplicate cart items into whole retail packs
  const catalog = loadCatalogFromDb(db, req.user_id ?? null);
  const packBreakdown = computePackBreakdown(
    req.meals.map((m) => ({
      servings: m.servings,
      items: m.items.map((i) => ({
        canonical_ingredient_id: i.canonical_ingredient_id,
        ingredient_name: catalog.ingredientsById.get(i.canonical_ingredient_id)?.name ?? i.canonical_ingredient_id,
        serving_qty_g: i.serving_qty_g,
        preferred_product_id: i.preferred_product_id ?? null,
      })),
    })),
    req.individual_items.map((i) => ({
      canonical_ingredient_id: i.canonical_ingredient_id,
      serving_qty_g: i.serving_qty_g,
      preferred_product_id: i.preferred_product_id ?? null,
    })),
    catalog
  );

  if (packBreakdown.items.length === 0) {
    throw new Error('Your cart has no recognised ingredients to plan a grocery run.');
  }

  // 3. Load store branches and find nearest capable branch per required store tag
  const stores = db.prepare<[], StoreRow>(`SELECT * FROM store_branches`).all();
  const findNearestByTag = (tag: StoreTag): { store: StoreBranch; distanceM: number } | null => {
    let best: { store: StoreBranch; distanceM: number } | null = null;
    for (const s of stores) {
      if (s.store_tag !== tag) continue;
      const dist = haversineDistanceM(origin.lat, origin.lng, s.lat, s.lng);
      if (!best || dist < best.distanceM) {
        best = { store: s, distanceM: dist };
      }
    }
    return best;
  };

  // Group items by required store tag
  const itemsByTag = new Map<StoreTag, PackBreakdownItem[]>();
  for (const item of packBreakdown.items) {
    const list = itemsByTag.get(item.store_tag) ?? [];
    list.push(item);
    itemsByTag.set(item.store_tag, list);
  }

  // Distance-first consolidation:
  // If wet_market items exist and the nearest wet market is > 3km farther than the nearest supermarket,
  // consolidate into general_supermarket to avoid unnecessary extra trips.
  const primarySupermarket = findNearestByTag('general_supermarket');
  if (itemsByTag.has('wet_market') && primarySupermarket) {
    const nearestWet = findNearestByTag('wet_market');
    if (!nearestWet || nearestWet.distanceM > primarySupermarket.distanceM + 2500) {
      const wetItems = itemsByTag.get('wet_market') ?? [];
      const genItems = itemsByTag.get('general_supermarket') ?? [];
      itemsByTag.set('general_supermarket', [...genItems, ...wetItems]);
      itemsByTag.delete('wet_market');
    }
  }

  // Assign each remaining tag group to its closest physical branch
  const stopMap = new Map<string, { store: StoreBranch; distanceFromOriginM: number; items: PackBreakdownItem[] }>();
  for (const [tag, tagItems] of itemsByTag.entries()) {
    const candidate = findNearestByTag(tag) ?? primarySupermarket;
    if (!candidate) continue;

    const existing = stopMap.get(candidate.store.id);
    if (existing) {
      existing.items.push(...tagItems);
    } else {
      stopMap.set(candidate.store.id, {
        store: candidate.store,
        distanceFromOriginM: candidate.distanceM,
        items: [...tagItems],
      });
    }
  }

  // 4. Nearest-neighbor ordering starting from user's postal code
  const remaining = Array.from(stopMap.values());
  const ordered: typeof remaining = [];
  let currentPos = { lat: origin.lat, lng: origin.lng };

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((cand, idx) => {
      const d = haversineDistanceM(currentPos.lat, currentPos.lng, cand.store.lat, cand.store.lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    const [picked] = remaining.splice(bestIdx, 1);
    if (picked) {
      ordered.push(picked);
      currentPos = { lat: picked.store.lat, lng: picked.store.lng };
    }
  }

  // 5. Fetch OneMap route legs (or estimated fallback) for each sequential stop
  const stops: StoreStop[] = [];
  let prevPoint = { lat: origin.lat, lng: origin.lng, label: `Singapore ${origin.postal_code}` };
  let totalDistanceM = 0;
  let totalDurationS = 0;
  let anyEstimated = false;

  for (let i = 0; i < ordered.length; i++) {
    const entry = ordered[i]!;
    const leg = await onemap.getRouteLeg(
      prevPoint,
      { lat: entry.store.lat, lng: entry.store.lng, label: entry.store.branch_name },
      req.mode
    );
    if (leg.route_source === 'estimated') anyEstimated = true;

    totalDistanceM += leg.distance_m;
    totalDurationS += leg.duration_s;

    const subMin = round2(entry.items.reduce((acc, it) => acc + it.subtotal_sgd_min, 0));
    const subMax = round2(entry.items.reduce((acc, it) => acc + it.subtotal_sgd_max, 0));
    const subAvg = round2((subMin + subMax) / 2);

    stops.push({
      stop_number: i + 1,
      store: entry.store,
      distance_from_origin_m: entry.distanceFromOriginM,
      leg_from_previous: leg,
      items: entry.items.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name)),
      subtotal_sgd_min: subMin,
      subtotal_sgd_max: subMax,
      subtotal_sgd_avg: subAvg,
      google_maps_url: buildGoogleMapsUrl(prevPoint, entry.store, req.mode),
    });

    prevPoint = { lat: entry.store.lat, lng: entry.store.lng, label: entry.store.branch_name };
  }

  if (anyEstimated) {
    if (onemap.isConfigured?.()) {
      const authErr = onemap.getLastAuthError?.();
      warnings.push(
        authErr
          ? `Showing estimated route paths & ETAs (OneMap auth issue: ${authErr}).`
          : 'Showing estimated route paths & ETAs (OneMap Routing API was temporarily unavailable).'
      );
    } else {
      warnings.push(
        'Showing estimated route paths & ETAs (configure ONEMAP_EMAIL and ONEMAP_PASSWORD in .env for live OneMap Routing API paths).'
      );
    }
  }

  return {
    origin,
    mode: req.mode,
    stops,
    pack_breakdown: packBreakdown,
    total_distance_m: totalDistanceM,
    total_duration_s: totalDurationS,
    total_sgd_min: packBreakdown.total_sgd_min,
    total_sgd_max: packBreakdown.total_sgd_max,
    total_sgd_avg: packBreakdown.total_sgd_avg,
    route_source: anyEstimated ? 'estimated' : 'onemap',
    warnings,
  };
}
