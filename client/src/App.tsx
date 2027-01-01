import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogIn, Moon, ShoppingBasket, Sun } from 'lucide-react';
import type { IngredientWithProducts, Menu, Product } from '@sg-grocer/shared';
import {
  fetchIngredients,
  fetchMeals,
  fetchUserCart,
  fetchUserState,
  IS_STATIC_PREVIEW,
  saveUserCart,
  saveUserState,
} from './api/client';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { clearStoredGuestCart, useCart } from './store/useCart';
import { BottomNav, type ActiveTab } from './components/BottomNav';
import { MealsTab } from './components/MealsTab';
import { IngredientsTab } from './components/IngredientsTab';
import { CartTab } from './components/CartTab';
import { NewMenuModal } from './components/NewMenuModal';
import { RunPlanOverlay } from './components/RunPlanOverlay';
import {
  AuthPromptModal,
  type AuthModalMode,
  type AuthPromptReason,
} from './components/AuthPromptModal';

type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'sg_grocer_theme_v1';
const POSTAL_STORAGE_KEY = 'sg_grocer_postal_v1';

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

function getUserChipLabel(name?: string | null, email?: string | null): string {
  if (name && name.trim()) {
    return name.trim().split(/\s+/)[0] ?? 'Account';
  }
  if (email && email.includes('@')) {
    return email.split('@')[0] ?? 'Account';
  }
  return 'Account';
}

function AppContent() {
  const auth = useAuth();
  const isAuthenticated = Boolean(auth.user);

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

  const [savedPostalCode, setSavedPostalCode] = useState<string | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [authModal, setAuthModal] = useState<{
    mode: AuthModalMode;
    reason?: AuthPromptReason;
  } | null>(null);

  const cart = useCart({ persistToLocalStorage: !isAuthenticated });
  const lastSavedCartVersionRef = useRef<number>(0);
  const cartRef = useRef(cart);
  cartRef.current = cart;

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
    const id = window.setTimeout(() => setToast(null), 2800);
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

  // Load initial public/guest catalog once auth finishes initializing
  useEffect(() => {
    if (auth.loading) return;
    if (!auth.user) {
      setHydratedUserId(null);
      setSavedPostalCode(null);
      void loadData();
    }
  }, [auth.loading, auth.user, loadData]);

  const hydrateAccountState = useCallback(
    async (userId: string, email: string | null) => {
      try {
        setError(null);
        // Reset-on-login: discard local guest cart and load account state from SQLite
        clearStoredGuestCart();
        const [mealsList, ingResp, userState, userCart] = await Promise.all([
          fetchMeals(),
          fetchIngredients(),
          fetchUserState(),
          fetchUserCart(),
        ]);

        setMeals(mealsList);
        setIngredients(ingResp.ingredients);
        setCategories(ingResp.categories);
        setSavedPostalCode(userState.last_postal_code);
        cartRef.current.replaceCart({
          meals: userCart.meals,
          individualItems: userCart.individual_items,
        });
        lastSavedCartVersionRef.current = cartRef.current.mutationVersion;
        setHydratedUserId(userId);
        setAuthModal((curr) =>
          curr?.mode === 'confirm_cart_reset' || curr?.mode === 'sign_in' ? null : curr
        );
        showToast(
          email
            ? `Signed in as ${email} — account synced`
            : 'Signed in — loaded your saved account state'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load your saved account data.');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  // Trigger account hydration whenever a user signs in (with non-empty guest cart guard)
  useEffect(() => {
    if (auth.loading || !auth.user) return;
    if (hydratedUserId === auth.user.id) return;

    const preConfirmed = auth.consumePreLoginConfirmation();
    const hasGuestCart = !cartRef.current.isEmpty;

    if (hasGuestCart && !preConfirmed) {
      setLoading(false);
      setAuthModal({ mode: 'confirm_cart_reset' });
      return;
    }

    void hydrateAccountState(auth.user.id, auth.user.email);
  }, [auth, hydratedUserId, hydrateAccountState]);

  // Sync user-initiated cart mutations to SQLite while logged in and hydrated
  useEffect(() => {
    if (!auth.user || hydratedUserId !== auth.user.id) return;
    if (cart.mutationVersion === lastSavedCartVersionRef.current) return;

    const targetVersion = cart.mutationVersion;
    const timer = window.setTimeout(() => {
      void saveUserCart({
        meals: cart.meals,
        individual_items: cart.individualItems,
      })
        .then(() => {
          lastSavedCartVersionRef.current = targetVersion;
        })
        .catch(() => {
          // non-blocking sync failure; next mutation retries
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [auth.user, hydratedUserId, cart.meals, cart.individualItems, cart.mutationVersion]);

  const handleRequireAuth = useCallback((reason: AuthPromptReason) => {
    setAuthModal({ mode: 'sign_in', reason });
  }, []);

  const handleSignInWithGoogle = useCallback(async () => {
    return auth.signInWithGoogle({ confirmCartReset: !cartRef.current.isEmpty });
  }, [auth]);

  const handleConfirmCartReset = useCallback(async () => {
    if (!auth.user) return;
    await hydrateAccountState(auth.user.id, auth.user.email);
  }, [auth.user, hydrateAccountState]);

  const handleSignOut = useCallback(
    async (keepGuestCart = false) => {
      await auth.signOut();
      setHydratedUserId(null);
      setSavedPostalCode(null);
      setEditingMenu(null);
      if (!keepGuestCart) {
        cartRef.current.resetForGuest();
        try {
          localStorage.removeItem(POSTAL_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      }
      await loadData();
      showToast('Signed out — browsing as guest');
    },
    [auth, loadData, showToast]
  );

  const handlePostalCodeSaved = useCallback(
    (postal: string) => {
      if (!auth.user || hydratedUserId !== auth.user.id) return;
      setSavedPostalCode(postal);
      void saveUserState(postal).catch(() => {
        // Run Plan endpoint also persists last_postal_code
      });
    },
    [auth.user, hydratedUserId]
  );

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
      if (meal.is_seeded) continue;
      if (IS_STATIC_PREVIEW || (auth.user && meal.author_id === auth.user.id)) {
        map.set(meal.id, meal);
      }
    }
    return map;
  }, [meals, auth.user]);

  const handleRequestEditMenu = useCallback(
    (menu: Menu) => {
      if (!isAuthenticated && !IS_STATIC_PREVIEW) {
        handleRequireAuth('edit_menu');
        return;
      }
      setEditingMenu(menu);
    },
    [isAuthenticated, handleRequireAuth]
  );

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
          <div className="brand-text">
            <div className="brand-title">GaiGai Grocer</div>
            <p className="brand-subtitle">SG Macro &amp; Grocery Run Helper</p>
          </div>
        </div>

        <div className="header-actions">
          {IS_STATIC_PREVIEW ? (
            <span
              className="preview-badge"
              title="Static GitHub Pages preview — data stays in browser localStorage with estimated routes"
            >
              Preview
            </span>
          ) : auth.user ? (
            <button
              id="header-account-btn"
              type="button"
              className="auth-chip auth-chip-signed-in"
              onClick={() => setAuthModal({ mode: 'account' })}
              aria-label={`Account menu for ${auth.user.email ?? 'signed-in user'}`}
            >
              <span className="auth-avatar" aria-hidden="true">
                {auth.user.avatar_url ? (
                  <img src={auth.user.avatar_url} alt="" referrerPolicy="no-referrer" />
                ) : (
                  (auth.user.name?.[0] ?? auth.user.email?.[0] ?? 'G').toUpperCase()
                )}
              </span>
              <span className="auth-chip-label">
                {getUserChipLabel(auth.user.name, auth.user.email)}
              </span>
            </button>
          ) : (
            <button
              id="header-signin-btn"
              type="button"
              className="auth-chip"
              onClick={() => setAuthModal({ mode: 'sign_in', reason: 'header' })}
            >
              <LogIn size={15} />
              <span>Sign in</span>
            </button>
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
        {auth.authError && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            {auth.authError}
          </div>
        )}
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
            isAuthenticated={isAuthenticated}
            currentUserId={auth.user?.id ?? null}
            onRequireAuth={handleRequireAuth}
            onAddMeal={(meal) => {
              cart.addMealToCart(meal, 1);
              showToast(`Added "${meal.name}" to Cart`);
            }}
            onMenuCreated={(menu) => {
              setMeals((prev) => [menu, ...prev]);
              showToast(`Saved "${menu.name}" (${menu.visibility})`);
            }}
            onEditMenu={handleRequestEditMenu}
            onMenuDeleted={(menuId) => {
              setMeals((prev) => prev.filter((m) => m.id !== menuId));
              cart.removeMealByMenuId(menuId);
              showToast('Custom menu removed');
            }}
          />
        )}

        {activeTab === 'ingredients' && (
          <IngredientsTab
            ingredients={ingredients}
            categories={categories}
            loading={loading}
            isAuthenticated={isAuthenticated}
            onRequireAuth={handleRequireAuth}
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
            onEditMenu={handleRequestEditMenu}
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
          isAuthenticated={isAuthenticated}
          onRequireAuth={handleRequireAuth}
          onClose={() => setEditingMenu(null)}
          onSaved={handleMenuUpdated}
        />
      )}

      {runPlanOpen && (
        <RunPlanOverlay
          meals={cart.meals}
          individualItems={cart.individualItems}
          savedPostalCode={savedPostalCode}
          isAuthenticated={isAuthenticated}
          onPostalCodeSaved={handlePostalCodeSaved}
          onClose={() => setRunPlanOpen(false)}
        />
      )}

      {authModal && (
        <AuthPromptModal
          mode={authModal.mode}
          reason={authModal.reason}
          user={auth.user}
          authEnabled={auth.authEnabled}
          guestCartCount={cart.totalCartItems}
          savedPostalCode={savedPostalCode}
          onClose={() => setAuthModal(null)}
          onSignInWithGoogle={handleSignInWithGoogle}
          onConfirmCartReset={handleConfirmCartReset}
          onSignOut={() => handleSignOut(authModal.mode === 'confirm_cart_reset')}
        />
      )}
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
