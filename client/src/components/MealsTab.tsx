import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Globe,
  Lock,
  LogIn,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { formatGrams, type IngredientWithProducts, type Menu } from '@sg-grocer/shared';
import { ApiError, deleteCustomMenu, IS_STATIC_PREVIEW } from '../api/client';
import type { AuthPromptReason } from './AuthPromptModal';
import { NewMenuModal } from './NewMenuModal';

interface MealsTabProps {
  meals: Menu[];
  ingredients: IngredientWithProducts[];
  loading: boolean;
  isAuthenticated: boolean;
  currentUserId: string | null;
  onRequireAuth: (reason: AuthPromptReason) => void;
  onAddMeal: (meal: Menu) => void;
  onMenuCreated: (menu: Menu) => void;
  onEditMenu: (menu: Menu) => void;
  onMenuDeleted: (menuId: string) => void;
}

const FILTER_CHIPS = [
  'All',
  'High-Protein',
  'Quick',
  'Breakfast',
  'Asian',
  'Western',
  'My Menus',
] as const;

export function MealsTab({
  meals,
  ingredients,
  loading,
  isAuthenticated,
  currentUserId,
  onRequireAuth,
  onAddMeal,
  onMenuCreated,
  onEditMenu,
  onMenuDeleted,
}: MealsTabProps) {
  const [selectedFilter, setSelectedFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  const isOwnedMenu = (meal: Menu): boolean => {
    if (meal.is_seeded) return false;
    if (IS_STATIC_PREVIEW) return true;
    return currentUserId !== null && meal.author_id === currentUserId;
  };

  const visibleMeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meals.filter((meal) => {
      if (selectedFilter === 'My Menus') {
        if (meal.is_seeded) return false;
        if (!IS_STATIC_PREVIEW && (!currentUserId || meal.author_id !== currentUserId)) {
          return false;
        }
      }
      if (
        selectedFilter !== 'All' &&
        selectedFilter !== 'My Menus' &&
        !meal.tags.some((t) => t.toLowerCase() === selectedFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        meal.name.toLowerCase().includes(q) ||
        meal.description.toLowerCase().includes(q) ||
        meal.items.some((i) => i.ingredient_name?.toLowerCase().includes(q))
      );
    });
  }, [meals, selectedFilter, search, currentUserId]);

  const handleDelete = async (meal: Menu) => {
    if (!isAuthenticated && !IS_STATIC_PREVIEW) {
      onRequireAuth('edit_menu');
      return;
    }
    try {
      await deleteCustomMenu(meal.id);
      onMenuDeleted(meal.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onRequireAuth('edit_menu');
      }
    }
  };

  return (
    <section aria-label="Meals browser">
      <div className="section-toolbar">
        <h1 className="section-heading">Meals</h1>
        <button
          id="open-new-menu-btn"
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setShowNewModal(true)}
        >
          <Plus size={16} /> New Menu
        </button>
      </div>

      <div className="search-box">
        <Search size={18} className="search-box-icon" />
        <input
          id="meals-search-input"
          type="search"
          className="search-input"
          placeholder="Search SG dishes or ingredients..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="chip-row" role="tablist" aria-label="Meal filters">
        {FILTER_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            role="tab"
            aria-selected={selectedFilter === chip}
            className={`chip ${selectedFilter === chip ? 'active' : ''}`}
            onClick={() => setSelectedFilter(chip)}
          >
            {chip}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">
          <p>Loading Singapore starter meals...</p>
        </div>
      ) : selectedFilter === 'My Menus' && !isAuthenticated && !IS_STATIC_PREVIEW ? (
        <div className="empty-state">
          <h3>Sign in to view your custom menus</h3>
          <p>
            Save private or public custom recipes and sync them across all your devices with
            Google Sign-In.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onRequireAuth('create_menu')}
          >
            <LogIn size={16} /> Sign in with Google
          </button>
        </div>
      ) : visibleMeals.length === 0 ? (
        <div className="empty-state">
          <h3>No matching meals</h3>
          <p>Try another filter or create your own custom menu with manual ingredients.</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowNewModal(true)}
          >
            <Plus size={16} /> Create Custom Menu
          </button>
        </div>
      ) : (
        <div className="card-grid">
          {visibleMeals.map((meal) => {
            const isExpanded = expandedId === meal.id;
            const canManage = isOwnedMenu(meal);
            const hasSpecialty = meal.items.some(
              (i) =>
                i.default_store_tag === 'specialty_baking_health' ||
                i.default_store_tag === 'japanese_asian'
            );

            return (
              <article key={meal.id} className="card">
                <div className="meal-card-top">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 className="meal-card-title">{meal.name}</h2>
                    {meal.description && <p className="meal-card-desc">{meal.description}</p>}
                  </div>
                  {!meal.is_seeded && (
                    <span
                      className={`badge ${
                        meal.visibility === 'public' ? 'badge-public' : 'badge-private'
                      }`}
                    >
                      {meal.visibility === 'public' ? <Globe size={12} /> : <Lock size={12} />}
                      {meal.visibility === 'public' ? 'Public' : 'Private'}
                    </span>
                  )}
                </div>

                <div className="meal-card-tags">
                  {meal.tags.map((tag) => (
                    <span key={tag} className="badge badge-neutral">
                      {tag}
                    </span>
                  ))}
                  {hasSpecialty && (
                    <span className="badge badge-store-specialty_baking_health">
                      Specialty item
                    </span>
                  )}
                </div>

                <div className="macro-strip" aria-label="Per-serving macros">
                  <span className="macro-kcal">~{meal.macros_per_serving.kcal} kcal</span>
                  <span className="macro-p">P {meal.macros_per_serving.protein_g}g</span>
                  <span className="macro-c">C {meal.macros_per_serving.carbs_g}g</span>
                  <span className="macro-f">F {meal.macros_per_serving.fat_g}g</span>
                  <span className="macro-unit">/ serving</span>
                </div>

                {isExpanded && (
                  <div className="meal-ingredients-preview">
                    {meal.items.map((item) => (
                      <div key={item.id} className="ingredient-line">
                        <span className="ingredient-qty">{formatGrams(item.serving_qty_g)}</span>
                        <span className="ingredient-name">{item.ingredient_name}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="meal-card-footer">
                  <div className="action-group">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setExpandedId(isExpanded ? null : meal.id)}
                    >
                      {meal.items.length} ingredients
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label={`Edit ${meal.name}`}
                          title="Edit menu"
                          data-edit-meal-id={meal.id}
                          onClick={() => onEditMenu(meal)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label={`Delete ${meal.name}`}
                          title="Delete menu"
                          onClick={() => handleDelete(meal)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    data-add-meal-id={meal.id}
                    onClick={() => onAddMeal(meal)}
                  >
                    <Plus size={16} /> Add to Cart
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showNewModal && (
        <NewMenuModal
          ingredients={ingredients}
          isAuthenticated={isAuthenticated}
          onRequireAuth={onRequireAuth}
          onClose={() => setShowNewModal(false)}
          onCreated={(menu) => {
            onMenuCreated(menu);
            setShowNewModal(false);
          }}
        />
      )}
    </section>
  );
}
