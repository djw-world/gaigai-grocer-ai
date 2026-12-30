import type { MacrosPer100g, StoreTag } from '@sg-grocer/shared';
import type { AppConfig } from '../config.js';

export interface OllamaIngredientEstimate {
  query: string;
  name: string;
  category: string;
  default_store_tag: StoreTag;
  macros_per_100g: MacrosPer100g;
  default_pack_size_g: number;
  default_pack_price_sgd_min: number;
  default_pack_price_sgd_max: number;
}

export interface OllamaBatchResult {
  estimates: OllamaIngredientEstimate[];
  tokens_used: number;
  model: string;
}

export interface OllamaClient {
  batchLookupIngredients(names: string[]): Promise<OllamaBatchResult>;
}

const VALID_STORE_TAGS = new Set<StoreTag>([
  'general_supermarket',
  'specialty_baking_health',
  'japanese_asian',
  'wet_market',
]);

function clampPositive(val: unknown, fallback: number, max = 10000): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(num, max);
}

function parseStoreTag(val: unknown): StoreTag {
  if (typeof val === 'string' && VALID_STORE_TAGS.has(val as StoreTag)) {
    return val as StoreTag;
  }
  return 'general_supermarket';
}

export function createOllamaClient(config: AppConfig): OllamaClient {
  return {
    async batchLookupIngredients(names: string[]): Promise<OllamaBatchResult> {
      if (names.length === 0) {
        return { estimates: [], tokens_used: 0, model: config.ollamaModel };
      }

      const systemPrompt = [
        'You are a Singapore grocery nutrition and retail pack estimator.',
        'Return ONLY a valid JSON object matching: { "items": [ { "query": string, "name": string, "category": string, "default_store_tag": "general_supermarket" | "specialty_baking_health" | "japanese_asian" | "wet_market", "macros_per_100g": { "kcal": number, "protein_g": number, "carbs_g": number, "fat_g": number }, "default_pack_size_g": number, "default_pack_price_sgd_min": number, "default_pack_price_sgd_max": number } ] }.',
        'Use Singapore retail pack sizes in grams and rough SGD prices (FairPrice, RedMan/Phoon Huat, Don Don Donki, or Wet Markets).',
      ].join(' ');

      const userPrompt = `Estimate macros per 100g, typical Singapore retail pack size (g), SGD pack price range, and store tag for these ingredients in a single JSON response: ${JSON.stringify(names)}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.ollamaTimeoutMs);

      try {
        const response = await fetch(`${config.ollamaBaseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: config.ollamaModel,
            stream: false,
            format: 'json',
            options: { temperature: 0.1 },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });

        if (!response.ok) {
          throw new Error(`Ollama returned HTTP ${response.status}`);
        }

        const payload = (await response.json()) as {
          message?: { content?: string };
          prompt_eval_count?: number;
          eval_count?: number;
        };

        const rawContent = payload.message?.content ?? '{}';
        const parsed = JSON.parse(rawContent) as { items?: Array<Record<string, unknown>> };
        const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

        const estimates: OllamaIngredientEstimate[] = rawItems.map((item, idx) => {
          const fallbackQuery = names[idx] ?? String(item.query ?? item.name ?? 'Ingredient');
          const macrosRaw = (item.macros_per_100g ?? {}) as Record<string, unknown>;
          const minPrice = clampPositive(item.default_pack_price_sgd_min, 3.5, 200);
          const maxPrice = Math.max(
            minPrice,
            clampPositive(item.default_pack_price_sgd_max, minPrice + 1.5, 250)
          );

          return {
            query: typeof item.query === 'string' && item.query.trim() ? item.query.trim() : fallbackQuery,
            name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : fallbackQuery,
            category: typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'Pantry',
            default_store_tag: parseStoreTag(item.default_store_tag),
            macros_per_100g: {
              kcal: Math.round(clampPositive(macrosRaw.kcal, 120, 900)),
              protein_g: Math.round(clampPositive(macrosRaw.protein_g, 5, 100) * 10) / 10,
              carbs_g: Math.round(clampPositive(macrosRaw.carbs_g, 15, 100) * 10) / 10,
              fat_g: Math.round(clampPositive(macrosRaw.fat_g, 4, 100) * 10) / 10,
            },
            default_pack_size_g: Math.max(25, Math.round(clampPositive(item.default_pack_size_g, 300, 10000))),
            default_pack_price_sgd_min: Math.round(minPrice * 100) / 100,
            default_pack_price_sgd_max: Math.round(maxPrice * 100) / 100,
          };
        });

        const tokensUsed =
          (typeof payload.prompt_eval_count === 'number' ? payload.prompt_eval_count : 0) +
          (typeof payload.eval_count === 'number' ? payload.eval_count : 0);

        return {
          estimates,
          tokens_used: tokensUsed > 0 ? tokensUsed : Math.max(1, names.length * 40),
          model: config.ollamaModel,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
