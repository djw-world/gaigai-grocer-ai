import {
  calculateItemMacros,
  calculateMealMacros,
  computePackBreakdown,
  getEffectiveMacrosPer100g,
  isValidSgPostalCode,
  round2,
  type Ingredient,
  type IngredientWithProducts,
  type Menu,
  type MenuItem,
  type MenuVisibility,
  type PackBreakdownItem,
  type Product,
  type ResolveIngredientsResponse,
  type RouteLeg,
  type RunPlanRequest,
  type RunPlanResponse,
  type StoreBranch,
  type StoreStop,
  type StoreTag,
  type TransportMode,
  type UserIngredientPreference,
} from '@sg-grocer/shared';
import {
  PREVIEW_INGREDIENTS,
  PREVIEW_MEALS,
  PREVIEW_PRODUCTS,
  PREVIEW_STORES,
  SG_POSTAL_SECTOR_CENTROIDS,
} from './staticPreviewData';

const USER_ID = 'local-user';
const STORAGE_CUSTOM_MENUS = 'gaigai_preview_custom_menus_v1';
const STORAGE_PREFS = 'gaigai_preview_prefs_v1';
const STORAGE_CUSTOM_INGS = 'gaigai_preview_custom_ings_v1';

interface StoredMenu {
  id: string;
  name: string;
  description: string;
  tags: string[];
  servings: number;
  visibility: MenuVisibility;
  created_at: string;
  updated_at: string;
  items: Array<{
    canonical_ingredient_id: string;
    preferred_product_id?: string | null;
    serving_qty_g: number;
  }>;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors in private browsing
  }
}

function buildCatalog(): {
  ingredients: IngredientWithProducts[];
  ingredientsById: Map<string, IngredientWithProducts>;
  productsById: Map<string, Product>;
  categories: string[];
} {
  const customIngs = readJsonStorage<Ingredient[]>(STORAGE_CUSTOM_INGS, []);
  const prefsRecord = readJsonStorage<Record<string, UserIngredientPreference>>(STORAGE_PREFS, {});

  const productsById = new Map<string, Product>();
  const productsByIng = new Map<string, Product[]>();
  for (const prod of PREVIEW_PRODUCTS) {
    productsById.set(prod.id, prod);
    const list = productsByIng.get(prod.canonical_ingredient_id) ?? [];
    list.push(prod);
    productsByIng.set(prod.canonical_ingredient_id, list);
  }

  const allRaw = [...PREVIEW_INGREDIENTS, ...customIngs];
  const ingredients: IngredientWithProducts[] = allRaw.map((ing) => ({
    ...ing,
    products: productsByIng.get(ing.id) ?? [],
    preference: prefsRecord[ing.id] ?? null,
  }));
  ingredients.sort((a, b) => a.name.localeCompare(b.name));

  const ingredientsById = new Map<string, IngredientWithProducts>();
  const categorySet = new Set<string>();
  for (const ing of ingredients) {
    ingredientsById.set(ing.id, ing);
    categorySet.add(ing.category);
  }

  return {
    ingredients,
    ingredientsById,
    productsById,
    categories: Array.from(categorySet).sort((a, b) => a.localeCompare(b)),
  };
}

function hydrateMenu(
  raw: {
    id: string;
    name: string;
    description: string;
    tags: string[];
    servings: number;
    visibility: MenuVisibility;
    author_id: string;
    is_seeded: boolean;
    created_at: string;
    updated_at: string;
    items: Array<{
      canonical_ingredient_id: string;
      preferred_product_id?: string | null;
      serving_qty_g: number;
      display_unit?: string;
      notes?: string;
    }>;
  },
  catalog: ReturnType<typeof buildCatalog>
): Menu {
  const hydratedItems: MenuItem[] = raw.items.map((item, idx) => {
    const ing = catalog.ingredientsById.get(item.canonical_ingredient_id);
    const preferredProductId =
      item.preferred_product_id ?? ing?.preference?.preferred_product_id ?? null;
    const preferredProduct = preferredProductId
      ? catalog.productsById.get(preferredProductId) ?? null
      : null;
    const effectiveMacros = ing
      ? getEffectiveMacrosPer100g(ing, preferredProduct)
      : { kcal: 120, protein_g: 6, carbs_g: 15, fat_g: 3 };

    return {
      id: `${raw.id}_item_${idx + 1}`,
      menu_id: raw.id,
      canonical_ingredient_id: item.canonical_ingredient_id,
      preferred_product_id: preferredProductId,
      serving_qty_g: item.serving_qty_g,
      display_unit: item.display_unit ?? null,
      notes: item.notes ?? null,
      sort_order: idx,
      ingredient_name: ing?.name ?? item.canonical_ingredient_id,
      default_store_tag: ing?.default_store_tag ?? 'general_supermarket',
      effective_macros_per_100g: effectiveMacros,
      item_macros: calculateItemMacros(item.serving_qty_g, effectiveMacros),
    };
  });

  const macrosPerServing = calculateMealMacros(
    hydratedItems.map((it) => ({
      serving_qty_g: it.serving_qty_g,
      macros_per_100g: it.effective_macros_per_100g ?? {
        kcal: 0,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
      },
    })),
    1
  );

  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    tags: raw.tags,
    servings: raw.servings,
    visibility: raw.visibility,
    author_id: raw.author_id,
    is_seeded: raw.is_seeded,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
    items: hydratedItems,
    macros_per_serving: macrosPerServing,
  };
}

export async function fetchMealsStatic(params?: {
  tag?: string;
  q?: string;
  visibility?: string;
}): Promise<Menu[]> {
  const catalog = buildCatalog();
  const storedCustom = readJsonStorage<StoredMenu[]>(STORAGE_CUSTOM_MENUS, []);

  const customHydrated = storedCustom.map((m) =>
    hydrateMenu({ ...m, author_id: USER_ID, is_seeded: false }, catalog)
  );
  const seededHydrated = PREVIEW_MEALS.map((m) =>
    hydrateMenu(
      {
        ...m,
        author_id: 'system',
        is_seeded: true,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      catalog
    )
  );

  let combined = [...customHydrated, ...seededHydrated];

  if (params?.tag && params.tag !== 'All') {
    const tagLower = params.tag.toLowerCase();
    combined = combined.filter((m) => m.tags.some((t) => t.toLowerCase() === tagLower));
  }
  if (params?.visibility) {
    combined = combined.filter((m) => m.visibility === params.visibility);
  }
  if (params?.q) {
    const q = params.q.trim().toLowerCase();
    combined = combined.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.items.some((i) => (i.ingredient_name ?? '').toLowerCase().includes(q))
    );
  }

  return combined;
}

export async function createCustomMenuStatic(payload: {
  name: string;
  description: string;
  tags: string[];
  servings: number;
  visibility: MenuVisibility;
  items: Array<{
    canonical_ingredient_id: string;
    preferred_product_id?: string | null;
    serving_qty_g: number;
  }>;
}): Promise<Menu> {
  const now = new Date().toISOString();
  const stored: StoredMenu = {
    id: `menu_custom_${Date.now()}`,
    name: payload.name.trim(),
    description: payload.description.trim(),
    tags: payload.tags,
    servings: Math.max(1, payload.servings),
    visibility: payload.visibility,
    created_at: now,
    updated_at: now,
    items: payload.items,
  };

  const existing = readJsonStorage<StoredMenu[]>(STORAGE_CUSTOM_MENUS, []);
  writeJsonStorage(STORAGE_CUSTOM_MENUS, [stored, ...existing]);

  const catalog = buildCatalog();
  return hydrateMenu({ ...stored, author_id: USER_ID, is_seeded: false }, catalog);
}

export async function updateCustomMenuStatic(
  menuId: string,
  payload: Partial<{
    name: string;
    description: string;
    tags: string[];
    servings: number;
    visibility: MenuVisibility;
    items: Array<{
      canonical_ingredient_id: string;
      preferred_product_id?: string | null;
      serving_qty_g: number;
    }>;
  }>
): Promise<Menu> {
  if (PREVIEW_MEALS.some((m) => m.id === menuId)) {
    throw new Error('Seeded starter menus cannot be modified');
  }

  const existing = readJsonStorage<StoredMenu[]>(STORAGE_CUSTOM_MENUS, []);
  const idx = existing.findIndex((m) => m.id === menuId);
  if (idx === -1) {
    throw new Error('Menu not found');
  }

  if (payload.items !== undefined && payload.items.length === 0) {
    throw new Error('Please add at least one ingredient to your menu.');
  }

  const current = existing[idx]!;
  const updated: StoredMenu = {
    ...current,
    name: payload.name !== undefined ? payload.name.trim() : current.name,
    description:
      payload.description !== undefined ? payload.description.trim() : current.description,
    tags: payload.tags !== undefined ? payload.tags : current.tags,
    servings:
      payload.servings !== undefined ? Math.max(1, payload.servings) : current.servings,
    visibility: payload.visibility !== undefined ? payload.visibility : current.visibility,
    items: payload.items !== undefined ? payload.items : current.items,
    updated_at: new Date().toISOString(),
  };

  const next = [...existing];
  next[idx] = updated;
  writeJsonStorage(STORAGE_CUSTOM_MENUS, next);

  const catalog = buildCatalog();
  return hydrateMenu({ ...updated, author_id: USER_ID, is_seeded: false }, catalog);
}

export async function deleteCustomMenuStatic(menuId: string): Promise<void> {
  const existing = readJsonStorage<StoredMenu[]>(STORAGE_CUSTOM_MENUS, []);
  writeJsonStorage(
    STORAGE_CUSTOM_MENUS,
    existing.filter((m) => m.id !== menuId)
  );
}

export async function fetchIngredientsStatic(params?: {
  q?: string;
  category?: string;
  store_tag?: string;
}): Promise<{ ingredients: IngredientWithProducts[]; categories: string[] }> {
  const catalog = buildCatalog();
  let filtered = catalog.ingredients;

  if (params?.category && params.category !== 'All') {
    filtered = filtered.filter((ing) => ing.category === params.category);
  }
  if (params?.store_tag && params.store_tag !== 'all') {
    filtered = filtered.filter((ing) => ing.default_store_tag === params.store_tag);
  }
  if (params?.q) {
    const q = params.q.trim().toLowerCase();
    filtered = filtered.filter(
      (ing) =>
        ing.name.toLowerCase().includes(q) ||
        ing.category.toLowerCase().includes(q) ||
        ing.products.some(
          (p) => p.brand.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
        )
    );
  }

  return { ingredients: filtered, categories: catalog.categories };
}

export async function resolveIngredientsStatic(
  queries: string[]
): Promise<ResolveIngredientsResponse> {
  const catalog = buildCatalog();
  const customIngs = readJsonStorage<Ingredient[]>(STORAGE_CUSTOM_INGS, []);
  const results: ResolveIngredientsResponse['results'] = [];
  let cacheHits = 0;

  for (const rawQuery of queries) {
    const query = rawQuery.trim();
    if (!query) continue;
    const norm = query.toLowerCase();

    const matched = catalog.ingredients.find(
      (ing) => ing.name.toLowerCase() === norm || ing.name.toLowerCase().includes(norm)
    );

    if (matched) {
      cacheHits += 1;
      results.push({
        query,
        ingredient: matched,
        cache_hit: true,
        llm_tokens_used: 0,
        resolution_source: 'cache',
      });
      continue;
    }

    const now = new Date().toISOString();
    const slug = norm.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item';
    const created: Ingredient = {
      id: `ing_preview_${slug}_${Date.now()}`,
      name: query,
      category: 'Pantry & Sauces',
      default_store_tag: 'general_supermarket',
      macros_per_100g: { kcal: 150, protein_g: 8, carbs_g: 18, fat_g: 4.5 },
      default_pack_size_g: 300,
      default_pack_price_sgd_min: 3.0,
      default_pack_price_sgd_max: 4.5,
      source: 'preview_fallback',
      macros_updated_at: now,
      price_updated_at: now,
      updated_at: now,
    };
    customIngs.push(created);
    results.push({
      query,
      ingredient: created,
      cache_hit: false,
      llm_tokens_used: 0,
      resolution_source: 'fallback',
    });
  }

  writeJsonStorage(STORAGE_CUSTOM_INGS, customIngs);

  return {
    results,
    cache_hits: cacheHits,
    ollama_calls: 0,
    total_llm_tokens_used: 0,
  };
}

export async function saveIngredientPreferenceStatic(
  ingredientId: string,
  payload: {
    preferred_product_id: string | null;
    custom_price_sgd: number | null;
  }
): Promise<UserIngredientPreference> {
  const pref: UserIngredientPreference = {
    user_id: USER_ID,
    canonical_ingredient_id: ingredientId,
    preferred_product_id: payload.preferred_product_id,
    custom_price_sgd: payload.custom_price_sgd,
    updated_at: new Date().toISOString(),
  };

  const prefsRecord = readJsonStorage<Record<string, UserIngredientPreference>>(STORAGE_PREFS, {});
  prefsRecord[ingredientId] = pref;
  writeJsonStorage(STORAGE_PREFS, prefsRecord);
  return pref;
}

function haversineDistanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function buildEstimatedLeg(
  from: { lat: number; lng: number; label: string },
  to: { lat: number; lng: number; label: string },
  mode: TransportMode
): RouteLeg {
  const straightM = haversineDistanceM(from.lat, from.lng, to.lat, to.lng);
  const detourFactor = mode === 'walk' ? 1.25 : mode === 'cycle' ? 1.28 : 1.35;
  const distanceM = Math.max(120, Math.round(straightM * detourFactor));
  const speedMps =
    mode === 'walk' ? 1.35 : mode === 'cycle' ? 4.2 : mode === 'pt' ? 6.5 : 10.5;
  const durationS = Math.max(60, Math.round(distanceM / speedMps) + (mode === 'pt' ? 240 : 0));

  const midLat = (from.lat + to.lat) / 2 + (to.lng - from.lng) * 0.08;
  const midLng = (from.lng + to.lng) / 2 - (to.lat - from.lat) * 0.08;

  return {
    from_label: from.label,
    to_label: to.label,
    mode,
    distance_m: distanceM,
    duration_s: durationS,
    coordinates: [
      [from.lat, from.lng],
      [midLat, midLng],
      [to.lat, to.lng],
    ],
    route_source: 'estimated',
  };
}

function buildGoogleMapsUrl(
  origin: { lat: number; lng: number },
  dest: StoreBranch,
  mode: TransportMode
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

export async function fetchRunPlanStatic(
  payload: Omit<RunPlanRequest, 'user_id'>
): Promise<RunPlanResponse> {
  const postal = payload.postal_code.trim();
  if (!isValidSgPostalCode(postal)) {
    throw new Error('Please enter a valid 6-digit Singapore postal code (e.g. 310123).');
  }

  const sector = postal.slice(0, 2);
  const centroid = SG_POSTAL_SECTOR_CENTROIDS[sector] ?? {
    lat: 1.3521,
    lng: 103.8198,
    area: 'Singapore',
  };

  const origin = {
    postal_code: postal,
    lat: centroid.lat,
    lng: centroid.lng,
    address: `${centroid.area}, Singapore ${postal}`,
    geocode_source: 'postal_sector_fallback' as const,
  };

  const catalog = buildCatalog();
  const packBreakdown = computePackBreakdown(
    payload.meals.map((m) => ({
      servings: m.servings,
      items: m.items.map((i) => ({
        canonical_ingredient_id: i.canonical_ingredient_id,
        ingredient_name:
          catalog.ingredientsById.get(i.canonical_ingredient_id)?.name ??
          i.canonical_ingredient_id,
        serving_qty_g: i.serving_qty_g,
        preferred_product_id: i.preferred_product_id ?? null,
      })),
    })),
    payload.individual_items.map((i) => ({
      canonical_ingredient_id: i.canonical_ingredient_id,
      serving_qty_g: i.serving_qty_g,
      preferred_product_id: i.preferred_product_id ?? null,
    })),
    catalog
  );

  if (packBreakdown.items.length === 0) {
    throw new Error('Your cart has no recognised ingredients to plan a grocery run.');
  }

  const findNearestByTag = (tag: StoreTag): { store: StoreBranch; distanceM: number } | null => {
    let best: { store: StoreBranch; distanceM: number } | null = null;
    for (const s of PREVIEW_STORES) {
      if (s.store_tag !== tag) continue;
      const dist = haversineDistanceM(origin.lat, origin.lng, s.lat, s.lng);
      if (!best || dist < best.distanceM) {
        best = { store: s, distanceM: dist };
      }
    }
    return best;
  };

  const itemsByTag = new Map<StoreTag, PackBreakdownItem[]>();
  for (const item of packBreakdown.items) {
    const list = itemsByTag.get(item.store_tag) ?? [];
    list.push(item);
    itemsByTag.set(item.store_tag, list);
  }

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

  const stopMap = new Map<
    string,
    { store: StoreBranch; distanceFromOriginM: number; items: PackBreakdownItem[] }
  >();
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

  const stops: StoreStop[] = [];
  let prevPoint = { lat: origin.lat, lng: origin.lng, label: `Singapore ${origin.postal_code}` };
  let totalDistanceM = 0;
  let totalDurationS = 0;

  ordered.forEach((entry, idx) => {
    const leg = buildEstimatedLeg(
      prevPoint,
      { lat: entry.store.lat, lng: entry.store.lng, label: entry.store.branch_name },
      payload.mode
    );
    totalDistanceM += leg.distance_m;
    totalDurationS += leg.duration_s;

    const subMin = round2(entry.items.reduce((acc, it) => acc + it.subtotal_sgd_min, 0));
    const subMax = round2(entry.items.reduce((acc, it) => acc + it.subtotal_sgd_max, 0));
    const subAvg = round2((subMin + subMax) / 2);

    stops.push({
      stop_number: idx + 1,
      store: entry.store,
      distance_from_origin_m: entry.distanceFromOriginM,
      leg_from_previous: leg,
      items: entry.items.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name)),
      subtotal_sgd_min: subMin,
      subtotal_sgd_max: subMax,
      subtotal_sgd_avg: subAvg,
      google_maps_url: buildGoogleMapsUrl(origin, entry.store, payload.mode),
    });

    prevPoint = { lat: entry.store.lat, lng: entry.store.lng, label: entry.store.branch_name };
  });

  return {
    origin,
    mode: payload.mode,
    stops,
    pack_breakdown: packBreakdown,
    total_distance_m: totalDistanceM,
    total_duration_s: totalDurationS,
    total_sgd_min: packBreakdown.total_sgd_min,
    total_sgd_max: packBreakdown.total_sgd_max,
    total_sgd_avg: packBreakdown.total_sgd_avg,
    route_source: 'estimated',
    warnings: [
      'GitHub Pages static preview mode: using Singapore postal-sector coordinates, estimated routes, and browser localStorage.',
    ],
  };
}
