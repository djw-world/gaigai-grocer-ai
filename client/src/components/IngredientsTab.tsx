import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  formatGrams,
  formatSgdRange,
  getEffectiveMacrosPer100g,
  type IngredientWithProducts,
  type StoreTag,
} from '@sg-grocer/shared';
import {
  ApiError,
  IS_STATIC_PREVIEW,
  resolveIngredients,
  saveIngredientPreference,
} from '../api/client';
import type { AuthPromptReason } from './AuthPromptModal';

interface IngredientsTabProps {
  ingredients: IngredientWithProducts[];
  categories: string[];
  loading: boolean;
  isAuthenticated: boolean;
  onRequireAuth: (reason: AuthPromptReason) => void;
  onAddIngredient: (
    ingredient: IngredientWithProducts,
    qtyG: number,
    preferredProductId?: string | null
  ) => void;
  onCatalogUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

const STORE_LABELS: Record<StoreTag, string> = {
  general_supermarket: 'Supermarket',
  specialty_baking_health: 'Specialty Baking / Health',
  japanese_asian: 'Japanese & Asian',
  wet_market: 'Wet Market',
};

const PAGE_SIZE = 60;

export function IngredientsTab({
  ingredients,
  categories,
  loading,
  isAuthenticated,
  onRequireAuth,
  onAddIngredient,
  onCatalogUpdated,
  onToast,
}: IngredientsTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [customPriceDrafts, setCustomPriceDrafts] = useState<Record<string, string>>({});
  const [resolving, setResolving] = useState(false);
  const [resolveNote, setResolveNote] = useState<string | null>(null);

  const canSavePreference = isAuthenticated || IS_STATIC_PREVIEW;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (category !== 'All' && ing.category !== category) return false;
      if (!q) return true;
      return (
        ing.name.toLowerCase().includes(q) ||
        ing.category.toLowerCase().includes(q) ||
        ing.products.some(
          (p) => p.brand.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
        )
      );
    });
  }, [ingredients, search, category]);

  const handleLookupUncached = async () => {
    const q = search.trim();
    if (!q) return;
    setResolving(true);
    setResolveNote(null);
    try {
      const resp = await resolveIngredients([q]);
      const first = resp.results[0];
      if (first) {
        if (first.cache_hit) {
          setResolveNote(
            `Cache hit for "${first.ingredient.name}" (0 LLM tokens consumed).`
          );
        } else if (first.resolution_source === 'ollama') {
          setResolveNote(
            `Estimated "${first.ingredient.name}" via local Ollama (${resp.total_llm_tokens_used} tokens) and cached in SQLite.`
          );
          await onCatalogUpdated();
        } else {
          setResolveNote(
            `Local Ollama is offline; generated fallback estimate for "${first.ingredient.name}".`
          );
        }
      }
    } catch (err) {
      setResolveNote(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setResolving(false);
    }
  };

  const handleSelectPreferredBrand = async (
    ing: IngredientWithProducts,
    productId: string | null
  ) => {
    if (!canSavePreference) {
      onRequireAuth('preference');
      return;
    }
    try {
      const customPriceVal = customPriceDrafts[ing.id];
      const parsedPrice =
        customPriceVal && Number.parseFloat(customPriceVal) > 0
          ? Number.parseFloat(customPriceVal)
          : ing.preference?.custom_price_sgd ?? null;

      await saveIngredientPreference(ing.id, {
        preferred_product_id: productId,
        custom_price_sgd: parsedPrice,
      });
      await onCatalogUpdated();
      onToast(productId ? 'Preferred brand saved' : 'Reset to generic pack');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireAuth('preference');
        return;
      }
      onToast('Could not save brand preference');
    }
  };

  const handleSaveCustomPrice = async (ing: IngredientWithProducts) => {
    if (!canSavePreference) {
      onRequireAuth('preference');
      return;
    }
    const raw = (customPriceDrafts[ing.id] ?? '').trim();
    const numeric = raw ? Number.parseFloat(raw) : null;
    if (raw && (!Number.isFinite(numeric) || (numeric ?? 0) <= 0)) {
      onToast('Enter a valid SGD price greater than 0');
      return;
    }
    try {
      await saveIngredientPreference(ing.id, {
        preferred_product_id: ing.preference?.preferred_product_id ?? null,
        custom_price_sgd: numeric,
      });
      await onCatalogUpdated();
      onToast(numeric ? `Custom price S$${numeric.toFixed(2)} saved` : 'Custom price cleared');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireAuth('preference');
        return;
      }
      onToast('Could not save custom price');
    }
  };

  const visibleItems = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);

  return (
    <section aria-label="Ingredients catalog">
      <div className="section-toolbar">
        <h1 className="section-heading">Ingredients</h1>
        <span className="section-meta">{filtered.length} SG staples</span>
      </div>

      <div className="search-box">
        <Search size={18} className="search-box-icon" />
        <input
          id="ingredients-search-input"
          type="search"
          className="search-input"
          placeholder="Search ingredients or brands..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setVisibleCount(PAGE_SIZE);
            setResolveNote(null);
          }}
        />
      </div>

      <div className="chip-row" role="tablist" aria-label="Ingredient categories">
        {['All', ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            className={`chip ${category === cat ? 'active' : ''}`}
            onClick={() => {
              setCategory(cat);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      {resolveNote && (
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          {resolveNote}
        </div>
      )}

      {search.trim().length >= 3 && filtered.length === 0 && (
        <div className="card stack-sm" style={{ marginBottom: 16 }}>
          <div className="meal-card-title">
            &quot;{search.trim()}&quot; isn&apos;t in your local catalog yet
          </div>
          <p className="meal-card-desc" style={{ margin: 0 }}>
            Resolve macros, typical SG pack size, and store category via SQLite cache or local Ollama (`ornith:9b`).
          </p>
          <div>
            <button
              id="resolve-ingredient-btn"
              type="button"
              className="btn btn-primary btn-sm"
              disabled={resolving}
              onClick={handleLookupUncached}
            >
              <Sparkles size={15} /> {resolving ? 'Looking up...' : `Lookup "${search.trim()}"`}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          <p>Loading Singapore ingredients...</p>
        </div>
      ) : (
        <div className="stack">
          <div className="card-grid">
            {visibleItems.map((ing) => {
              const isExpanded = expandedId === ing.id;
              const preferredProd = ing.preference?.preferred_product_id
                ? ing.products.find((p) => p.id === ing.preference?.preferred_product_id) ?? null
                : null;
              const macros = getEffectiveMacrosPer100g(ing, preferredProd);
              const packSize = preferredProd?.pack_size_g ?? ing.default_pack_size_g;
              const priceMin =
                ing.preference?.custom_price_sgd ??
                preferredProd?.pack_price_sgd_min ??
                ing.default_pack_price_sgd_min;
              const priceMax =
                ing.preference?.custom_price_sgd ??
                preferredProd?.pack_price_sgd_max ??
                ing.default_pack_price_sgd_max;
              const defaultQty = ing.category === 'Pantry & Sauces' ? 30 : 150;
              const draftQtyStr = qtyDrafts[ing.id] ?? String(defaultQty);
              const parsedQty = Number.parseInt(draftQtyStr, 10);
              const effectiveQty =
                Number.isFinite(parsedQty) && parsedQty >= 1
                  ? Math.min(3000, parsedQty)
                  : defaultQty;

              return (
                <article key={ing.id} className="card">
                  <div className="meal-card-top">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h2 className="meal-card-title">{ing.name}</h2>
                      <div className="meal-card-meta-row">
                        <span className={`badge badge-store-${ing.default_store_tag}`}>
                          {STORE_LABELS[ing.default_store_tag]}
                        </span>
                        <span className="meta-text">
                          Pack: {formatGrams(packSize)} · {formatSgdRange(priceMin, priceMax)}
                        </span>
                      </div>
                      {preferredProd && (
                        <div className="preferred-sku-note">
                          Preferred SKU: {preferredProd.brand} {preferredProd.name}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="macro-strip" style={{ marginTop: 12 }}>
                    <span className="macro-kcal">{macros.kcal} kcal</span>
                    <span className="macro-p">P {macros.protein_g}g</span>
                    <span className="macro-c">C {macros.carbs_g}g</span>
                    <span className="macro-f">F {macros.fat_g}g</span>
                    <span className="macro-unit">/ 100g</span>
                  </div>

                  <div className="meal-card-footer">
                    <div className="qty-add-group">
                      <input
                        type="number"
                        min={1}
                        max={3000}
                        step={1}
                        aria-label={`Quantity in grams for ${ing.name}`}
                        value={draftQtyStr}
                        onChange={(e) =>
                          setQtyDrafts((prev) => ({
                            ...prev,
                            [ing.id]: e.target.value,
                          }))
                        }
                        onBlur={() =>
                          setQtyDrafts((prev) => ({
                            ...prev,
                            [ing.id]: String(effectiveQty),
                          }))
                        }
                        className="text-input text-input-compact"
                      />
                      <span className="meta-text">g</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        data-add-ingredient-id={ing.id}
                        onClick={() => onAddIngredient(ing, effectiveQty, null)}
                      >
                        <Plus size={15} /> Add
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setExpandedId(isExpanded ? null : ing.id);
                        if (!isExpanded && customPriceDrafts[ing.id] === undefined) {
                          setCustomPriceDrafts((prev) => ({
                            ...prev,
                            [ing.id]: ing.preference?.custom_price_sgd
                              ? String(ing.preference.custom_price_sgd)
                              : '',
                          }));
                        }
                      }}
                    >
                      <Tag size={14} />
                      {ing.products.length > 0
                        ? `${ing.products.length} ${ing.products.length === 1 ? 'brand' : 'brands'}`
                        : 'Price'}
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="meal-ingredients-preview stack-sm">
                      {ing.products.length > 0 && (
                        <div className="stack-sm">
                          <span className="field-label" style={{ marginBottom: 0 }}>
                            Branded Singapore SKUs (optional preference)
                          </span>
                          <button
                            type="button"
                            className={`check-item ${!preferredProd ? 'selected-sku' : ''}`}
                            onClick={() => handleSelectPreferredBrand(ing, null)}
                          >
                            <div style={{ flex: 1 }}>
                              <div className="pack-row-title">
                                Generic {ing.name} ({formatGrams(ing.default_pack_size_g)})
                              </div>
                              <div className="meta-text">
                                {formatSgdRange(
                                  ing.default_pack_price_sgd_min,
                                  ing.default_pack_price_sgd_max
                                )}
                              </div>
                            </div>
                            {!preferredProd && <Check size={18} />}
                          </button>

                          {ing.products.map((prod) => {
                            const active = preferredProd?.id === prod.id;
                            return (
                              <button
                                key={prod.id}
                                type="button"
                                className={`check-item ${active ? 'selected-sku' : ''}`}
                                onClick={() => handleSelectPreferredBrand(ing, prod.id)}
                              >
                                <div style={{ flex: 1 }}>
                                  <div className="pack-row-title">
                                    {prod.brand} — {prod.name}
                                  </div>
                                  <div className="meta-text">
                                    {formatGrams(prod.pack_size_g)} pack ·{' '}
                                    {formatSgdRange(
                                      prod.pack_price_sgd_min,
                                      prod.pack_price_sgd_max
                                    )}
                                    {prod.macros_per_100g_override ? ' · Brand macros' : ''}
                                  </div>
                                </div>
                                {active && <Check size={18} />}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="custom-price-row">
                        <span className="meta-text">Custom pack price (S$):</span>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          placeholder="e.g. 5.40"
                          value={customPriceDrafts[ing.id] ?? ''}
                          onChange={(e) =>
                            setCustomPriceDrafts((prev) => ({
                              ...prev,
                              [ing.id]: e.target.value,
                            }))
                          }
                          className="text-input text-input-price"
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleSaveCustomPrice(ing)}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {remainingCount > 0 && (
            <button
              id="load-more-ingredients-btn"
              type="button"
              className="btn btn-secondary"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            >
              Show more ({remainingCount} remaining)
            </button>
          )}
        </div>
      )}
    </section>
  );
}
