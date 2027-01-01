import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShoppingBasket } from 'lucide-react';
import type { IngredientWithProducts, Menu, Product } from '@sg-grocer/shared';
import { fetchIngredients, fetchMeals, IS_STATIC_PREVIEW } from './api/client';
import { useCart } from './store/useCart';
import { BottomNav, type ActiveTab } from './components/BottomNav';
import { MealsTab } from './components/MealsTab';
import { IngredientsTab } from './components/IngredientsTab';
import { CartTab } from './components/CartTab';
import { NewMenuModal } from './components/NewMenuModal';
import { RunPlanOverlay } from './components/RunPlanOverlay';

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

  const cart = useCart();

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
      <header className="app-header">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <ShoppingBasket size={19} />
          </div>
          <div>
            <div className="brand-title">GaiGai Grocer</div>
            <p className="brand-subtitle">SG Macro &amp; Grocery Run Helper</p>
          </div>
        </div>
        {IS_STATIC_PREVIEW && (
          <span
            className="preview-badge"
            title="Static GitHub Pages preview — data stays in browser localStorage with estimated routes"
          >
            Preview
          </span>
        )}
      </header>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <main className={`app-main ${hasStickyCartCta ? 'has-sticky-cta' : ''}`}>
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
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
