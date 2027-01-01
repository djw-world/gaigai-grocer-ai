import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Minus,
  Package,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  calculateMealMacros,
  computePackBreakdown,
  formatGrams,
  formatSgdRange,
  getEffectiveMacrosPer100g,
  type CartIndividualItem,
  type CartMealEntry,
  type IngredientWithProducts,
  type Menu,
  type Product,
} from '@sg-grocer/shared';

interface CartTabProps {
  meals: CartMealEntry[];
  individualItems: CartIndividualItem[];
  ingredientsById: Map<string, IngredientWithProducts>;
  productsById: Map<string, Product>;
  editableMenusById?: Map<string, Menu>;
  onEditMenu?: (menu: Menu) => void;
  onUpdateMealServings: (cartEntryId: string, delta: number) => void;
  onRemoveMeal: (cartEntryId: string) => void;
  onUpdateIndividualQty: (cartEntryId: string, deltaG: number) => void;
  onRemoveIndividualItem: (cartEntryId: string) => void;
  onClearCart: () => void;
  onGoToMeals: () => void;
  onLaunchRunPlan: () => void;
}

export function CartTab({
  meals,
  individualItems,
  ingredientsById,
  productsById,
  editableMenusById,
  onEditMenu,
  onUpdateMealServings,
  onRemoveMeal,
  onUpdateIndividualQty,
  onRemoveIndividualItem,
  onClearCart,
  onGoToMeals,
  onLaunchRunPlan,
}: CartTabProps) {
  // Collapsed by default per PRD Success Criteria
  const [packExpanded, setPackExpanded] = useState(false);

  const packBreakdown = useMemo(
    () =>
      computePackBreakdown(meals, individualItems, {
        ingredientsById,
        productsById,
      }),
    [meals, individualItems, ingredientsById, productsById]
  );

  const isEmpty = meals.length === 0 && individualItems.length === 0;

  return (
    <section aria-label="Grocery cart">
      <div className="section-toolbar">
        <h1 className="section-heading">Cart</h1>
        {!isEmpty && (
          <button
            id="clear-cart-btn"
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClearCart}
          >
            Clear all
          </button>
        )}
      </div>

      {isEmpty ? (
        <div className="empty-state">
          <ShoppingBag size={30} color="var(--ink-muted)" />
          <h3>Your cart is empty</h3>
          <p>
            Add a few Singapore meals or individual ingredients to see per-meal macros,
            retail pack breakdown, and your nearby store run plan.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onGoToMeals}
          >
            Browse Meals
          </button>
        </div>
      ) : (
        <div className="stack">
          {/* Meal groups — strictly per-meal macros, NO combined cart-wide macro sum */}
          {meals.map((meal) => {
            const perServingMacros = calculateMealMacros(
              meal.items
                .map((it) => {
                  const ing = ingredientsById.get(it.canonical_ingredient_id);
                  if (!ing) return null;
                  const prefProdId =
                    it.preferred_product_id ?? ing.preference?.preferred_product_id ?? null;
                  const prefProd = prefProdId ? productsById.get(prefProdId) ?? null : null;
                  return {
                    serving_qty_g: it.serving_qty_g,
                    macros_per_100g: getEffectiveMacrosPer100g(ing, prefProd),
                  };
                })
                .filter((x): x is NonNullable<typeof x> => x !== null),
              1
            );

            const editableMenu = editableMenusById?.get(meal.menu_id);

            return (
              <article key={meal.cart_entry_id} className="card">
                <div className="cart-meal-header">
                  <div style={{ flex: 1 }}>
                    <h2 className="meal-card-title">{meal.name}</h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
                      {meal.servings} {meal.servings === 1 ? 'serving' : 'servings'} planned
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div className="stepper" aria-label={`Servings for ${meal.name}`}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Decrease servings for ${meal.name}`}
                        onClick={() => onUpdateMealServings(meal.cart_entry_id, -1)}
                      >
                        <Minus size={13} />
                      </button>
                      <span className="stepper-val">{meal.servings}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Increase servings for ${meal.name}`}
                        onClick={() => onUpdateMealServings(meal.cart_entry_id, 1)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    {editableMenu && onEditMenu && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`Edit ${meal.name}`}
                        title="Edit menu ingredients"
                        data-edit-cart-meal-id={meal.menu_id}
                        onClick={() => onEditMenu(editableMenu)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      aria-label={`Remove ${meal.name}`}
                      onClick={() => onRemoveMeal(meal.cart_entry_id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Per-meal rough macros from recipe serving_qty_g */}
                <div className="macro-strip" aria-label={`Macros per serving for ${meal.name}`}>
                  <span className="macro-kcal">~{perServingMacros.kcal} kcal</span>
                  <span className="macro-p">P {perServingMacros.protein_g}g</span>
                  <span className="macro-c">C {perServingMacros.carbs_g}g</span>
                  <span className="macro-f">F {perServingMacros.fat_g}g</span>
                  <span style={{ marginLeft: 'auto', color: 'var(--ink-muted)', fontSize: '0.72rem' }}>
                    / serving
                  </span>
                </div>

                {/* Clean recipe quantities without the word "used" */}
                <ul className="cart-qty-list">
                  {meal.items.map((item) => (
                    <li key={item.canonical_ingredient_id} className="cart-qty-item">
                      <span className="cart-qty-label">
                        <span className="ingredient-qty">
                          {formatGrams(item.serving_qty_g * meal.servings)}
                        </span>
                        <span>{item.ingredient_name}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}

          {/* Added individually bucket */}
          {individualItems.length > 0 && (
            <article className="card">
              <div className="cart-meal-header">
                <div>
                  <h2 className="meal-card-title">Added individually</h2>
                  <span style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
                    {individualItems.length}{' '}
                    {individualItems.length === 1 ? 'ingredient' : 'ingredients'}
                  </span>
                </div>
              </div>

              <ul className="cart-qty-list" style={{ marginTop: 4 }}>
                {individualItems.map((item) => (
                  <li key={item.cart_entry_id} className="cart-qty-item">
                    <span className="cart-qty-label">
                      <span className="ingredient-qty">{formatGrams(item.serving_qty_g)}</span>
                      <span>{item.ingredient_name}</span>
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Decrease ${item.ingredient_name} by 50g`}
                        onClick={() => onUpdateIndividualQty(item.cart_entry_id, -50)}
                      >
                        <Minus size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Increase ${item.ingredient_name} by 50g`}
                        onClick={() => onUpdateIndividualQty(item.cart_entry_id, 50)}
                      >
                        <Plus size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 26, height: 26 }}
                        aria-label={`Remove ${item.ingredient_name}`}
                        onClick={() => onRemoveIndividualItem(item.cart_entry_id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          )}

          {/* Collapsed-by-default Pack Breakdown Card */}
          <div className="pack-card" id="pack-breakdown-card">
            <button
              id="pack-breakdown-toggle"
              type="button"
              className="pack-card-toggle"
              aria-expanded={packExpanded}
              onClick={() => setPackExpanded((prev) => !prev)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Package size={18} color="var(--brand-primary)" />
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 800 }}>
                    Pack Breakdown ({packBreakdown.total_packs}{' '}
                    {packBreakdown.total_packs === 1 ? 'pack' : 'packs'})
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                    Est. checkout{' '}
                    {formatSgdRange(packBreakdown.total_sgd_min, packBreakdown.total_sgd_max)} ·{' '}
                    {packBreakdown.items.length} deduplicated items
                  </div>
                </div>
              </div>
              {packExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {packExpanded && (
              <div className="pack-card-body">
                {packBreakdown.items.map((item) => (
                  <div key={item.canonical_ingredient_id} className="pack-row">
                    <div>
                      <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                        {item.ingredient_name}
                        {item.brand_label && (
                          <span
                            style={{
                              fontWeight: 500,
                              color: 'var(--ink-secondary)',
                              fontSize: '0.78rem',
                            }}
                          >
                            {' '}
                            · {item.brand_label}
                          </span>
                        )}
                      </div>
                      <div className="pack-row-detail">
                        Needed {formatGrams(item.total_needed_g)} → Buy {item.packs_to_buy} ×{' '}
                        {formatGrams(item.pack_size_g)} pack
                        {item.leftover_g > 0
                          ? ` (~${formatGrams(item.leftover_g)} left over)`
                          : ' (exact fit)'}
                      </div>
                    </div>
                    <span className="pack-price">
                      {formatSgdRange(item.subtotal_sgd_min, item.subtotal_sgd_max)}
                    </span>
                  </div>
                ))}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-strong)',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                  }}
                >
                  <span>Est. Checkout Total</span>
                  <span className="pack-price" style={{ fontSize: '0.92rem' }}>
                    {formatSgdRange(packBreakdown.total_sgd_min, packBreakdown.total_sgd_max)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sticky Run Plan CTA Card — Exclusive Entry Point for Run Plan Overlay */}
      {!isEmpty && (
        <div className="sticky-run-cta-wrap">
          <button
            id="launch-run-plan-cta"
            type="button"
            className="sticky-run-cta"
            onClick={onLaunchRunPlan}
          >
            <div>
              <div className="sticky-run-cta-kicker">
                {packBreakdown.total_packs} packs ·{' '}
                {formatSgdRange(packBreakdown.total_sgd_min, packBreakdown.total_sgd_max)}
              </div>
              <div className="sticky-run-cta-title">Ready for your grocery run?</div>
            </div>
            <span className="sticky-run-cta-pill">
              Let&apos;s do it! <ArrowRight size={15} />
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
