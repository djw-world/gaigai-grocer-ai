import { useMemo, useState } from 'react';
import { Globe, Lock, Plus, Search, Trash2, X } from 'lucide-react';
import {
  calculateMealMacros,
  getEffectiveMacrosPer100g,
  type IngredientWithProducts,
  type MealStyleTag,
  type Menu,
  type MenuVisibility,
} from '@sg-grocer/shared';
import { createCustomMenu } from '../api/client';

interface NewMenuModalProps {
  ingredients: IngredientWithProducts[];
  onClose: () => void;
  onCreated: (menu: Menu) => void;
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

export function NewMenuModal({ ingredients, onClose, onCreated }: NewMenuModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<MenuVisibility>('public');
  const [selectedTags, setSelectedTags] = useState<string[]>(['High-Protein']);
  const [items, setItems] = useState<DraftMenuItem[]>([]);
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? ingredients.filter(
          (i) =>
            i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)
        )
      : ingredients.slice(0, 14);
    return list.slice(0, 10);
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

  const addIngredient = (ing: IngredientWithProducts) => {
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

  const updateQty = (ingredientId: string, rawValue: string) => {
    const parsed = Number.parseInt(rawValue, 10);
    setItems((prev) =>
      prev.map((it) =>
        it.ingredient.id === ingredientId
          ? {
              ...it,
              qtyInput: rawValue,
              serving_qty_g:
                Number.isFinite(parsed) && parsed >= 1 ? Math.min(2000, parsed) : it.serving_qty_g,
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

    setSubmitting(true);
    try {
      const created = await createCustomMenu({
        name: name.trim(),
        description: description.trim(),
        tags: selectedTags,
        servings: 1,
        visibility,
        items: items.map((it) => ({
          canonical_ingredient_id: it.ingredient.id,
          serving_qty_g: it.serving_qty_g,
        })),
      });
      onCreated(created);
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
              New Custom Menu
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
              Add ingredients manually per serving — macros calculate automatically
            </p>
          </div>
          <button
            id="close-new-menu-btn"
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close new menu modal"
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
              Add Ingredients (per 1 serving)
            </label>
            <div className="search-box" style={{ marginBottom: 0 }}>
              <Search size={16} className="search-box-icon" />
              <input
                id="menu-ing-search"
                type="text"
                className="search-input"
                placeholder="Search ingredients (e.g. chicken, oat flour)..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {filteredIngredients.map((ing) => {
                const alreadyAdded = items.some((i) => i.ingredient.id === ing.id);
                return (
                  <button
                    key={ing.id}
                    type="button"
                    disabled={alreadyAdded}
                    className="btn btn-secondary btn-sm"
                    onClick={() => addIngredient(ing)}
                  >
                    <Plus size={13} /> {ing.name}
                  </button>
                );
              })}
            </div>

            {items.length > 0 && (
              <div className="stack-sm" style={{ marginTop: 6 }}>
                {items.map((it) => (
                  <div
                    key={it.ingredient.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: 'var(--bg-canvas)',
                    }}
                  >
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, flex: 1 }}>
                      {it.ingredient.name}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="number"
                        min={1}
                        max={2000}
                        step={1}
                        aria-label={`${it.ingredient.name} grams`}
                        value={it.qtyInput}
                        onChange={(e) => updateQty(it.ingredient.id, e.target.value)}
                        onBlur={() => normalizeQtyOnBlur(it.ingredient.id)}
                        className="text-input"
                        style={{ width: 76, height: 32, padding: '0 8px', textAlign: 'right' }}
                      />
                      <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>g</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`Remove ${it.ingredient.name}`}
                        onClick={() => removeItem(it.ingredient.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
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
              {submitting ? 'Saving...' : 'Save Menu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
