import type {
  CartIndividualItem,
  CartMealEntry,
  IngredientWithProducts,
  MacroSummary,
  MacrosPer100g,
  PackBreakdownItem,
  PackBreakdownSummary,
  Product,
  StoreTag,
} from './types.js';

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Validates a 6-digit Singapore postal code.
 * Singapore postal sectors range from 01 to 82 (plus 83 in newer districts).
 */
export function isValidSgPostalCode(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\d{6}$/.test(trimmed)) return false;
  const sector = Number.parseInt(trimmed.slice(0, 2), 10);
  return sector >= 1 && sector <= 83;
}

/**
 * Resolves effective macros per 100g for an ingredient, applying a preferred
 * branded SKU's macro override when present.
 */
export function getEffectiveMacrosPer100g(
  ingredient: Pick<IngredientWithProducts, 'macros_per_100g'>,
  preferredProduct?: Pick<Product, 'macros_per_100g_override'> | null
): MacrosPer100g {
  if (preferredProduct?.macros_per_100g_override) {
    return preferredProduct.macros_per_100g_override;
  }
  return ingredient.macros_per_100g;
}

/**
 * Calculates rough macros strictly from recipe-level serving_qty_g
 * (NEVER from retail pack_size_g).
 */
export function calculateItemMacros(
  servingQtyG: number,
  macrosPer100g: MacrosPer100g
): MacroSummary {
  const safeQty = Math.max(0, Number.isFinite(servingQtyG) ? servingQtyG : 0);
  const factor = safeQty / 100;
  return {
    kcal: Math.round(macrosPer100g.kcal * factor),
    protein_g: round1(macrosPer100g.protein_g * factor),
    carbs_g: round1(macrosPer100g.carbs_g * factor),
    fat_g: round1(macrosPer100g.fat_g * factor),
  };
}

/**
 * Sums rough per-serving macros for a single meal.
 * Optionally scales by servings (defaults to 1).
 */
export function calculateMealMacros(
  items: Array<{ serving_qty_g: number; macros_per_100g: MacrosPer100g }>,
  servings = 1
): MacroSummary {
  const safeServings = Math.max(1, Number.isFinite(servings) ? servings : 1);
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const item of items) {
    const qty = Math.max(0, Number.isFinite(item.serving_qty_g) ? item.serving_qty_g : 0);
    const factor = (qty * safeServings) / 100;
    kcal += item.macros_per_100g.kcal * factor;
    protein += item.macros_per_100g.protein_g * factor;
    carbs += item.macros_per_100g.carbs_g * factor;
    fat += item.macros_per_100g.fat_g * factor;
  }

  return {
    kcal: Math.round(kcal),
    protein_g: round1(protein),
    carbs_g: round1(carbs),
    fat_g: round1(fat),
  };
}

/**
 * Computes retail packs to buy and leftover grams for a deduplicated needed gram total.
 */
export function calculatePackQuantities(
  totalNeededG: number,
  packSizeG: number
): { packs_to_buy: number; total_bought_g: number; leftover_g: number } {
  const safeNeeded = Math.max(0, Number.isFinite(totalNeededG) ? totalNeededG : 0);
  const safePack = Math.max(1, Number.isFinite(packSizeG) && packSizeG > 0 ? packSizeG : 1);
  if (safeNeeded === 0) {
    return { packs_to_buy: 0, total_bought_g: 0, leftover_g: 0 };
  }
  const packs = Math.ceil(safeNeeded / safePack);
  const bought = packs * safePack;
  const leftover = Math.max(0, round1(bought - safeNeeded));
  return {
    packs_to_buy: packs,
    total_bought_g: round1(bought),
    leftover_g: leftover,
  };
}

export interface CatalogLookup {
  ingredientsById: Map<string, IngredientWithProducts>;
  productsById?: Map<string, Product>;
}

/**
 * Flattens and deduplicates ingredient gram quantities across all meals in the Cart
 * (scaled by each meal's servings) plus any individually added ingredients, then converts
 * each canonical ingredient into whole retail packs and SGD checkout estimates.
 */
export function computePackBreakdown(
  cartMeals: Array<Pick<CartMealEntry, 'servings' | 'items'>>,
  individualItems: Array<Pick<CartIndividualItem, 'canonical_ingredient_id' | 'serving_qty_g' | 'preferred_product_id'>>,
  catalog: CatalogLookup
): PackBreakdownSummary {
  const totalsByIngredient = new Map<
    string,
    { totalNeededG: number; preferredProductId: string | null }
  >();

  const addNeed = (
    ingredientId: string,
    qtyG: number,
    preferredProductId?: string | null
  ) => {
    const safeQty = Math.max(0, Number.isFinite(qtyG) ? qtyG : 0);
    if (safeQty <= 0) return;
    const existing = totalsByIngredient.get(ingredientId);
    if (existing) {
      existing.totalNeededG = round1(existing.totalNeededG + safeQty);
      if (!existing.preferredProductId && preferredProductId) {
        existing.preferredProductId = preferredProductId;
      }
    } else {
      totalsByIngredient.set(ingredientId, {
        totalNeededG: round1(safeQty),
        preferredProductId: preferredProductId ?? null,
      });
    }
  };

  for (const meal of cartMeals) {
    const servings = Math.max(1, Number.isFinite(meal.servings) ? meal.servings : 1);
    for (const item of meal.items) {
      addNeed(
        item.canonical_ingredient_id,
        item.serving_qty_g * servings,
        item.preferred_product_id
      );
    }
  }

  for (const item of individualItems) {
    addNeed(
      item.canonical_ingredient_id,
      item.serving_qty_g,
      item.preferred_product_id
    );
  }

  const breakdownItems: PackBreakdownItem[] = [];
  let totalPacks = 0;
  let totalSgdMin = 0;
  let totalSgdMax = 0;

  for (const [ingredientId, need] of totalsByIngredient.entries()) {
    const ing = catalog.ingredientsById.get(ingredientId);
    if (!ing) continue;

    // Resolve preferred product: explicit cart selection -> user preference -> default canonical pack
    const targetProductId =
      need.preferredProductId ?? ing.preference?.preferred_product_id ?? null;

    let selectedProduct: Product | null = null;
    if (targetProductId) {
      selectedProduct =
        catalog.productsById?.get(targetProductId) ??
        ing.products.find((p) => p.id === targetProductId) ??
        null;
    }

    const packSizeG = selectedProduct?.pack_size_g ?? ing.default_pack_size_g;
    const customPrice = ing.preference?.custom_price_sgd ?? null;
    const unitMin =
      customPrice !== null && customPrice > 0
        ? customPrice
        : selectedProduct?.pack_price_sgd_min ?? ing.default_pack_price_sgd_min;
    const unitMax =
      customPrice !== null && customPrice > 0
        ? customPrice
        : selectedProduct?.pack_price_sgd_max ?? ing.default_pack_price_sgd_max;

    const { packs_to_buy, total_bought_g, leftover_g } = calculatePackQuantities(
      need.totalNeededG,
      packSizeG
    );

    const subMin = round2(packs_to_buy * unitMin);
    const subMax = round2(packs_to_buy * unitMax);
    const subAvg = round2((subMin + subMax) / 2);

    const storeTag: StoreTag =
      selectedProduct?.store_tags?.[0] ?? ing.default_store_tag;

    breakdownItems.push({
      canonical_ingredient_id: ing.id,
      ingredient_name: ing.name,
      brand_label: selectedProduct ? `${selectedProduct.brand} ${selectedProduct.name}` : null,
      store_tag: storeTag,
      total_needed_g: need.totalNeededG,
      pack_size_g: packSizeG,
      packs_to_buy,
      total_bought_g,
      leftover_g,
      unit_price_sgd_min: round2(unitMin),
      unit_price_sgd_max: round2(unitMax),
      subtotal_sgd_min: subMin,
      subtotal_sgd_max: subMax,
      subtotal_sgd_avg: subAvg,
    });

    totalPacks += packs_to_buy;
    totalSgdMin += subMin;
    totalSgdMax += subMax;
  }

  breakdownItems.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name));

  return {
    items: breakdownItems,
    total_packs: totalPacks,
    total_sgd_min: round2(totalSgdMin),
    total_sgd_max: round2(totalSgdMax),
    total_sgd_avg: round2((totalSgdMin + totalSgdMax) / 2),
  };
}

/**
 * Formats gram weight cleanly (e.g., 1000g -> 1kg, 500g -> 500g).
 */
export function formatGrams(grams: number): string {
  const rounded = Math.round(grams);
  if (rounded >= 1000 && rounded % 100 === 0) {
    const kg = rounded / 1000;
    return `${kg}kg`;
  }
  return `${rounded}g`;
}

/**
 * Formats an SGD price range cleanly (e.g., "S$5.50–S$6.90" or "S$4.20").
 */
export function formatSgdRange(min: number, max: number): string {
  const lo = round2(min);
  const hi = round2(max);
  if (Math.abs(hi - lo) < 0.01) {
    return `S$${lo.toFixed(2)}`;
  }
  return `S$${lo.toFixed(2)}–S$${hi.toFixed(2)}`;
}
