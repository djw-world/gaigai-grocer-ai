import type Database from 'better-sqlite3';
import type {
  Ingredient,
  MacrosPer100g,
  ResolveIngredientItemResult,
  ResolveIngredientsResponse,
  StoreTag,
} from '@sg-grocer/shared';
import type { AppConfig } from '../config.js';
import { normalizeIngredientName, slugifyId } from '../db/database.js';
import type { OllamaClient, OllamaIngredientEstimate } from './ollama.js';

interface IngredientRow {
  id: string;
  name: string;
  name_normalized: string;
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
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function rowToIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    default_store_tag: row.default_store_tag,
    macros_per_100g: JSON.parse(row.macros_per_100g) as MacrosPer100g,
    default_pack_size_g: row.default_pack_size_g,
    default_pack_price_sgd_min: row.default_pack_price_sgd_min,
    default_pack_price_sgd_max: row.default_pack_price_sgd_max,
    source: row.source,
    macros_updated_at: row.macros_updated_at,
    price_updated_at: row.price_updated_at,
    updated_at: row.updated_at,
  };
}

function isFresh(isoDate: string, ttlDays: number, nowMs: number): boolean {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return false;
  return nowMs - ts <= ttlDays * MS_PER_DAY;
}

function inferFallbackStoreTag(query: string): StoreTag {
  const q = query.toLowerCase();
  if (/(flour|matcha|chia|psyllium|erythritol|monkfruit|flax|protein powder|hemp|yeast)/.test(q)) {
    return 'specialty_baking_health';
  }
  if (/(miso|mirin|sake|dashi|nori|kimchi|gochujang|soba|udon|ponzu|furikake|katsuobushi)/.test(q)) {
    return 'japanese_asian';
  }
  if (/(pandan|lemongrass|thai basil|laksa leaf|sotong|fresh fish)/.test(q)) {
    return 'wet_market';
  }
  return 'general_supermarket';
}

function buildFallbackEstimate(query: string): OllamaIngredientEstimate {
  const trimmed = query.trim();
  const title = trimmed
    .split(/\s+/)
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
    .join(' ');

  return {
    query: trimmed,
    name: title || 'Custom Ingredient',
    category: 'Pantry',
    default_store_tag: inferFallbackStoreTag(trimmed),
    macros_per_100g: { kcal: 120, protein_g: 5, carbs_g: 15, fat_g: 4 },
    default_pack_size_g: 300,
    default_pack_price_sgd_min: 3.5,
    default_pack_price_sgd_max: 5.0,
  };
}

/**
 * Resolves a batch of ingredient queries using the local SQLite cache first:
 * - 180-day TTL for macros
 * - 30-day TTL for SGD retail prices
 * Repeated lookups within TTL return cache_hit = true with 0 LLM tokens consumed.
 * All uncached or stale names in a request are batched into ONE local Ollama call.
 */
export async function resolveIngredientsBatch(
  db: Database.Database,
  ollama: OllamaClient,
  config: AppConfig,
  rawQueries: string[],
  nowMs: number = Date.now()
): Promise<ResolveIngredientsResponse> {
  const queries = rawQueries.map((q) => q.trim()).filter(Boolean);
  if (queries.length === 0) {
    return { results: [], cache_hits: 0, ollama_calls: 0, total_llm_tokens_used: 0 };
  }

  const findExact = db.prepare<string, IngredientRow>(
    `SELECT * FROM ingredients WHERE name_normalized = ? LIMIT 1`
  );
  const findLike = db.prepare<string, IngredientRow>(
    `SELECT * FROM ingredients WHERE name_normalized LIKE ? ORDER BY length(name_normalized) ASC LIMIT 1`
  );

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
    ON CONFLICT(name_normalized) DO UPDATE SET
      category = excluded.category,
      default_store_tag = excluded.default_store_tag,
      macros_per_100g = excluded.macros_per_100g,
      default_pack_size_g = excluded.default_pack_size_g,
      default_pack_price_sgd_min = excluded.default_pack_price_sgd_min,
      default_pack_price_sgd_max = excluded.default_pack_price_sgd_max,
      source = excluded.source,
      macros_updated_at = excluded.macros_updated_at,
      price_updated_at = excluded.price_updated_at,
      updated_at = excluded.updated_at
  `);

  const resultsByIndex = new Map<number, ResolveIngredientItemResult>();
  const misses: Array<{ index: number; query: string; existingRow?: IngredientRow }> = [];

  queries.forEach((query, index) => {
    const norm = normalizeIngredientName(query);
    const existing = findExact.get(norm) ?? (norm.length >= 4 ? findLike.get(`%${norm}%`) : undefined);

    if (existing) {
      const macrosFresh = isFresh(existing.macros_updated_at, config.macroCacheTtlDays, nowMs);
      const priceFresh = isFresh(existing.price_updated_at, config.priceCacheTtlDays, nowMs);
      if (macrosFresh && priceFresh) {
        resultsByIndex.set(index, {
          query,
          ingredient: rowToIngredient(existing),
          cache_hit: true,
          llm_tokens_used: 0,
          resolution_source: 'cache',
        });
        return;
      }
      misses.push({ index, query, existingRow: existing });
      return;
    }

    misses.push({ index, query });
  });

  let ollamaCalls = 0;
  let totalTokens = 0;

  if (misses.length > 0) {
    const uniqueMissQueries = Array.from(new Set(misses.map((m) => m.query)));
    let estimatesByNorm = new Map<string, OllamaIngredientEstimate>();
    let usedOllama = false;

    try {
      ollamaCalls = 1;
      const batch = await ollama.batchLookupIngredients(uniqueMissQueries);
      totalTokens = batch.tokens_used;
      usedOllama = true;
      for (const est of batch.estimates) {
        estimatesByNorm.set(normalizeIngredientName(est.query), est);
        estimatesByNorm.set(normalizeIngredientName(est.name), est);
      }
    } catch {
      // Ollama offline or timed out: gracefully fall back without crashing or poisoning cache
      estimatesByNorm = new Map();
      usedOllama = false;
      totalTokens = 0;
    }

    const nowIso = new Date(nowMs).toISOString();
    const perMissTokens = usedOllama && misses.length > 0 ? Math.round(totalTokens / misses.length) : 0;

    for (const miss of misses) {
      const norm = normalizeIngredientName(miss.query);
      const est = estimatesByNorm.get(norm);

      if (usedOllama && est) {
        const targetNorm = miss.existingRow?.name_normalized ?? normalizeIngredientName(miss.query);
        let id = miss.existingRow?.id ?? slugifyId('ing', est.name || miss.query);

        // Guard against PK collision when Ollama returns a display name whose slug already belongs
        // to a different canonical ingredient row (e.g. "chicken breast fillet" -> "Chicken Breast").
        if (!miss.existingRow) {
          const conflictingId = db
            .prepare<string, { id: string; name_normalized: string }>(
              `SELECT id, name_normalized FROM ingredients WHERE id = ?`
            )
            .get(id);
          if (conflictingId && conflictingId.name_normalized !== targetNorm) {
            const querySlug = slugifyId('ing', miss.query);
            const queryConflict = db
              .prepare<string, { id: string }>(`SELECT id FROM ingredients WHERE id = ?`)
              .get(querySlug);
            id = queryConflict ? `${querySlug}_${Date.now().toString(36)}` : querySlug;
          }
        }

        const existingMacrosFresh =
          miss.existingRow &&
          isFresh(miss.existingRow.macros_updated_at, config.macroCacheTtlDays, nowMs);

        const finalMacros = existingMacrosFresh
          ? (JSON.parse(miss.existingRow!.macros_per_100g) as MacrosPer100g)
          : est.macros_per_100g;

        const rowParams = {
          id,
          name: miss.existingRow?.name ?? est.name,
          name_normalized: targetNorm,
          category: est.category,
          default_store_tag: est.default_store_tag,
          macros_per_100g: JSON.stringify(finalMacros),
          default_pack_size_g: est.default_pack_size_g,
          default_pack_price_sgd_min: est.default_pack_price_sgd_min,
          default_pack_price_sgd_max: est.default_pack_price_sgd_max,
          source: `ollama:${config.ollamaModel}`,
          macros_updated_at: existingMacrosFresh ? miss.existingRow!.macros_updated_at : nowIso,
          price_updated_at: nowIso,
          updated_at: nowIso,
        };

        upsertIngredient.run(rowParams);
        const stored = findExact.get(rowParams.name_normalized)!;

        resultsByIndex.set(miss.index, {
          query: miss.query,
          ingredient: rowToIngredient(stored),
          cache_hit: false,
          llm_tokens_used: perMissTokens,
          resolution_source: 'ollama',
        });
      } else if (miss.existingRow) {
        // Stale cache entry preserved if Ollama is unreachable
        resultsByIndex.set(miss.index, {
          query: miss.query,
          ingredient: rowToIngredient(miss.existingRow),
          cache_hit: false,
          llm_tokens_used: 0,
          resolution_source: 'fallback',
        });
      } else {
        // Transient fallback estimate (not cached permanently so future Ollama call can resolve it)
        const fallback = buildFallbackEstimate(miss.query);
        const transientIngredient: Ingredient = {
          id: slugifyId('ing_tmp', miss.query),
          name: fallback.name,
          category: fallback.category,
          default_store_tag: fallback.default_store_tag,
          macros_per_100g: fallback.macros_per_100g,
          default_pack_size_g: fallback.default_pack_size_g,
          default_pack_price_sgd_min: fallback.default_pack_price_sgd_min,
          default_pack_price_sgd_max: fallback.default_pack_price_sgd_max,
          source: 'fallback',
          macros_updated_at: nowIso,
          price_updated_at: nowIso,
          updated_at: nowIso,
        };

        resultsByIndex.set(miss.index, {
          query: miss.query,
          ingredient: transientIngredient,
          cache_hit: false,
          llm_tokens_used: 0,
          resolution_source: 'fallback',
        });
      }
    }
  }

  const orderedResults: ResolveIngredientItemResult[] = queries.map(
    (_, idx) => resultsByIndex.get(idx)!
  );
  const cacheHits = orderedResults.filter((r) => r.cache_hit).length;

  return {
    results: orderedResults,
    cache_hits: cacheHits,
    ollama_calls: ollamaCalls,
    total_llm_tokens_used: totalTokens,
  };
}
