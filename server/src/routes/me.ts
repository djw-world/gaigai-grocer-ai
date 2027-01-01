import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import {
  isValidSgPostalCode,
  type CartIndividualItem,
  type CartMealEntry,
  type UserCartResponse,
  type UserState,
} from '@sg-grocer/shared';
import type { AuthMiddlewareSet } from '../middleware/auth.js';

const updateStateSchema = z.object({
  last_postal_code: z
    .string()
    .trim()
    .refine((v) => v === '' || isValidSgPostalCode(v), {
      message: 'Please enter a valid 6-digit Singapore postal code (e.g. 238839 or 529510).',
    })
    .nullable(),
});

const cartMealItemSchema = z.object({
  canonical_ingredient_id: z.string().min(1).max(120),
  ingredient_name: z.string().min(1).max(160),
  serving_qty_g: z.number().positive().max(10000),
  preferred_product_id: z.string().nullable().optional(),
});

const cartMealEntrySchema = z.object({
  cart_entry_id: z.string().min(1).max(140),
  menu_id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  servings: z.number().int().min(1).max(50),
  items: z.array(cartMealItemSchema).min(1).max(60),
});

const cartIndividualItemSchema = z.object({
  cart_entry_id: z.string().min(1).max(140),
  canonical_ingredient_id: z.string().min(1).max(120),
  ingredient_name: z.string().min(1).max(160),
  serving_qty_g: z.number().positive().max(20000),
  preferred_product_id: z.string().nullable().optional(),
});

const updateCartSchema = z.object({
  meals: z.array(cartMealEntrySchema).max(50).default([]),
  individual_items: z.array(cartIndividualItemSchema).max(150).default([]),
});

interface UserStateRow {
  user_id: string;
  last_postal_code: string | null;
  updated_at: string;
}

interface CartItemRow {
  id: string;
  user_id: string;
  item_type: 'meal' | 'ingredient';
  menu_id: string | null;
  canonical_ingredient_id: string | null;
  servings: number | null;
  serving_qty_g: number | null;
  preferred_product_id: string | null;
  payload_json: string | null;
  sort_order: number;
  updated_at: string;
}

interface LiveMenuRow {
  id: string;
  name: string;
  visibility: 'private' | 'public';
  author_id: string;
}

interface LiveMenuItemRow {
  canonical_ingredient_id: string;
  ingredient_name: string;
  serving_qty_g: number;
}

function hydrateUserCart(db: Database.Database, userId: string): UserCartResponse {
  const rows = db
    .prepare<string, CartItemRow>(
      `SELECT * FROM cart_items WHERE user_id = ? ORDER BY sort_order ASC`
    )
    .all(userId);

  const meals: CartMealEntry[] = [];
  const individualItems: CartIndividualItem[] = [];
  let latestUpdatedAt: string | null = null;

  const selectMenu = db.prepare<string, LiveMenuRow>(
    `SELECT id, name, visibility, author_id FROM menus WHERE id = ?`
  );
  const selectMenuItems = db.prepare<string, LiveMenuItemRow>(
    `SELECT mi.canonical_ingredient_id, i.name AS ingredient_name, mi.serving_qty_g
     FROM menu_items mi
     JOIN ingredients i ON i.id = mi.canonical_ingredient_id
     WHERE mi.menu_id = ?
     ORDER BY mi.sort_order ASC`
  );
  const selectIngredient = db.prepare<string, { id: string; name: string }>(
    `SELECT id, name FROM ingredients WHERE id = ?`
  );

  for (const row of rows) {
    if (!latestUpdatedAt || row.updated_at > latestUpdatedAt) {
      latestUpdatedAt = row.updated_at;
    }

    if (row.item_type === 'meal' && row.menu_id) {
      let snapshot: Partial<CartMealEntry> = {};
      if (row.payload_json) {
        try {
          snapshot = JSON.parse(row.payload_json) as Partial<CartMealEntry>;
        } catch {
          snapshot = {};
        }
      }

      const liveMenu = selectMenu.get(row.menu_id);
      const canUseLiveMenu =
        liveMenu && (liveMenu.visibility === 'public' || liveMenu.author_id === userId);

      if (canUseLiveMenu) {
        const liveItems = selectMenuItems.all(liveMenu.id);
        if (liveItems.length > 0) {
          meals.push({
            cart_entry_id: snapshot.cart_entry_id ?? `cart_meal_${liveMenu.id}`,
            menu_id: liveMenu.id,
            name: liveMenu.name,
            servings: Math.max(1, row.servings ?? 1),
            items: liveItems.map((it) => ({
              canonical_ingredient_id: it.canonical_ingredient_id,
              ingredient_name: it.ingredient_name,
              serving_qty_g: it.serving_qty_g,
              preferred_product_id: null,
            })),
          });
          continue;
        }
      }

      if (snapshot.name && Array.isArray(snapshot.items) && snapshot.items.length > 0) {
        meals.push({
          cart_entry_id: snapshot.cart_entry_id ?? `cart_meal_${row.menu_id}`,
          menu_id: row.menu_id,
          name: snapshot.name,
          servings: Math.max(1, row.servings ?? 1),
          items: snapshot.items,
        });
      }
      continue;
    }

    if (row.item_type === 'ingredient' && row.canonical_ingredient_id) {
      let snapshot: Partial<CartIndividualItem> = {};
      if (row.payload_json) {
        try {
          snapshot = JSON.parse(row.payload_json) as Partial<CartIndividualItem>;
        } catch {
          snapshot = {};
        }
      }

      const liveIng = selectIngredient.get(row.canonical_ingredient_id);
      const name = liveIng?.name ?? snapshot.ingredient_name ?? row.canonical_ingredient_id;
      const qtyG = row.serving_qty_g ?? snapshot.serving_qty_g ?? 0;
      if (qtyG <= 0) continue;

      individualItems.push({
        cart_entry_id: snapshot.cart_entry_id ?? `cart_ind_${row.canonical_ingredient_id}`,
        canonical_ingredient_id: row.canonical_ingredient_id,
        ingredient_name: name,
        serving_qty_g: qtyG,
        preferred_product_id: row.preferred_product_id ?? null,
      });
    }
  }

  return {
    meals,
    individual_items: individualItems,
    updated_at: latestUpdatedAt,
  };
}

export function createMeRouter(
  db: Database.Database,
  auth: AuthMiddlewareSet
): Router {
  const router = Router();
  router.use(auth.requireAuth);

  router.get('/state', (req, res) => {
    const identity = req.auth!;
    const row = db
      .prepare<string, UserStateRow>(
        `SELECT user_id, last_postal_code, updated_at FROM user_state WHERE user_id = ?`
      )
      .get(identity.userId);

    const state: UserState = {
      user_id: identity.userId,
      email: identity.email,
      last_postal_code: row?.last_postal_code ?? null,
      updated_at: row?.updated_at ?? null,
    };

    res.json(state);
  });

  router.put('/state', (req, res) => {
    const parsed = updateStateSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid user state payload';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const identity = req.auth!;
    const normalizedPostal =
      parsed.data.last_postal_code && parsed.data.last_postal_code.trim()
        ? parsed.data.last_postal_code.trim()
        : null;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO user_state (user_id, last_postal_code, updated_at)
      VALUES (@user_id, @last_postal_code, @updated_at)
      ON CONFLICT(user_id) DO UPDATE SET
        last_postal_code = excluded.last_postal_code,
        updated_at = excluded.updated_at
    `).run({
      user_id: identity.userId,
      last_postal_code: normalizedPostal,
      updated_at: now,
    });

    const state: UserState = {
      user_id: identity.userId,
      email: identity.email,
      last_postal_code: normalizedPostal,
      updated_at: now,
    };

    res.json(state);
  });

  router.get('/cart', (req, res) => {
    const identity = req.auth!;
    res.json(hydrateUserCart(db, identity.userId));
  });

  router.put('/cart', (req, res) => {
    const parsed = updateCartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid cart payload',
        details: parsed.error.flatten(),
      });
      return;
    }

    const identity = req.auth!;
    const now = new Date().toISOString();
    const { meals, individual_items } = parsed.data;

    const tx = db.transaction(() => {
      db.prepare(`DELETE FROM cart_items WHERE user_id = ?`).run(identity.userId);

      const insertStmt = db.prepare(`
        INSERT INTO cart_items (
          id, user_id, item_type, menu_id, canonical_ingredient_id,
          servings, serving_qty_g, preferred_product_id, payload_json, sort_order, updated_at
        ) VALUES (
          @id, @user_id, @item_type, @menu_id, @canonical_ingredient_id,
          @servings, @serving_qty_g, @preferred_product_id, @payload_json, @sort_order, @updated_at
        )
      `);

      let sortOrder = 0;

      for (const meal of meals) {
        insertStmt.run({
          id: `${identity.userId}:meal:${meal.menu_id}:${sortOrder}`,
          user_id: identity.userId,
          item_type: 'meal',
          menu_id: meal.menu_id,
          canonical_ingredient_id: null,
          servings: meal.servings,
          serving_qty_g: null,
          preferred_product_id: null,
          payload_json: JSON.stringify({
            cart_entry_id: meal.cart_entry_id,
            name: meal.name,
            items: meal.items,
          }),
          sort_order: sortOrder++,
          updated_at: now,
        });
      }

      for (const item of individual_items) {
        insertStmt.run({
          id: `${identity.userId}:ing:${item.canonical_ingredient_id}:${sortOrder}`,
          user_id: identity.userId,
          item_type: 'ingredient',
          menu_id: null,
          canonical_ingredient_id: item.canonical_ingredient_id,
          servings: null,
          serving_qty_g: item.serving_qty_g,
          preferred_product_id: item.preferred_product_id ?? null,
          payload_json: JSON.stringify({
            cart_entry_id: item.cart_entry_id,
            ingredient_name: item.ingredient_name,
          }),
          sort_order: sortOrder++,
          updated_at: now,
        });
      }
    });

    tx();

    res.json(hydrateUserCart(db, identity.userId));
  });

  return router;
}
