import { useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Globe, Lock, Plus, Search, Trash2, X } from 'lucide-react';
import {
  calculateMealMacros,
  getEffectiveMacrosPer100g,
  type IngredientWithProducts,
  type MealStyleTag,
  type Menu,
  type MenuItem,
  type MenuVisibility,
} from '@sg-grocer/shared';
import { createCustomMenu, updateCustomMenu } from '../api/client';

interface NewMenuModalProps {
  ingredients: IngredientWithProducts[];
  initialMenu?: Menu;
  onClose: () => void;
  onCreated?: (menu: Menu) => void;
  onSaved?: (menu: Menu) => void;
}

const STYLE_TAGS: MealStyleTag[] = [
  'High-Protein',
  'Quick',
  'Breakfast',
  'Asian',
  'Western',
];

interface DraftMenuItem {
  ingredient: IngredientWithProducts;
  serving_qty_g: number;
  qtyInput: string;
}

function buildFallbackIngredient(item: MenuItem): IngredientWithProducts {
  const now = new Date().toISOString();
  return {
    id: item.canonical_ingredient_id,
    name: item.ingredient_name ?? item.canonical_ingredient_id,
    category: 'Pantry & Sauces',
    default_store_tag: item.default_store_tag ?? 'general_supermarket',
    macros_per_100g: item.effective_macros_per_100g ?? {
      kcal: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
    },
    default_pack_size_g: 500,
    default_pack_price_sgd_min: 3.0,
    default_pack_price_sgd_max: 4.5,
    source: 'fallback',
    macros_updated_at: now,
    price_updated_at: now,
    updated_at: now,
    products: [],
    preference: null,
  };
}

function buildInitialDraftItems(
  initialMenu: Menu | undefined,
  ingredients: IngredientWithProducts[]
): DraftMenuItem[] {
  if (!initialMenu) return [];
  const byId = new Map(ingredients.map((ing) => [ing.id, ing]));
  return initialMenu.items.map((item) => {
    const qty = Math.max(1, Math.round(item.serving_qty_g));
    return {
      ingredient: byId.get(item.canonical_ingredient_id) ?? buildFallbackIngredient(item),
      serving_qty_g: qty,
      qtyInput: String(qty),
    };
  });
}

export function NewMenuModal({
  ingredients,
  initialMenu,
  onClose,
  onCreated,
  onSaved,
}: NewMenuModalProps) {
  const isEditing = Boolean(initialMenu);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(() => initialMenu?.name ?? '');
  const [description, setDescription] = useState(() => initialMenu?.description ?? '');
  const [visibility, setVisibility] = useState<MenuVisibility>(
    () => initialMenu?.visibility ?? 'public'
  );
  const [selectedTags, setSelectedTags] = useState<string[]>(
    () => initialMenu?.tags ?? ['High-Protein']
  );
  const [items, setItems] = useState<DraftMenuItem[]>(() =>
    buildInitialDraftItems(initialMenu, ingredients)
  );
  const [swappingIngredientId, setSwappingIngredientId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const swappingItem = useMemo(
    () => items.find((it) => it.ingredient.id === swappingIngredientId) ?? null,
    [items, swappingIngredientId]
  );

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return ingredients.slice(0, 10);
    }

    const matches = ingredients.filter(
      (i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
    );
    matches.sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aStarts = aName.startsWith(q) ? 0 : aName.includes(q) ? 1 : 2;
      const bStarts = bName.startsWith(q) ? 0 : bName.includes(q) ? 1 : 2;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.name.localeCompare(b.name);
    });
    return matches.slice(0, 20);
  }, [ingredients, query]);

  const previewMacros = useMemo(
    () =>
      calculateMealMacros(
        items.map((it) => ({
          serving_qty_g: it.serving_qty_g,
          macros_per_100g: getEffectiveMacrosPer100g(it.ingredient),
        })),
        1
      ),
    [items]
  );

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const selectIngredient = (ing: IngredientWithProducts) => {
    if (swappingIngredientId) {
      setItems((prev) => {
        if (
          ing.id !== swappingIngredientId &&
          prev.some((i) => i.ingredient.id === ing.id)
        ) {
          return prev;
        }
        return prev.map((it) =>
          it.ingredient.id === swappingIngredientId ? { ...it, ingredient: ing } : it
        );
      });
      setSwappingIngredientId(null);
      setQuery('');
      return;
    }

    setItems((prev) => {
      if (prev.some((i) => i.ingredient.id === ing.id)) return prev;
      const defaultQty = ing.category === 'Pantry & Sauces' ? 15 : 100;
      return [
        ...prev,
        { ingredient: ing, serving_qty_g: defaultQty, qtyInput: String(defaultQty) },
      ];
    });
    setQuery('');
  };

  const startSwap = (ingredientId: string) => {
    setSwappingIngredientId((prev) => (prev === ingredientId ? null : ingredientId));
    setQuery('');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
  };

  const updateQty = (ingredientId: string, rawValue: string) => {
    const parsed = Number.parseInt(rawValue, 10);
    setItems((prev) =>
      prev.map((it) =>
        it.ingredient.id === ingredientId
          ? {
              ...it,
              qtyInput: rawValue,
              serving_qty_g:
                Number.isFinite(parsed) && parsed >= 1 ? Math.min(5000, parsed) : it.serving_qty_g,
            }
          : it
      )
    );
  };

  const normalizeQtyOnBlur = (ingredientId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.ingredient.id === ingredientId
          ? { ...it, qtyInput: String(Math.max(1, it.serving_qty_g)) }
          : it
      )
    );
  };

  const removeItem = (ingredientId: string) => {
    if (swappingIngredientId === ingredientId) {
      setSwappingIngredientId(null);
    }
    setItems((prev) => prev.filter((it) => it.ingredient.id !== ingredientId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Give your custom menu a short title.');
      return;
    }
    if (items.length === 0) {
      setError('Add at least one ingredient with its serving gram weight.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      tags: selectedTags,
      servings: initialMenu?.servings ?? 1,
      visibility,
      items: items.map((it) => ({
        canonical_ingredient_id: it.ingredient.id,
        serving_qty_g: it.serving_qty_g,
      })),
    };

    setSubmitting(true);
    try {
      const saved = initialMenu
        ? await updateCustomMenu(initialMenu.id, payload)
        : await createCustomMenu(payload);
      onSaved?.(saved);
      if (!initialMenu) {
        onCreated?.(saved);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save menu');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-menu-title"
    >
      <div className="modal-sheet">
        <div className="overlay-header">
          <div>
            <h2 id="new-menu-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
              {isEditing ? 'Edit Custom Menu' : 'New Custom Menu'}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
              {isEditing
                ? 'Update details, swap ingredients, or adjust serving grams — macros update automatically'
                : 'Add ingredients manually per serving — macros calculate automatically'}
            </p>
          </div>
          <button
            id="close-new-menu-btn"
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label={isEditing ? 'Close edit menu modal' : 'Close new menu modal'}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overlay-body stack">
          {error && <div className="alert alert-error">{error}</div>}

          <div>
            <label htmlFor="menu-name-input" className="field-label">
              Menu Name
            </label>
            <input
              id="menu-name-input"
              type="text"
              className="text-input"
              placeholder="e.g. Post-Gym Sesame Chicken Rice Bowl"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="menu-desc-input" className="field-label">
              Short Note (optional)
            </label>
            <input
              id="menu-desc-input"
              type="text"
              className="text-input"
              placeholder="e.g. Quick 15-min weekday air-fryer dinner"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <span className="field-label">Visibility</span>
            <div className="segmented" role="radiogroup" aria-label="Menu visibility">
              <button
                id="visibility-private-btn"
                type="button"
                className={`segmented-btn ${visibility === 'private' ? 'active' : ''}`}
                onClick={() => setVisibility('private')}
              >
                <Lock size={14} /> Private (Only Me)
              </button>
              <button
                id="visibility-public-btn"
                type="button"
                className={`segmented-btn ${visibility === 'public' ? 'active' : ''}`}
                onClick={() => setVisibility('public')}
              >
                <Globe size={14} /> Public (Shared)
              </button>
            </div>
          </div>

          <div>
            <span className="field-label">Style Tags</span>
            <div className="meal-card-tags" style={{ marginBottom: 0 }}>
              {STYLE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`chip ${selectedTags.includes(tag) ? 'active' : ''}`}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className="card stack-sm">
            <label htmlFor="menu-ing-search" className="field-label" style={{ marginBottom: 0 }}>
              {swappingItem
                ? `Replace "${swappingItem.ingredient.name}" (${swappingItem.serving_qty_g}g)`
                : isEditing
                  ? 'Ingredients (per 1 serving)'
                  : 'Add Ingredients (per 1 serving)'}
            </label>

            {swappingItem && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'rgba(22, 101, 71, 0.08)',
                  fontSize: '0.78rem',
                  color: 'var(--brand-primary)',
                  fontWeight: 600,
                }}
              >
                <span>
                  Search and pick a replacement for {swappingItem.ingredient.name}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 8px', height: 24 }}
                  onClick={() => setSwappingIngredientId(null)}
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="search-box" style={{ marginBottom: 0 }}>
              <Search size={16} className="search-box-icon" />
              <input
                ref={searchInputRef}
                id="menu-ing-search"
                type="text"
                className="search-input"
                placeholder={
                  swappingItem
                    ? `Search replacement for ${swappingItem.ingredient.name}...`
                    : 'Search ingredients (e.g. brown rice, chicken, oat flour)...'
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {filteredIngredients.map((ing) => {
                const alreadyAdded =
                  ing.id !== swappingIngredientId &&
                  items.some((i) => i.ingredient.id === ing.id);
                return (
                  <button
                    key={ing.id}
                    type="button"
                    disabled={alreadyAdded}
                    className="btn btn-secondary btn-sm"
                    onClick={() => selectIngredient(ing)}
                  >
                    {swappingItem ? <ArrowLeftRight size={13} /> : <Plus size={13} />} {ing.name}
                  </button>
                );
              })}
            </div>

            {items.length > 0 && (
              <div className="stack-sm" style={{ marginTop: 6 }}>
                {items.map((it) => {
                  const isBeingSwapped = swappingIngredientId === it.ingredient.id;
                  return (
                    <div
                      key={it.ingredient.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 8,
                        background: isBeingSwapped
                          ? 'rgba(22, 101, 71, 0.1)'
                          : 'var(--bg-canvas)',
                        outline: isBeingSwapped ? '1px solid var(--brand-primary)' : 'none',
                      }}
                    >
                      <span style={{ fontSize: '0.84rem', fontWeight: 600, flex: 1 }}>
                        {it.ingredient.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          step={1}
                          aria-label={`${it.ingredient.name} grams`}
                          value={it.qtyInput}
                          onChange={(e) => updateQty(it.ingredient.id, e.target.value)}
                          onBlur={() => normalizeQtyOnBlur(it.ingredient.id)}
                          className="text-input"
                          style={{ width: 72, height: 32, padding: '0 8px', textAlign: 'right' }}
                        />
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>g</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label={`Swap ${it.ingredient.name}`}
                          title={`Swap ${it.ingredient.name}`}
                          onClick={() => startSwap(it.ingredient.id)}
                        >
                          <ArrowLeftRight size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label={`Remove ${it.ingredient.name}`}
                          title={`Remove ${it.ingredient.name}`}
                          onClick={() => removeItem(it.ingredient.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div>
              <span className="field-label">Estimated Macros / Serving</span>
              <div className="macro-strip">
                <span className="macro-kcal">~{previewMacros.kcal} kcal</span>
                <span className="macro-p">P {previewMacros.protein_g}g</span>
                <span className="macro-c">C {previewMacros.carbs_g}g</span>
                <span className="macro-f">F {previewMacros.fat_g}g</span>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>
              Cancel
            </button>
            <button
              id="save-custom-menu-btn"
              type="submit"
              className="btn btn-primary"
              style={{ flex: 2 }}
              disabled={submitting}
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Menu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
