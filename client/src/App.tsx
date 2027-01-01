import { useCallback, useEffect, useMemo, useState } from 'react';
import { Moon, ShoppingBasket, Sun } from 'lucide-react';
import type { IngredientWithProducts, Menu, Product } from '@sg-grocer/shared';
import { fetchIngredients, fetchMeals, IS_STATIC_PREVIEW } from './api/client';
import { useCart } from './store/useCart';
import { BottomNav, type ActiveTab } from './components/BottomNav';
import { MealsTab } from './components/MealsTab';
import { IngredientsTab } from './components/IngredientsTab';
import { CartTab } from './components/CartTab';
import { NewMenuModal } from './components/NewMenuModal';
import { RunPlanOverlay } from './components/RunPlanOverlay';

type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'sg_grocer_theme_v1';

function getInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('meals');
  const [meals, setMeals] = useState<Menu[]>([]);
  const [ingredients, setIngredients] = useState<IngredientWithProducts[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runPlanOpen, setRunPlanOpen] = useState(false);
  const [editingMenu, setEditingMenu] = useState<Menu | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  const cart = useCart();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e: MediaQueryListEvent) => {
      try {
        if (!localStorage.getItem(THEME_STORAGE_KEY)) {
          setTheme(e.matches ? 'dark' : 'light');
        }
      } catch {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mq.addEventListener('change', onSystemChange);
    return () => mq.removeEventListener('change', onSystemChange);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [mealsList, ingResp] = await Promise.all([
        fetchMeals(),
        fetchIngredients(),
      ]);
      setMeals(mealsList);
      setIngredients(ingResp.ingredients);
      setCategories(ingResp.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach grocery server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const { ingredientsById, productsById } = useMemo(() => {
    const ingMap = new Map<string, IngredientWithProducts>();
    const prodMap = new Map<string, Product>();
    for (const ing of ingredients) {
      ingMap.set(ing.id, ing);
      for (const prod of ing.products) {
        prodMap.set(prod.id, prod);
      }
    }
    return { ingredientsById: ingMap, productsById: prodMap };
  }, [ingredients]);

  const editableMenusById = useMemo(() => {
    const map = new Map<string, Menu>();
    for (const meal of meals) {
      if (!meal.is_seeded) {
        map.set(meal.id, meal);
      }
    }
    return map;
  }, [meals]);

  const handleMenuUpdated = useCallback(
    (updated: Menu) => {
      const wasInCart = cart.meals.some((m) => m.menu_id === updated.id);
      setMeals((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      cart.syncMenuInCart(updated);
      setEditingMenu(null);
      showToast(
        wasInCart
          ? `Updated "${updated.name}" & synced Cart`
          : `Updated "${updated.name}"`
      );
    },
    [cart, showToast]
  );

  const hasStickyCartCta =
    activeTab === 'cart' && (cart.meals.length > 0 || cart.individualItems.length > 0);

  return (
    <div className="app-shell">
      <header className={`app-header ${scrolled ? 'scrolled' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <ShoppingBasket size={20} />
          </div>
          <div>
            <div className="brand-title">GaiGai Grocer</div>
            <p className="brand-subtitle">SG Macro &amp; Grocery Run Helper</p>
          </div>
        </div>

        <div className="header-actions">
          {IS_STATIC_PREVIEW && (
            <span
              className="preview-badge"
              title="Static GitHub Pages preview — data stays in browser localStorage with estimated routes"
            >
              Preview
            </span>
          )}
          <button
            id="theme-toggle-btn"
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </div>
      </header>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <main className={`app-main ${hasStickyCartCta ? 'has-sticky-cta' : ''}`}>
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}

        {activeTab === 'meals' && (
          <MealsTab
            meals={meals}
            ingredients={ingredients}
            loading={loading}
            onAddMeal={(meal) => {
              cart.addMealToCart(meal, 1);
              showToast(`Added "${meal.name}" to Cart`);
            }}
            onMenuCreated={(menu) => {
              setMeals((prev) => [menu, ...prev]);
              showToast(`Saved "${menu.name}" (${menu.visibility})`);
            }}
            onEditMenu={setEditingMenu}
            onMenuDeleted={(menuId) => {
              setMeals((prev) => prev.filter((m) => m.id !== menuId));
              showToast('Custom menu removed');
            }}
          />
        )}

        {activeTab === 'ingredients' && (
          <IngredientsTab
            ingredients={ingredients}
            categories={categories}
            loading={loading}
            onAddIngredient={(ing, qtyG, prefProdId) => {
              cart.addIndividualIngredient(ing, qtyG, prefProdId);
              showToast(`Added ${qtyG}g ${ing.name} to Cart`);
            }}
            onCatalogUpdated={loadData}
            onToast={showToast}
          />
        )}

        {activeTab === 'cart' && (
          <CartTab
            meals={cart.meals}
            individualItems={cart.individualItems}
            ingredientsById={ingredientsById}
            productsById={productsById}
            editableMenusById={editableMenusById}
            onEditMenu={setEditingMenu}
            onUpdateMealServings={cart.updateMealServings}
            onRemoveMeal={cart.removeMeal}
            onUpdateIndividualQty={cart.updateIndividualQty}
            onRemoveIndividualItem={cart.removeIndividualItem}
            onClearCart={() => {
              cart.clearCart();
              showToast('Cart cleared');
            }}
            onGoToMeals={() => setActiveTab('meals')}
            onLaunchRunPlan={() => setRunPlanOpen(true)}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        cartCount={cart.totalCartItems}
        onSelect={setActiveTab}
      />

      {editingMenu && (
        <NewMenuModal
          key={editingMenu.id}
          ingredients={ingredients}
          initialMenu={editingMenu}
          onClose={() => setEditingMenu(null)}
          onSaved={handleMenuUpdated}
        />
      )}

      {runPlanOpen && (
        <RunPlanOverlay
          meals={cart.meals}
          individualItems={cart.individualItems}
          onClose={() => setRunPlanOpen(false)}
        />
      )}
    </div>
  );
}
