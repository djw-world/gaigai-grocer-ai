import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { AuthMiddlewareSet } from '../middleware/auth.js';
import type { OllamaClient } from '../services/ollama.js';
import { resolveIngredientsBatch } from '../services/ingredientResolver.js';
import { loadCatalogFromDb } from '../services/runPlanner.js';

const resolveSchema = z.object({
  queries: z.array(z.string().trim().min(1).max(120)).min(1).max(25),
});

const preferenceSchema = z.object({
  preferred_product_id: z.string().nullable().optional().default(null),
  custom_price_sgd: z.number().positive().max(500).nullable().optional().default(null),
});

export function createIngredientsRouter(
  db: Database.Database,
  ollama: OllamaClient,
  config: AppConfig,
  auth: AuthMiddlewareSet
): Router {
  const router = Router();

  router.get('/', auth.optionalAuth, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const storeTag =
      typeof req.query.store_tag === 'string' ? req.query.store_tag.trim() : '';
    // Strictly derived from verified JWT; guests receive null preferences
    const userId = req.auth?.userId ?? null;

    const catalog = loadCatalogFromDb(db, userId);
    let items = Array.from(catalog.ingredientsById.values());

    if (category && category !== 'All') {
      items = items.filter((i) => i.category.toLowerCase() === category.toLowerCase());
    }

    if (storeTag && storeTag !== 'all') {
      items = items.filter((i) => i.default_store_tag === storeTag);
    }

    if (q) {
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.products.some(
            (p) =>
              p.brand.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
          )
      );
    }

    items.sort((a, b) => a.name.localeCompare(b.name));

    const categories = Array.from(
      new Set(Array.from(catalog.ingredientsById.values()).map((i) => i.category))
    ).sort();

    res.json({
      ingredients: items,
      categories,
      total: items.length,
    });
  });

  router.post('/resolve', async (req, res) => {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide a non-empty list of ingredient names in `queries`.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const result = await resolveIngredientsBatch(
        db,
        ollama,
        config,
        parsed.data.queries
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to resolve ingredients',
      });
    }
  });

  router.put('/:ingredientId/preference', auth.requireAuth, (req, res) => {
    const parsed = preferenceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid preference payload',
        details: parsed.error.flatten(),
      });
      return;
    }

    const ingredientId = req.params.ingredientId;
    if (!ingredientId) {
      res.status(400).json({ error: 'Missing ingredient ID' });
      return;
    }
    const userId = req.auth!.userId;
    const ingExists = db
      .prepare<string, { id: string }>(`SELECT id FROM ingredients WHERE id = ?`)
      .get(ingredientId);
    if (!ingExists) {
      res.status(404).json({ error: 'Ingredient not found' });
      return;
    }

    if (parsed.data.preferred_product_id) {
      const prodExists = db
        .prepare<[string, string], { id: string }>(
          `SELECT id FROM products WHERE id = ? AND canonical_ingredient_id = ?`
        )
        .get(parsed.data.preferred_product_id, ingredientId);
      if (!prodExists) {
        res.status(400).json({
          error: 'Selected product does not belong to this canonical ingredient',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO user_ingredient_preferences (
        user_id, canonical_ingredient_id, preferred_product_id, custom_price_sgd, updated_at
      ) VALUES (
        @user_id, @canonical_ingredient_id, @preferred_product_id, @custom_price_sgd, @updated_at
      )
      ON CONFLICT(user_id, canonical_ingredient_id) DO UPDATE SET
        preferred_product_id = excluded.preferred_product_id,
        custom_price_sgd = excluded.custom_price_sgd,
        updated_at = excluded.updated_at
    `).run({
      user_id: userId,
      canonical_ingredient_id: ingredientId,
      preferred_product_id: parsed.data.preferred_product_id,
      custom_price_sgd: parsed.data.custom_price_sgd,
      updated_at: now,
    });

    res.json({
      preference: {
        user_id: userId,
        canonical_ingredient_id: ingredientId,
        preferred_product_id: parsed.data.preferred_product_id,
        custom_price_sgd: parsed.data.custom_price_sgd,
        updated_at: now,
      },
    });
  });

  return router;
}
