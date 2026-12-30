import { afterEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { loadConfig } from '../server/src/config.js';
import { openDatabase } from '../server/src/db/database.js';
import { seedDatabase } from '../server/src/db/seed.js';
import { resolveIngredientsBatch } from '../server/src/services/ingredientResolver.js';
import type { OllamaClient } from '../server/src/services/ollama.js';

describe('SQLite Cache & Local Ollama (ornith:9b) Batch Resolver', () => {
  let db: Database.Database | null = null;

  afterEach(() => {
    db?.close();
    db = null;
  });

  it('hits SQLite cache for seeded ingredients with 0 Ollama calls and 0 LLM tokens', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig();

    const mockOllama: OllamaClient = {
      batchLookupIngredients: vi.fn(),
    };

    const res = await resolveIngredientsBatch(db, mockOllama, config, [
      'Chicken Breast',
      'Oat Flour',
    ]);

    expect(res.cache_hits).toBe(2);
    expect(res.ollama_calls).toBe(0);
    expect(res.total_llm_tokens_used).toBe(0);
    expect(mockOllama.batchLookupIngredients).not.toHaveBeenCalled();
    expect(res.results.every((r) => r.cache_hit && r.llm_tokens_used === 0)).toBe(true);
  });

  it('batches multiple uncached ingredients into ONE Ollama call, then serves repeats from cache with 0 tokens', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig();

    const batchLookupMock = vi.fn().mockResolvedValue({
      model: 'ornith:9b',
      tokens_used: 240,
      estimates: [
        {
          query: 'Konjac Shirataki Rice',
          name: 'Konjac Shirataki Rice',
          category: 'Grains & Noodles',
          default_store_tag: 'japanese_asian',
          macros_per_100g: { kcal: 15, protein_g: 0.2, carbs_g: 3.5, fat_g: 0 },
          default_pack_size_g: 200,
          default_pack_price_sgd_min: 2.5,
          default_pack_price_sgd_max: 3.5,
        },
        {
          query: 'Black Sesame Powder',
          name: 'Black Sesame Powder',
          category: 'Specialty Baking & Health',
          default_store_tag: 'specialty_baking_health',
          macros_per_100g: { kcal: 573, protein_g: 17.7, carbs_g: 23.4, fat_g: 49.7 },
          default_pack_size_g: 250,
          default_pack_price_sgd_min: 5.5,
          default_pack_price_sgd_max: 7.2,
        },
      ],
    });

    const mockOllama: OllamaClient = { batchLookupIngredients: batchLookupMock };

    // First lookup: 1 cached + 2 uncached -> batched into a single Ollama call
    const first = await resolveIngredientsBatch(db, mockOllama, config, [
      'Chicken Breast',
      'Konjac Shirataki Rice',
      'Black Sesame Powder',
    ]);

    expect(first.cache_hits).toBe(1);
    expect(first.ollama_calls).toBe(1);
    expect(first.total_llm_tokens_used).toBe(240);
    expect(batchLookupMock).toHaveBeenCalledTimes(1);
    expect(batchLookupMock).toHaveBeenCalledWith([
      'Konjac Shirataki Rice',
      'Black Sesame Powder',
    ]);

    // Second lookup: all 3 MUST hit local SQLite cache with 0 LLM tokens!
    const second = await resolveIngredientsBatch(db, mockOllama, config, [
      'Chicken Breast',
      'Konjac Shirataki Rice',
      'Black Sesame Powder',
    ]);

    expect(second.cache_hits).toBe(3);
    expect(second.ollama_calls).toBe(0);
    expect(second.total_llm_tokens_used).toBe(0);
    expect(batchLookupMock).toHaveBeenCalledTimes(1);
    expect(second.results.every((r) => r.cache_hit === true)).toBe(true);
  });

  it('refreshes stale prices after 30-day TTL while preserving fresh macros within 180-day TTL', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig();

    const nowMs = Date.parse('2026-12-30T00:00:00.000Z');
    const oldPriceDate = new Date(nowMs - 45 * 24 * 60 * 60 * 1000).toISOString();
    const freshMacroDate = new Date(nowMs - 10 * 24 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `UPDATE ingredients SET price_updated_at = ?, macros_updated_at = ? WHERE id = 'ing_chicken_breast'`
    ).run(oldPriceDate, freshMacroDate);

    const mockOllama: OllamaClient = {
      batchLookupIngredients: vi.fn().mockResolvedValue({
        model: 'ornith:9b',
        tokens_used: 90,
        estimates: [
          {
            query: 'Chicken Breast',
            name: 'Chicken Breast',
            category: 'Protein',
            default_store_tag: 'general_supermarket',
            macros_per_100g: { kcal: 999, protein_g: 1, carbs_g: 1, fat_g: 1 }, // should be ignored because macros are fresh
            default_pack_size_g: 500,
            default_pack_price_sgd_min: 5.5,
            default_pack_price_sgd_max: 6.9,
          },
        ],
      }),
    };

    const res = await resolveIngredientsBatch(
      db,
      mockOllama,
      config,
      ['Chicken Breast'],
      nowMs
    );

    expect(res.ollama_calls).toBe(1);
    const item = res.results[0]!;
    // Updated price applied, original fresh macros preserved!
    expect(item.ingredient.default_pack_price_sgd_min).toBe(5.5);
    expect(item.ingredient.macros_per_100g.protein_g).toBe(31.0);
  });

  it('falls back gracefully when Ollama times out or is unreachable without poisoning cache', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig();

    const mockOllama: OllamaClient = {
      batchLookupIngredients: vi.fn().mockRejectedValue(new Error('AbortError: timeout')),
    };

    const res = await resolveIngredientsBatch(db, mockOllama, config, [
      'Organic Buckwheat Flour',
    ]);

    expect(res.results).toHaveLength(1);
    const item = res.results[0]!;
    expect(item.resolution_source).toBe('fallback');
    expect(item.cache_hit).toBe(false);
    expect(item.llm_tokens_used).toBe(0);
    expect(item.ingredient.default_store_tag).toBe('specialty_baking_health');

    // Confirm transient fallback was NOT persisted to SQLite ingredients table
    const row = db
      .prepare(`SELECT id FROM ingredients WHERE name_normalized = 'organic buckwheat flour'`)
      .get();
    expect(row).toBeUndefined();
  });

  it('handles Ollama display-name slug collisions with existing ingredient IDs without PK crash', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig();

    const mockOllama: OllamaClient = {
      batchLookupIngredients: vi.fn().mockResolvedValue({
        model: 'ornith:9b',
        tokens_used: 85,
        estimates: [
          {
            query: 'Sous Vide Chicken Breast Pack',
            // Same display name as seeded ing_chicken_breast -> slug collides with existing PK!
            name: 'Chicken Breast',
            category: 'Protein',
            default_store_tag: 'general_supermarket',
            macros_per_100g: { kcal: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 },
            default_pack_size_g: 200,
            default_pack_price_sgd_min: 3.5,
            default_pack_price_sgd_max: 4.5,
          },
        ],
      }),
    };

    const res = await resolveIngredientsBatch(db, mockOllama, config, [
      'Sous Vide Chicken Breast Pack',
    ]);

    expect(res.results).toHaveLength(1);
    expect(res.results[0]!.resolution_source).toBe('ollama');
    expect(res.results[0]!.ingredient.id).not.toBe('ing_chicken_breast');
  });
});
