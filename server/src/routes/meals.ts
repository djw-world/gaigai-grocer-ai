import crypto from 'node:crypto';
import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import {
  calculateItemMacros,
  calculateMealMacros,
  getEffectiveMacrosPer100g,
  type Menu,
  type MenuItem,
} from '@sg-grocer/shared';
import type { AuthMiddlewareSet } from '../middleware/auth.js';
import { loadCatalogFromDb } from '../services/runPlanner.js';

const menuItemInputSchema = z.object({
  canonical_ingredient_id: z.string().min(1),
  preferred_product_id: z.string().nullable().optional(),
  serving_qty_g: z.number().positive().max(5000),
  display_unit: z.string().max(40).nullable().optional(),
  notes: z.string().max(120).nullable().optional(),
});

const createMenuSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(30)).max(6).optional().default([]),
  servings: z.number().int().min(1).max(20).optional().default(1),
  visibility: z.enum(['private', 'public']).default('private'),
  items: z
    .array(menuItemInputSchema)
    .min(1, 'Please add at least one ingredient to your menu.'),
});

const updateMenuSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(6).optional(),
  servings: z.number().int().min(1).max(20).optional(),
  visibility: z.enum(['private', 'public']).optional(),
  items: z
    .array(menuItemInputSchema)
    .min(1, 'Please add at least one ingredient to your menu.')
    .optional(),
});

interface MenuRow {
  id: string;
  name: string;
  description: string;
  tags: string;
  servings: number;
  visibility: 'private' | 'public';
  author_id: string;
  is_seeded: number;
  created_at: string;
  updated_at: string;
}

interface MenuItemRow {
  id: string;
  menu_id: string;
  canonical_ingredient_id: string;
  preferred_product_id: string | null;
  serving_qty_g: number;
  display_unit: string | null;
  notes: string | null;
  sort_order: number;
}

function hydrateMenus(
  db: Database.Database,
  menuRows: MenuRow[],
  userId: string | null
): Menu[] {
  if (menuRows.length === 0) return [];
  const catalog = loadCatalogFromDb(db, userId);

  const itemStmt = db.prepare<string, MenuItemRow>(
    `SELECT * FROM menu_items WHERE menu_id = ? ORDER BY sort_order ASC`
  );

  return menuRows.map((row) => {
    const rawItems = itemStmt.all(row.id);
    const items: MenuItem[] = [];
    const macroInputs: Array<{
      serving_qty_g: number;
      macros_per_100g: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
    }> = [];

    for (const raw of rawItems) {
      const ing = catalog.ingredientsById.get(raw.canonical_ingredient_id);
      if (!ing) continue;

      const prefProdId =
        raw.preferred_product_id ?? ing.preference?.preferred_product_id ?? null;
      const preferredProduct = prefProdId
        ? catalog.productsById.get(prefProdId) ?? null
        : null;

      const effectiveMacros = getEffectiveMacrosPer100g(ing, preferredProduct);
      const itemMacros = calculateItemMacros(raw.serving_qty_g, effectiveMacros);

      macroInputs.push({
        serving_qty_g: raw.serving_qty_g,
        macros_per_100g: effectiveMacros,
      });

      items.push({
        id: raw.id,
        menu_id: raw.menu_id,
        canonical_ingredient_id: raw.canonical_ingredient_id,
        preferred_product_id: prefProdId,
        serving_qty_g: raw.serving_qty_g,
        display_unit: raw.display_unit,
        notes: raw.notes,
        sort_order: raw.sort_order,
        ingredient_name: ing.name,
        default_store_tag: ing.default_store_tag,
        effective_macros_per_100g: effectiveMacros,
        item_macros: itemMacros,
      });
    }

    return {
      id: row.id,
      name: row.name,
      description: row.description,
      tags: JSON.parse(row.tags) as string[],
      servings: row.servings,
      visibility: row.visibility,
      author_id: row.author_id,
      is_seeded: row.is_seeded === 1,
      created_at: row.created_at,
      updated_at: row.updated_at,
      items,
      macros_per_serving: calculateMealMacros(macroInputs, 1),
    };
  });
}

export function createMealsRouter(
  db: Database.Database,
  auth: AuthMiddlewareSet
): Router {
  const router = Router();

  router.get('/', auth.optionalAuth, (req, res) => {
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const visibility = typeof req.query.visibility === 'string' ? req.query.visibility.trim() : '';
    // Strictly derived from verified JWT; guests never see any user's private menus
    const userId = req.auth?.userId ?? null;

    const rows = userId
      ? db
          .prepare<string, MenuRow>(
            `SELECT * FROM menus
             WHERE visibility = 'public' OR author_id = ?
             ORDER BY is_seeded DESC, created_at DESC`
          )
          .all(userId)
      : db
          .prepare<[], MenuRow>(
            `SELECT * FROM menus
             WHERE visibility = 'public'
             ORDER BY is_seeded DESC, created_at DESC`
          )
          .all();

    let menus = hydrateMenus(db, rows, userId);

    if (visibility === 'private') {
      menus = userId
        ? menus.filter((m) => m.visibility === 'private' && m.author_id === userId)
        : [];
    } else if (visibility === 'public') {
      menus = menus.filter((m) => m.visibility === 'public');
    } else if (visibility === 'mine') {
      menus = userId
        ? menus.filter((m) => !m.is_seeded && m.author_id === userId)
        : [];
    }

    if (tag && tag !== 'All') {
      menus = menus.filter((m) =>
        m.tags.some((t) => t.toLowerCase() === tag.toLowerCase())
      );
    }

    if (search) {
      menus = menus.filter(
        (m) =>
          m.name.toLowerCase().includes(search) ||
          m.description.toLowerCase().includes(search) ||
          m.items.some((i) => i.ingredient_name?.toLowerCase().includes(search))
      );
    }

    res.json({ meals: menus });
  });

  router.post('/', auth.requireAuth, (req, res) => {
    const parsed = createMenuSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid menu payload',
        details: parsed.error.flatten(),
      });
      return;
    }

    const input = parsed.data;
    const authorId = req.auth!.userId;
    const now = new Date().toISOString();
    const menuId = `menu_${crypto.randomUUID().slice(0, 12)}`;

    // Verify all referenced canonical ingredients exist
    const checkIng = db.prepare<string, { id: string }>(`SELECT id FROM ingredients WHERE id = ?`);
    for (const item of input.items) {
      if (!checkIng.get(item.canonical_ingredient_id)) {
        res.status(400).json({
          error: `Unknown ingredient ID: ${item.canonical_ingredient_id}`,
        });
        return;
      }
    }

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO menus (id, name, description, tags, servings, visibility, author_id, is_seeded, created_at, updated_at)
        VALUES (@id, @name, @description, @tags, @servings, @visibility, @author_id, 0, @created_at, @updated_at)
      `).run({
        id: menuId,
        name: input.name,
        description: input.description,
        tags: JSON.stringify(input.tags),
        servings: input.servings,
        visibility: input.visibility,
        author_id: authorId,
        created_at: now,
        updated_at: now,
      });

      const insertItem = db.prepare(`
        INSERT INTO menu_items (
          id, menu_id, canonical_ingredient_id, preferred_product_id,
          serving_qty_g, display_unit, notes, sort_order
        ) VALUES (
          @id, @menu_id, @canonical_ingredient_id, @preferred_product_id,
          @serving_qty_g, @display_unit, @notes, @sort_order
        )
      `);

      input.items.forEach((item, idx) => {
        insertItem.run({
          id: `${menuId}_item_${idx + 1}`,
          menu_id: menuId,
          canonical_ingredient_id: item.canonical_ingredient_id,
          preferred_product_id: item.preferred_product_id ?? null,
          serving_qty_g: item.serving_qty_g,
          display_unit: item.display_unit ?? null,
          notes: item.notes ?? null,
          sort_order: idx,
        });
      });
    });

    tx();

    const row = db.prepare<string, MenuRow>(`SELECT * FROM menus WHERE id = ?`).get(menuId)!;
    const [hydrated] = hydrateMenus(db, [row], authorId);
    res.status(201).json({ meal: hydrated });
  });

  router.patch('/:id', auth.requireAuth, (req, res) => {
    const parsed = updateMenuSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }

    const menuId = req.params.id;
    if (!menuId) {
      res.status(400).json({ error: 'Missing menu ID' });
      return;
    }

    const existing = db
      .prepare<string, MenuRow>(`SELECT * FROM menus WHERE id = ?`)
      .get(menuId);
    if (!existing) {
      res.status(404).json({ error: 'Menu not found' });
      return;
    }
    if (existing.is_seeded === 1) {
      res.status(403).json({ error: 'Seeded starter menus cannot be modified' });
      return;
    }
    if (existing.author_id !== req.auth!.userId) {
      res.status(403).json({ error: 'You can only edit custom menus you created' });
      return;
    }

    const input = parsed.data;
    if (input.items) {
      const checkIng = db.prepare<string, { id: string }>(
        `SELECT id FROM ingredients WHERE id = ?`
      );
      for (const item of input.items) {
        if (!checkIng.get(item.canonical_ingredient_id)) {
          res.status(400).json({
            error: `Unknown ingredient ID: ${item.canonical_ingredient_id}`,
          });
          return;
        }
      }
    }

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      db.prepare(`
        UPDATE menus SET
          name = COALESCE(@name, name),
          description = COALESCE(@description, description),
          tags = COALESCE(@tags, tags),
          servings = COALESCE(@servings, servings),
          visibility = COALESCE(@visibility, visibility),
          updated_at = @updated_at
        WHERE id = @id
      `).run({
        id: existing.id,
        name: input.name ?? null,
        description: input.description ?? null,
        tags: input.tags ? JSON.stringify(input.tags) : null,
        servings: input.servings ?? null,
        visibility: input.visibility ?? null,
        updated_at: now,
      });

      if (input.items) {
        db.prepare(`DELETE FROM menu_items WHERE menu_id = ?`).run(existing.id);

        const insertItem = db.prepare(`
          INSERT INTO menu_items (
            id, menu_id, canonical_ingredient_id, preferred_product_id,
            serving_qty_g, display_unit, notes, sort_order
          ) VALUES (
            @id, @menu_id, @canonical_ingredient_id, @preferred_product_id,
            @serving_qty_g, @display_unit, @notes, @sort_order
          )
        `);

        input.items.forEach((item, idx) => {
          insertItem.run({
            id: `${existing.id}_item_${idx + 1}`,
            menu_id: existing.id,
            canonical_ingredient_id: item.canonical_ingredient_id,
            preferred_product_id: item.preferred_product_id ?? null,
            serving_qty_g: item.serving_qty_g,
            display_unit: item.display_unit ?? null,
            notes: item.notes ?? null,
            sort_order: idx,
          });
        });
      }
    });

    tx();

    const updated = db.prepare<string, MenuRow>(`SELECT * FROM menus WHERE id = ?`).get(existing.id)!;
    const [hydrated] = hydrateMenus(db, [updated], req.auth!.userId);
    res.json({ meal: hydrated });
  });

  router.delete('/:id', auth.requireAuth, (req, res) => {
    const menuId = req.params.id;
    if (!menuId) {
      res.status(400).json({ error: 'Missing menu ID' });
      return;
    }

    const existing = db
      .prepare<string, MenuRow>(`SELECT * FROM menus WHERE id = ?`)
      .get(menuId);
    if (!existing) {
      res.status(404).json({ error: 'Menu not found' });
      return;
    }
    if (existing.is_seeded === 1) {
      res.status(403).json({ error: 'Seeded starter menus cannot be deleted' });
      return;
    }
    if (existing.author_id !== req.auth!.userId) {
      res.status(403).json({ error: 'You can only delete custom menus you created' });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(`DELETE FROM menus WHERE id = ?`).run(existing.id);
      db.prepare(`DELETE FROM cart_items WHERE user_id = ? AND menu_id = ?`).run(
        req.auth!.userId,
        existing.id
      );
    });
    tx();
    res.status(204).send();
  });

  return router;
}
