import type Database from 'better-sqlite3';

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_normalized TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Pantry',
  default_store_tag TEXT NOT NULL DEFAULT 'general_supermarket'
    CHECK (default_store_tag IN ('general_supermarket', 'specialty_baking_health', 'japanese_asian', 'wet_market')),
  macros_per_100g TEXT NOT NULL,
  default_pack_size_g REAL NOT NULL DEFAULT 500,
  default_pack_price_sgd_min REAL NOT NULL DEFAULT 3.0,
  default_pack_price_sgd_max REAL NOT NULL DEFAULT 4.5,
  source TEXT NOT NULL DEFAULT 'seed',
  macros_updated_at TEXT NOT NULL,
  price_updated_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ingredients_name_norm ON ingredients(name_normalized);
CREATE INDEX IF NOT EXISTS idx_ingredients_category ON ingredients(category);
CREATE INDEX IF NOT EXISTS idx_ingredients_store_tag ON ingredients(default_store_tag);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  canonical_ingredient_id TEXT NOT NULL,
  brand TEXT NOT NULL,
  name TEXT NOT NULL,
  pack_size_g REAL NOT NULL,
  pack_price_sgd_min REAL NOT NULL,
  pack_price_sgd_max REAL NOT NULL,
  barcode TEXT,
  store_tags TEXT NOT NULL DEFAULT '["general_supermarket"]',
  macros_per_100g_override TEXT,
  verified INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (canonical_ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_products_canonical ON products(canonical_ingredient_id);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);

CREATE TABLE IF NOT EXISTS user_ingredient_preferences (
  user_id TEXT NOT NULL,
  canonical_ingredient_id TEXT NOT NULL,
  preferred_product_id TEXT,
  custom_price_sgd REAL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, canonical_ingredient_id),
  FOREIGN KEY (canonical_ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE,
  FOREIGN KEY (preferred_product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS menus (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  servings INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('private', 'public')),
  author_id TEXT NOT NULL DEFAULT 'system',
  is_seeded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menus_visibility ON menus(visibility);
CREATE INDEX IF NOT EXISTS idx_menus_author ON menus(author_id);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  menu_id TEXT NOT NULL,
  canonical_ingredient_id TEXT NOT NULL,
  preferred_product_id TEXT,
  serving_qty_g REAL NOT NULL,
  display_unit TEXT,
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE CASCADE,
  FOREIGN KEY (canonical_ingredient_id) REFERENCES ingredients(id) ON DELETE RESTRICT,
  FOREIGN KEY (preferred_product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_items_menu ON menu_items(menu_id);

CREATE TABLE IF NOT EXISTS store_branches (
  id TEXT PRIMARY KEY,
  chain_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  store_tag TEXT NOT NULL
    CHECK (store_tag IN ('general_supermarket', 'specialty_baking_health', 'japanese_asian', 'wet_market')),
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT NOT NULL,
  postal_code TEXT,
  source TEXT NOT NULL DEFAULT 'seed',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_store_branches_tag ON store_branches(store_tag);

CREATE TABLE IF NOT EXISTS geocode_cache (
  postal_code TEXT PRIMARY KEY,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT NOT NULL,
  building TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'onemap',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS route_cache (
  cache_key TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  distance_m REAL NOT NULL,
  duration_s REAL NOT NULL,
  geometry_json TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'onemap',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_state (
  user_id TEXT PRIMARY KEY,
  last_postal_code TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('meal', 'ingredient')),
  menu_id TEXT,
  canonical_ingredient_id TEXT,
  servings INTEGER,
  serving_qty_g REAL,
  preferred_product_id TEXT,
  payload_json TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user ON cart_items(user_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_cart_items_menu ON cart_items(menu_id);
`;

export function applySchema(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
}
