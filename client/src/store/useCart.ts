import { useCallback, useEffect, useState } from 'react';
import type {
  CartIndividualItem,
  CartMealEntry,
  IngredientWithProducts,
  Menu,
} from '@sg-grocer/shared';

interface StoredCartState {
  meals: CartMealEntry[];
  individualItems: CartIndividualItem[];
}

const STORAGE_KEY = 'sg_grocer_cart_v1';

function loadInitialCart(): StoredCartState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { meals: [], individualItems: [] };
    const parsed = JSON.parse(raw) as Partial<StoredCartState>;
    return {
      meals: Array.isArray(parsed.meals) ? parsed.meals : [],
      individualItems: Array.isArray(parsed.individualItems) ? parsed.individualItems : [],
    };
  } catch {
    return { meals: [], individualItems: [] };
  }
}

export function useCart() {
  const [cart, setCart] = useState<StoredCartState>(loadInitialCart);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota failures
    }
  }, [cart]);

  const addMealToCart = useCallback((menu: Menu, servings = 1) => {
    setCart((prev) => {
      const existingIdx = prev.meals.findIndex((m) => m.menu_id === menu.id);
      if (existingIdx >= 0) {
        const nextMeals = [...prev.meals];
        const current = nextMeals[existingIdx]!;
        nextMeals[existingIdx] = {
          ...current,
          servings: Math.min(20, current.servings + servings),
        };
        return { ...prev, meals: nextMeals };
      }

      const entry: CartMealEntry = {
        cart_entry_id: `cart_meal_${menu.id}`,
        menu_id: menu.id,
        name: menu.name,
        servings: Math.max(1, servings),
        items: menu.items.map((item) => ({
          canonical_ingredient_id: item.canonical_ingredient_id,
          ingredient_name: item.ingredient_name ?? item.canonical_ingredient_id,
          serving_qty_g: item.serving_qty_g,
          preferred_product_id: null,
        })),
      };
      return { ...prev, meals: [...prev.meals, entry] };
    });
  }, []);

  const updateMealServings = useCallback((cartEntryId: string, delta: number) => {
    setCart((prev) => {
      const nextMeals = prev.meals
        .map((m) => {
          if (m.cart_entry_id !== cartEntryId) return m;
          const nextServings = m.servings + delta;
          if (nextServings <= 0) return null;
          return { ...m, servings: Math.min(20, nextServings) };
        })
        .filter((m): m is CartMealEntry => m !== null);
      return { ...prev, meals: nextMeals };
    });
  }, []);

  const removeMeal = useCallback((cartEntryId: string) => {
    setCart((prev) => ({
      ...prev,
      meals: prev.meals.filter((m) => m.cart_entry_id !== cartEntryId),
    }));
  }, []);

  const syncMenuInCart = useCallback((menu: Menu) => {
    setCart((prev) => {
      const hasMatch = prev.meals.some((m) => m.menu_id === menu.id);
      if (!hasMatch) return prev;
      return {
        ...prev,
        meals: prev.meals.map((m) =>
          m.menu_id !== menu.id
            ? m
            : {
                ...m,
                name: menu.name,
                items: menu.items.map((item) => ({
                  canonical_ingredient_id: item.canonical_ingredient_id,
                  ingredient_name: item.ingredient_name ?? item.canonical_ingredient_id,
                  serving_qty_g: item.serving_qty_g,
                  preferred_product_id: null,
                })),
              }
        ),
      };
    });
  }, []);

  const addIndividualIngredient = useCallback(
    (
      ingredient: IngredientWithProducts,
      qtyG: number,
      preferredProductId?: string | null
    ) => {
      const safeQty = Math.max(5, Math.round(qtyG));
      setCart((prev) => {
        const existingIdx = prev.individualItems.findIndex(
          (item) => item.canonical_ingredient_id === ingredient.id
        );
        if (existingIdx >= 0) {
          const next = [...prev.individualItems];
          const curr = next[existingIdx]!;
          next[existingIdx] = {
            ...curr,
            serving_qty_g: curr.serving_qty_g + safeQty,
            preferred_product_id:
              preferredProductId !== undefined
                ? preferredProductId
                : curr.preferred_product_id,
          };
          return { ...prev, individualItems: next };
        }

        const entry: CartIndividualItem = {
          cart_entry_id: `cart_ind_${ingredient.id}`,
          canonical_ingredient_id: ingredient.id,
          ingredient_name: ingredient.name,
          serving_qty_g: safeQty,
          preferred_product_id: preferredProductId ?? null,
        };
        return { ...prev, individualItems: [...prev.individualItems, entry] };
      });
    },
    []
  );

  const updateIndividualQty = useCallback((cartEntryId: string, deltaG: number) => {
    setCart((prev) => {
      const next = prev.individualItems
        .map((item) => {
          if (item.cart_entry_id !== cartEntryId) return item;
          const nextQty = item.serving_qty_g + deltaG;
          if (nextQty <= 0) return null;
          return { ...item, serving_qty_g: nextQty };
        })
        .filter((item): item is CartIndividualItem => item !== null);
      return { ...prev, individualItems: next };
    });
  }, []);

  const removeIndividualItem = useCallback((cartEntryId: string) => {
    setCart((prev) => ({
      ...prev,
      individualItems: prev.individualItems.filter((i) => i.cart_entry_id !== cartEntryId),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setCart({ meals: [], individualItems: [] });
  }, []);

  const totalCartItems =
    cart.meals.reduce((acc, m) => acc + m.servings, 0) + cart.individualItems.length;

  return {
    meals: cart.meals,
    individualItems: cart.individualItems,
    totalCartItems,
    addMealToCart,
    updateMealServings,
    removeMeal,
    syncMenuInCart,
    addIndividualIngredient,
    updateIndividualQty,
    removeIndividualItem,
    clearCart,
  };
}
