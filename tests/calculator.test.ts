import { describe, expect, it } from 'vitest';
import {
  calculateItemMacros,
  calculateMealMacros,
  calculatePackQuantities,
  computePackBreakdown,
  getEffectiveMacrosPer100g,
  isValidSgPostalCode,
  type IngredientWithProducts,
  type Product,
} from '@sg-grocer/shared';

function makeIngredient(
  overrides: Partial<IngredientWithProducts> = {}
): IngredientWithProducts {
  const now = '2026-12-30T00:00:00.000Z';
  return {
    id: 'ing_chicken_breast',
    name: 'Chicken Breast',
    category: 'Protein',
    default_store_tag: 'general_supermarket',
    macros_per_100g: { kcal: 165, protein_g: 31.0, carbs_g: 0, fat_g: 3.6 },
    default_pack_size_g: 500,
    default_pack_price_sgd_min: 5.0,
    default_pack_price_sgd_max: 6.0,
    source: 'seed',
    macros_updated_at: now,
    price_updated_at: now,
    updated_at: now,
    products: [],
    preference: null,
    ...overrides,
  };
}

describe('Serving-vs-Pack Calculation Engine', () => {
  it('computes per-meal macros strictly from serving_qty_g and NEVER retail pack_size_g', () => {
    const chicken = makeIngredient({ default_pack_size_g: 1000 });
    const rice = makeIngredient({
      id: 'ing_jasmine_rice',
      name: 'Thai Hom Mali Jasmine Rice',
      default_pack_size_g: 2500,
      macros_per_100g: { kcal: 356, protein_g: 7.1, carbs_g: 79.0, fat_g: 0.6 },
    });

    const chickenMacros = calculateItemMacros(150, chicken.macros_per_100g);
    expect(chickenMacros).toEqual({
      kcal: 248,
      protein_g: 46.5,
      carbs_g: 0,
      fat_g: 5.4,
    });

    const mealMacros = calculateMealMacros([
      { serving_qty_g: 150, macros_per_100g: chicken.macros_per_100g },
      { serving_qty_g: 90, macros_per_100g: rice.macros_per_100g },
    ]);

    // 150g chicken (247.5 kcal) + 90g dry rice (320.4 kcal) = 568 kcal (NOT 1kg chicken + 2.5kg rice!)
    expect(mealMacros.kcal).toBe(568);
    expect(mealMacros.protein_g).toBe(52.9);
    expect(mealMacros.carbs_g).toBe(71.1);
    expect(mealMacros.fat_g).toBe(5.9);
  });

  it('calculates packs_to_buy = ceil(total_needed_g / pack_size_g) and exact leftover_g', () => {
    expect(calculatePackQuantities(300, 500)).toEqual({
      packs_to_buy: 1,
      total_bought_g: 500,
      leftover_g: 200,
    });

    expect(calculatePackQuantities(500, 500)).toEqual({
      packs_to_buy: 1,
      total_bought_g: 500,
      leftover_g: 0,
    });

    expect(calculatePackQuantities(600, 500)).toEqual({
      packs_to_buy: 2,
      total_bought_g: 1000,
      leftover_g: 400,
    });
  });

  it('flattens and deduplicates quantities across multiple meals and Added individually bucket', () => {
    const chicken = makeIngredient();
    const oatFlour = makeIngredient({
      id: 'ing_oat_flour',
      name: 'Oat Flour',
      default_store_tag: 'specialty_baking_health',
      default_pack_size_g: 500,
      default_pack_price_sgd_min: 4.5,
      default_pack_price_sgd_max: 5.5,
    });

    const ingredientsById = new Map<string, IngredientWithProducts>([
      [chicken.id, chicken],
      [oatFlour.id, oatFlour],
    ]);

    const breakdown = computePackBreakdown(
      [
        {
          servings: 2,
          items: [
            {
              canonical_ingredient_id: 'ing_chicken_breast',
              ingredient_name: 'Chicken Breast',
              serving_qty_g: 180,
            },
          ],
        },
        {
          servings: 1,
          items: [
            {
              canonical_ingredient_id: 'ing_chicken_breast',
              ingredient_name: 'Chicken Breast',
              serving_qty_g: 140,
            },
            {
              canonical_ingredient_id: 'ing_oat_flour',
              ingredient_name: 'Oat Flour',
              serving_qty_g: 60,
            },
          ],
        },
      ],
      [
        {
          canonical_ingredient_id: 'ing_chicken_breast',
          serving_qty_g: 100,
        },
      ],
      { ingredientsById }
    );

    // Chicken total: (180*2) + 140 + 100 = 600g -> ceil(600/500) = 2 packs (1000g bought, 400g leftover)
    const chickenPack = breakdown.items.find(
      (i) => i.canonical_ingredient_id === 'ing_chicken_breast'
    )!;
    expect(chickenPack.total_needed_g).toBe(600);
    expect(chickenPack.packs_to_buy).toBe(2);
    expect(chickenPack.total_bought_g).toBe(1000);
    expect(chickenPack.leftover_g).toBe(400);
    expect(chickenPack.subtotal_sgd_min).toBe(10.0);
    expect(chickenPack.subtotal_sgd_max).toBe(12.0);

    // Oat Flour total: 60g -> 1 x 500g pack (440g leftover)
    const oatPack = breakdown.items.find(
      (i) => i.canonical_ingredient_id === 'ing_oat_flour'
    )!;
    expect(oatPack.total_needed_g).toBe(60);
    expect(oatPack.packs_to_buy).toBe(1);
    expect(oatPack.leftover_g).toBe(440);
    expect(oatPack.store_tag).toBe('specialty_baking_health');

    expect(breakdown.total_packs).toBe(3);
    expect(breakdown.total_sgd_min).toBe(14.5);
    expect(breakdown.total_sgd_max).toBe(17.5);
  });

  it('applies branded SKU pack size, macro overrides, and custom user price preferences', () => {
    const sadia: Product = {
      id: 'prod_sadia_1000',
      canonical_ingredient_id: 'ing_chicken_breast',
      brand: 'Sadia',
      name: 'Frozen Chicken Breast',
      pack_size_g: 1000,
      pack_price_sgd_min: 8.5,
      pack_price_sgd_max: 9.5,
      barcode: '7891515435509',
      store_tags: ['general_supermarket'],
      macros_per_100g_override: { kcal: 158, protein_g: 30.2, carbs_g: 0, fat_g: 3.1 },
      verified: true,
      updated_at: '2026-12-30T00:00:00.000Z',
    };

    const chicken = makeIngredient({
      products: [sadia],
      preference: {
        user_id: 'local-user',
        canonical_ingredient_id: 'ing_chicken_breast',
        preferred_product_id: sadia.id,
        custom_price_sgd: 8.2,
        updated_at: '2026-12-30T00:00:00.000Z',
      },
    });

    expect(getEffectiveMacrosPer100g(chicken, sadia)).toEqual(sadia.macros_per_100g_override);

    const breakdown = computePackBreakdown(
      [],
      [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 600 }],
      {
        ingredientsById: new Map([[chicken.id, chicken]]),
        productsById: new Map([[sadia.id, sadia]]),
      }
    );

    const item = breakdown.items[0]!;
    // With Sadia 1kg pack, 600g only needs 1 pack instead of 2 x 500g packs!
    expect(item.pack_size_g).toBe(1000);
    expect(item.packs_to_buy).toBe(1);
    expect(item.leftover_g).toBe(400);
    expect(item.subtotal_sgd_min).toBe(8.2);
    expect(item.subtotal_sgd_max).toBe(8.2);
    expect(item.brand_label).toContain('Sadia');
  });

  it('validates 6-digit Singapore postal codes strictly', () => {
    expect(isValidSgPostalCode('238839')).toBe(true);
    expect(isValidSgPostalCode('529510')).toBe(true);
    expect(isValidSgPostalCode('018956')).toBe(true);
    expect(isValidSgPostalCode('828761')).toBe(true);

    expect(isValidSgPostalCode('12345')).toBe(false);
    expect(isValidSgPostalCode('1234567')).toBe(false);
    expect(isValidSgPostalCode('000000')).toBe(false);
    expect(isValidSgPostalCode('999999')).toBe(false);
    expect(isValidSgPostalCode('SW1A1A')).toBe(false);
    expect(isValidSgPostalCode('')).toBe(false);
  });
});
