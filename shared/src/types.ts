export type StoreTag =
  | 'general_supermarket'
  | 'specialty_baking_health'
  | 'japanese_asian'
  | 'wet_market';

export type TransportMode = 'walk' | 'drive' | 'cycle' | 'pt';

export type MenuVisibility = 'private' | 'public';

export type MealStyleTag =
  | 'High-Protein'
  | 'Quick'
  | 'Breakfast'
  | 'Asian'
  | 'Western';

export interface MacrosPer100g {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface MacroSummary {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Ingredient {
  id: string;
  name: string;
  category: string;
  default_store_tag: StoreTag;
  macros_per_100g: MacrosPer100g;
  default_pack_size_g: number;
  default_pack_price_sgd_min: number;
  default_pack_price_sgd_max: number;
  source: string;
  macros_updated_at: string;
  price_updated_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  canonical_ingredient_id: string;
  brand: string;
  name: string;
  pack_size_g: number;
  pack_price_sgd_min: number;
  pack_price_sgd_max: number;
  barcode: string | null;
  store_tags: StoreTag[];
  macros_per_100g_override: MacrosPer100g | null;
  verified: boolean;
  updated_at: string;
}

export interface UserIngredientPreference {
  user_id: string;
  canonical_ingredient_id: string;
  preferred_product_id: string | null;
  custom_price_sgd: number | null;
  updated_at: string;
}

export interface IngredientWithProducts extends Ingredient {
  products: Product[];
  preference?: UserIngredientPreference | null;
}

export interface MenuItem {
  id: string;
  menu_id: string;
  canonical_ingredient_id: string;
  preferred_product_id: string | null;
  serving_qty_g: number;
  display_unit: string | null;
  notes: string | null;
  sort_order: number;
  ingredient_name?: string;
  default_store_tag?: StoreTag;
  effective_macros_per_100g?: MacrosPer100g;
  item_macros?: MacroSummary;
}

export interface Menu {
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
  items: MenuItem[];
  macros_per_serving: MacroSummary;
}

export interface CartMealEntry {
  cart_entry_id: string;
  menu_id: string;
  name: string;
  servings: number;
  items: Array<{
    canonical_ingredient_id: string;
    ingredient_name: string;
    serving_qty_g: number; // per 1 serving of this meal
    preferred_product_id?: string | null;
  }>;
}

export interface CartIndividualItem {
  cart_entry_id: string;
  canonical_ingredient_id: string;
  ingredient_name: string;
  serving_qty_g: number;
  preferred_product_id?: string | null;
}

export interface PackBreakdownItem {
  canonical_ingredient_id: string;
  ingredient_name: string;
  brand_label: string | null;
  store_tag: StoreTag;
  total_needed_g: number;
  pack_size_g: number;
  packs_to_buy: number;
  total_bought_g: number;
  leftover_g: number;
  unit_price_sgd_min: number;
  unit_price_sgd_max: number;
  subtotal_sgd_min: number;
  subtotal_sgd_max: number;
  subtotal_sgd_avg: number;
}

export interface PackBreakdownSummary {
  items: PackBreakdownItem[];
  total_packs: number;
  total_sgd_min: number;
  total_sgd_max: number;
  total_sgd_avg: number;
}

export interface StoreBranch {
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

export interface RouteLeg {
  from_label: string;
  to_label: string;
  mode: TransportMode;
  distance_m: number;
  duration_s: number;
  coordinates: Array<[number, number]>; // [lat, lng]
  route_source: 'onemap' | 'estimated';
}

export interface StoreStop {
  stop_number: number;
  store: StoreBranch;
  distance_from_origin_m: number;
  leg_from_previous: RouteLeg;
  items: PackBreakdownItem[];
  subtotal_sgd_min: number;
  subtotal_sgd_max: number;
  subtotal_sgd_avg: number;
  google_maps_url: string;
}

export interface RunPlanRequest {
  postal_code: string;
  mode: TransportMode;
  user_id?: string;
  meals: Array<{
    menu_id?: string;
    name: string;
    servings: number;
    items: Array<{
      canonical_ingredient_id: string;
      serving_qty_g: number;
      preferred_product_id?: string | null;
    }>;
  }>;
  individual_items: Array<{
    canonical_ingredient_id: string;
    serving_qty_g: number;
    preferred_product_id?: string | null;
  }>;
}

export interface RunPlanResponse {
  origin: {
    postal_code: string;
    lat: number;
    lng: number;
    address: string;
    geocode_source: 'onemap' | 'nominatim' | 'cache' | 'postal_sector_fallback';
  };
  mode: TransportMode;
  stops: StoreStop[];
  pack_breakdown: PackBreakdownSummary;
  total_distance_m: number;
  total_duration_s: number;
  total_sgd_min: number;
  total_sgd_max: number;
  total_sgd_avg: number;
  route_source: 'onemap' | 'estimated';
  warnings: string[];
}

export interface StoreSyncSummary {
  overpass_imported: number;
  nea_imported: number;
  total_stores: number;
  warnings: string[];
}

export interface ResolveIngredientItemResult {
  query: string;
  ingredient: Ingredient;
  cache_hit: boolean;
  llm_tokens_used: number;
  resolution_source: 'cache' | 'ollama' | 'fallback';
}

export interface ResolveIngredientsResponse {
  results: ResolveIngredientItemResult[];
  cache_hits: number;
  ollama_calls: number;
  total_llm_tokens_used: number;
}

export interface AuthConfigResponse {
  enabled: boolean;
  provider: 'google';
  supabase_url: string | null;
  supabase_anon_key: string | null;
}

export interface AuthUser {
  id: string;
  email: string | null;
  name?: string | null;
  avatar_url?: string | null;
}

export interface UserState {
  user_id: string;
  email: string | null;
  last_postal_code: string | null;
  updated_at: string | null;
}

export interface UserCartPayload {
  meals: CartMealEntry[];
  individual_items: CartIndividualItem[];
}

export interface UserCartResponse extends UserCartPayload {
  updated_at: string | null;
}

