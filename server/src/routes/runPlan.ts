import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { isValidSgPostalCode, type StoreBranch } from '@sg-grocer/shared';
import type { AppConfig } from '../config.js';
import type { AuthMiddlewareSet } from '../middleware/auth.js';
import type { OneMapService } from '../services/onemap.js';
import { generateRunPlan } from '../services/runPlanner.js';
import { syncSingaporeStores } from '../services/storeSync.js';

const runPlanSchema = z.object({
  postal_code: z
    .string()
    .trim()
    .refine(isValidSgPostalCode, {
      message: 'Please enter a valid 6-digit Singapore postal code (e.g. 238839 or 529510).',
    }),
  mode: z.enum(['walk', 'drive', 'cycle', 'pt']).default('walk'),
  meals: z
    .array(
      z.object({
        menu_id: z.string().optional(),
        name: z.string().min(1),
        servings: z.number().int().min(1).max(50),
        items: z.array(
          z.object({
            canonical_ingredient_id: z.string().min(1),
            serving_qty_g: z.number().positive(),
            preferred_product_id: z.string().nullable().optional(),
          })
        ),
      })
    )
    .default([]),
  individual_items: z
    .array(
      z.object({
        canonical_ingredient_id: z.string().min(1),
        serving_qty_g: z.number().positive(),
        preferred_product_id: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export function createRunPlanRouter(
  db: Database.Database,
  onemap: OneMapService,
  config: AppConfig,
  auth: AuthMiddlewareSet
): Router {
  const router = Router();

  router.post('/run-plan', auth.optionalAuth, async (req, res) => {
    const parsed = runPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid Run Plan request';
      res.status(400).json({
        error: firstIssue,
        details: parsed.error.flatten(),
      });
      return;
    }

    if (
      parsed.data.meals.length === 0 &&
      parsed.data.individual_items.length === 0
    ) {
      res.status(400).json({
        error: 'Add at least one meal or ingredient to your Cart before planning a run.',
      });
      return;
    }

    try {
      const authenticatedUserId = req.auth?.userId;
      const plan = await generateRunPlan(db, onemap, {
        ...parsed.data,
        user_id: authenticatedUserId,
      });

      if (authenticatedUserId) {
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO user_state (user_id, last_postal_code, updated_at)
          VALUES (@user_id, @last_postal_code, @updated_at)
          ON CONFLICT(user_id) DO UPDATE SET
            last_postal_code = excluded.last_postal_code,
            updated_at = excluded.updated_at
        `).run({
          user_id: authenticatedUserId,
          last_postal_code: parsed.data.postal_code,
          updated_at: now,
        });
      }

      res.json(plan);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to generate grocery run plan.',
      });
    }
  });

  router.get('/stores', (req, res) => {
    const storeTag = typeof req.query.store_tag === 'string' ? req.query.store_tag.trim() : '';
    const rows = storeTag
      ? db
          .prepare<string, StoreBranch>(`SELECT * FROM store_branches WHERE store_tag = ? ORDER BY branch_name`)
          .all(storeTag)
      : db
          .prepare<[], StoreBranch>(`SELECT * FROM store_branches ORDER BY store_tag, branch_name`)
          .all();

    res.json({ stores: rows, total: rows.length });
  });

  router.post('/stores/refresh', async (_req, res) => {
    const summary = await syncSingaporeStores(db, config);
    res.json(summary);
  });

  return router;
}
