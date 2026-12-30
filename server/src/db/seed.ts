import type Database from 'better-sqlite3';
import { SEED_INGREDIENTS } from '../data/seed-ingredients.js';
import { SEED_PRODUCTS } from '../data/seed-products.js';
import { SEED_MEALS } from '../data/seed-meals.js';
import { SEED_STORES } from '../data/seed-stores.js';
import { normalizeIngredientName, openDatabase } from './database.js';
import { loadConfig } from '../config.js';

export interface SeedResult {
  ingredients: number;
  products: number;
  meals: number;
  stores: number;
}

/**
 * Idempotently seeds canonical SG ingredients, branded SKUs, starter meals, and store branches.
 * Safe to run on startup or via `npm run seed`.
 */
export function seedDatabase(db: Database.Database): SeedResult {
  const now = new Date().toISOString();

  const upsertIngredient = db.prepare(`
    INSERT INTO ingredients (
      id, name, name_normalized, category, default_store_tag,
      macros_per_100g, default_pack_size_g, default_pack_price_sgd_min,
      default_pack_price_sgd_max, source, macros_updated_at, price_updated_at, updated_at
    ) VALUES (
      @id, @name, @name_normalized, @category, @default_store_tag,
      @macros_per_100g, @default_pack_size_g, @default_pack_price_sgd_min,
      @default_pack_price_sgd_max, @source, @macros_updated_at, @price_updated_at, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      default_store_tag = excluded.default_store_tag,
      macros_per_100g = excluded.macros_per_100g,
      default_pack_size_g = excluded.default_pack_size_g,
      default_pack_price_sgd_min = excluded.default_pack_price_sgd_min,
      default_pack_price_sgd_max = excluded.default_pack_price_sgd_max,
      updated_at = excluded.updated_at
  `);

  const upsertProduct = db.prepare(`
    INSERT INTO products (
      id, canonical_ingredient_id, brand, name, pack_size_g,
      pack_price_sgd_min, pack_price_sgd_max, barcode, store_tags,
      macros_per_100g_override, verified, updated_at
    ) VALUES (
      @id, @canonical_ingredient_id, @brand, @name, @pack_size_g,
      @pack_price_sgd_min, @pack_price_sgd_max, @barcode, @store_tags,
      @macros_per_100g_override, @verified, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      brand = excluded.brand,
      name = excluded.name,
      pack_size_g = excluded.pack_size_g,
      pack_price_sgd_min = excluded.pack_price_sgd_min,
      pack_price_sgd_max = excluded.pack_price_sgd_max,
      barcode = excluded.barcode,
      store_tags = excluded.store_tags,
      macros_per_100g_override = excluded.macros_per_100g_override,
      verified = excluded.verified,
      updated_at = excluded.updated_at
  `);

  const upsertMenu = db.prepare(`
    INSERT INTO menus (
      id, name, description, tags, servings, visibility, author_id, is_seeded, created_at, updated_at
    ) VALUES (
      @id, @name, @description, @tags, @servings, @visibility, 'system', 1, @created_at, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      tags = excluded.tags,
      servings = excluded.servings,
      visibility = excluded.visibility,
      updated_at = excluded.updated_at
  `);

  const deleteMenuItems = db.prepare(`DELETE FROM menu_items WHERE menu_id = ?`);

  const insertMenuItem = db.prepare(`
    INSERT INTO menu_items (
      id, menu_id, canonical_ingredient_id, preferred_product_id,
      serving_qty_g, display_unit, notes, sort_order
    ) VALUES (
      @id, @menu_id, @canonical_ingredient_id, NULL,
      @serving_qty_g, @display_unit, @notes, @sort_order
    )
  `);

  const upsertStore = db.prepare(`
    INSERT INTO store_branches (
      id, chain_name, branch_name, store_tag, lat, lng, address, postal_code, source, updated_at
    ) VALUES (
      @id, @chain_name, @branch_name, @store_tag, @lat, @lng, @address, @postal_code, @source, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      chain_name = excluded.chain_name,
      branch_name = excluded.branch_name,
      store_tag = excluded.store_tag,
      lat = excluded.lat,
      lng = excluded.lng,
      address = excluded.address,
      postal_code = excluded.postal_code,
      updated_at = excluded.updated_at
  `);

  const runTx = db.transaction(() => {
    for (const ing of SEED_INGREDIENTS) {
      upsertIngredient.run({
        id: ing.id,
        name: ing.name,
        name_normalized: normalizeIngredientName(ing.name),
        category: ing.category,
        default_store_tag: ing.default_store_tag,
        macros_per_100g: JSON.stringify(ing.macros_per_100g),
        default_pack_size_g: ing.default_pack_size_g,
        default_pack_price_sgd_min: ing.default_pack_price_sgd_min,
        default_pack_price_sgd_max: ing.default_pack_price_sgd_max,
        source: ing.source,
        macros_updated_at: now,
        price_updated_at: now,
        updated_at: now,
      });
    }

    for (const prod of SEED_PRODUCTS) {
      upsertProduct.run({
        id: prod.id,
        canonical_ingredient_id: prod.canonical_ingredient_id,
        brand: prod.brand,
        name: prod.name,
        pack_size_g: prod.pack_size_g,
        pack_price_sgd_min: prod.pack_price_sgd_min,
        pack_price_sgd_max: prod.pack_price_sgd_max,
        barcode: prod.barcode,
        store_tags: JSON.stringify(prod.store_tags),
        macros_per_100g_override: prod.macros_per_100g_override
          ? JSON.stringify(prod.macros_per_100g_override)
          : null,
        verified: prod.verified ? 1 : 0,
        updated_at: now,
      });
    }

    for (const meal of SEED_MEALS) {
      upsertMenu.run({
        id: meal.id,
        name: meal.name,
        description: meal.description,
        tags: JSON.stringify(meal.tags),
        servings: meal.servings,
        visibility: meal.visibility,
        created_at: now,
        updated_at: now,
      });
      deleteMenuItems.run(meal.id);
      meal.items.forEach((item, idx) => {
        insertMenuItem.run({
          id: `${meal.id}_item_${idx + 1}`,
          menu_id: meal.id,
          canonical_ingredient_id: item.canonical_ingredient_id,
          serving_qty_g: item.serving_qty_g,
          display_unit: item.display_unit ?? null,
          notes: item.notes ?? null,
          sort_order: idx,
        });
      });
    }

    for (const store of SEED_STORES) {
      upsertStore.run({
        ...store,
        updated_at: now,
      });
    }
  });

  runTx();

  return {
    ingredients: SEED_INGREDIENTS.length,
    products: SEED_PRODUCTS.length,
    meals: SEED_MEALS.length,
    stores: SEED_STORES.length,
  };
}

// Allow running directly via `tsx src/db/seed.ts`
const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('seed.ts') || process.argv[1].endsWith('seed.js'));

if (isMain) {
  const config = loadConfig();
  const db = openDatabase(config.sqliteDbPath);
  const result = seedDatabase(db);
  console.log(
    `Seeded SQLite (${config.sqliteDbPath}): ${result.ingredients} ingredients, ${result.products} products, ${result.meals} meals, ${result.stores} stores.`
  );
  db.close();
}
