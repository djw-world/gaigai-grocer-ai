import { ShoppingBag, Sprout, UtensilsCrossed } from 'lucide-react';

export type ActiveTab = 'meals' | 'ingredients' | 'cart';

interface BottomNavProps {
  activeTab: ActiveTab;
  cartCount: number;
  onSelect: (tab: ActiveTab) => void;
}

/**
 * Strictly 3 primary navigation tabs: Meals, Ingredients, Cart.
 * Active destination uses a Material 3 Expressive rounded pill indicator (secondaryContainer).
 * No Run Plan tab exists in bottom nav — Run Plan launches exclusively from Cart's sticky CTA.
 */
export function BottomNav({ activeTab, cartCount, onSelect }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      <button
        id="nav-tab-meals"
        type="button"
        className={`nav-tab ${activeTab === 'meals' ? 'active' : ''}`}
        aria-current={activeTab === 'meals' ? 'page' : undefined}
        onClick={() => onSelect('meals')}
      >
        <span className="nav-tab-pill">
          <UtensilsCrossed size={20} strokeWidth={activeTab === 'meals' ? 2.3 : 1.85} />
        </span>
        <span>Meals</span>
      </button>

      <button
        id="nav-tab-ingredients"
        type="button"
        className={`nav-tab ${activeTab === 'ingredients' ? 'active' : ''}`}
        aria-current={activeTab === 'ingredients' ? 'page' : undefined}
        onClick={() => onSelect('ingredients')}
      >
        <span className="nav-tab-pill">
          <Sprout size={20} strokeWidth={activeTab === 'ingredients' ? 2.3 : 1.85} />
        </span>
        <span>Ingredients</span>
      </button>

      <button
        id="nav-tab-cart"
        type="button"
        className={`nav-tab ${activeTab === 'cart' ? 'active' : ''}`}
        aria-current={activeTab === 'cart' ? 'page' : undefined}
        onClick={() => onSelect('cart')}
      >
        <span className="nav-tab-pill">
          <ShoppingBag size={20} strokeWidth={activeTab === 'cart' ? 2.3 : 1.85} />
          {cartCount > 0 && (
            <span className="nav-badge" aria-label={`${cartCount} items in cart`}>
              {cartCount}
            </span>
          )}
        </span>
        <span>Cart</span>
      </button>
    </nav>
  );
}
