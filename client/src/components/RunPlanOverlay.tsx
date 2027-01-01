import { useCallback, useEffect, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  ExternalLink,
  Footprints,
  MapPin,
  Navigation,
  RefreshCw,
  TrainFront,
  X,
} from 'lucide-react';
import {
  formatGrams,
  formatSgdRange,
  isValidSgPostalCode,
  type CartIndividualItem,
  type CartMealEntry,
  type RunPlanResponse,
  type StoreTag,
  type TransportMode,
} from '@sg-grocer/shared';
import { fetchRunPlan, IS_STATIC_PREVIEW, refreshStores } from '../api/client';
import { OneMapView } from './OneMapView';

interface RunPlanOverlayProps {
  meals: CartMealEntry[];
  individualItems: CartIndividualItem[];
  savedPostalCode?: string | null;
  isAuthenticated?: boolean;
  onPostalCodeSaved?: (postalCode: string) => void;
  onClose: () => void;
}

const SAMPLE_SG_POSTALS = [
  { label: 'Orchard', code: '238839' },
  { label: 'Tiong Bahru', code: '168732' },
  { label: 'Clementi', code: '129588' },
  { label: 'Tampines', code: '529510' },
];

const STORE_TAG_LABELS: Record<StoreTag, string> = {
  general_supermarket: 'Supermarket',
  specialty_baking_health: 'Specialty Baking & Health',
  japanese_asian: 'Japanese & Asian',
  wet_market: 'NEA Wet Market',
};

const MODE_LABELS: Record<TransportMode, string> = {
  walk: 'WALK',
  drive: 'DRIVE',
  cycle: 'CYCLE',
  pt: 'TRANSIT',
};

const POSTAL_STORAGE_KEY = 'sg_grocer_postal_v1';

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${mins} min`;
}

export function RunPlanOverlay({
  meals,
  individualItems,
  savedPostalCode,
  isAuthenticated = false,
  onPostalCodeSaved,
  onClose,
}: RunPlanOverlayProps) {
  const [postalCode, setPostalCode] = useState<string>(() => {
    if (isAuthenticated) {
      return savedPostalCode ?? '';
    }
    try {
      return localStorage.getItem(POSTAL_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [mode, setMode] = useState<TransportMode>('walk');
  const [plan, setPlan] = useState<RunPlanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncingStores, setSyncingStores] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedStop, setSelectedStop] = useState<number | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});

  const runLookup = useCallback(
    async (targetPostal: string, targetMode: TransportMode, resetChecklist = false) => {
      const cleaned = targetPostal.trim();
      if (!isValidSgPostalCode(cleaned)) {
        setError('Enter a valid 6-digit Singapore postal code (e.g. 238839 or 529510).');
        return;
      }

      setError(null);
      setLoading(true);
      if (!isAuthenticated) {
        try {
          localStorage.setItem(POSTAL_STORAGE_KEY, cleaned);
        } catch {
          // ignore storage error
        }
      }
      onPostalCodeSaved?.(cleaned);

      try {
        const result = await fetchRunPlan({
          postal_code: cleaned,
          mode: targetMode,
          meals: meals.map((m) => ({
            menu_id: m.menu_id,
            name: m.name,
            servings: m.servings,
            items: m.items.map((i) => ({
              canonical_ingredient_id: i.canonical_ingredient_id,
              serving_qty_g: i.serving_qty_g,
              preferred_product_id: i.preferred_product_id ?? null,
            })),
          })),
          individual_items: individualItems.map((i) => ({
            canonical_ingredient_id: i.canonical_ingredient_id,
            serving_qty_g: i.serving_qty_g,
            preferred_product_id: i.preferred_product_id ?? null,
          })),
        });
        setPlan(result);
        setSelectedStop(result.stops[0]?.stop_number ?? null);
        if (resetChecklist) {
          setCheckedKeys({});
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to plan grocery run.');
      } finally {
        setLoading(false);
      }
    },
    [meals, individualItems, isAuthenticated, onPostalCodeSaved]
  );

  // If user already had a saved SG postal code, compute plan automatically on open
  useEffect(() => {
    if (isValidSgPostalCode(postalCode) && !plan) {
      void runLookup(postalCode, mode);
    }
    // run once on mount if saved postal exists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleModeChange = (nextMode: TransportMode) => {
    setMode(nextMode);
    if (plan && isValidSgPostalCode(postalCode)) {
      void runLookup(postalCode, nextMode);
    }
  };

  const handleRefreshStores = async () => {
    setSyncingStores(true);
    setSyncNote(null);
    setError(null);
    try {
      const summary = await refreshStores();
      const note =
        summary.warnings.length > 0
          ? `Store catalog has ${summary.total_stores} branches (${summary.warnings[0]})`
          : `Synced ${summary.total_stores} Singapore store branches (+${summary.overpass_imported} OSM, +${summary.nea_imported} NEA).`;
      setSyncNote(note);
      if (isValidSgPostalCode(postalCode)) {
        await runLookup(postalCode, mode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh Singapore stores.');
    } finally {
      setSyncingStores(false);
    }
  };

  const toggleItemChecked = (stopNumber: number, ingredientId: string) => {
    const key = `${stopNumber}:${ingredientId}`;
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalPackRows = plan
    ? plan.stops.reduce((acc, s) => acc + s.items.length, 0)
    : 0;
  const totalChecked = plan
    ? plan.stops.reduce(
        (acc, s) =>
          acc +
          s.items.filter((item) => Boolean(checkedKeys[`${s.stop_number}:${item.canonical_ingredient_id}`]))
            .length,
        0
      )
    : 0;

  return (
    <div
      id="run-plan-overlay"
      className="overlay-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="run-plan-title"
    >
      <header className="overlay-header">
        <div>
          <h2 id="run-plan-title" className="overlay-title">
            Grocery Run Plan
          </h2>
          <p className="overlay-subtitle">
            Singapore 6-digit postal route · Deduplicated packs
          </p>
        </div>
        <button
          id="close-run-plan-btn"
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onClose}
        >
          <X size={16} /> Back to Cart
        </button>
      </header>

      <div className="overlay-body stack">
        {/* Postal Code + Transport Mode Controls */}
        <form
          className="card stack-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(postalCode, mode, plan?.origin.postal_code !== postalCode.trim());
          }}
        >
          <div className="postal-header-row">
            <label htmlFor="sg-postal-input" className="field-label" style={{ marginBottom: 0 }}>
              Singapore Postal Code (6 digits)
            </label>
            {!IS_STATIC_PREVIEW && (
              <button
                id="sync-sg-stores-btn"
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={syncingStores}
                onClick={handleRefreshStores}
                title="Refresh islandwide Singapore supermarkets & NEA markets from OpenStreetMap"
              >
                <RefreshCw size={14} />
                {syncingStores ? 'Syncing...' : 'Sync SG Stores'}
              </button>
            )}
          </div>
          <div className="postal-input-row">
            <input
              id="sg-postal-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="e.g. 238839"
              className="text-input postal-code-input"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <button
              id="plan-route-submit-btn"
              type="submit"
              className="btn btn-primary postal-submit-btn"
              disabled={loading}
            >
              <Navigation size={15} /> {loading ? 'Routing...' : 'Plan Run'}
            </button>
          </div>

          <div className="sample-postal-grid">
            {SAMPLE_SG_POSTALS.map((sample) => (
              <button
                key={sample.code}
                type="button"
                className={`chip sample-postal-chip ${postalCode === sample.code ? 'active' : ''}`}
                onClick={() => {
                  setPostalCode(sample.code);
                  void runLookup(sample.code, mode, plan?.origin.postal_code !== sample.code);
                }}
              >
                {sample.label} ({sample.code})
              </button>
            ))}
          </div>

          <div>
            <span className="field-label" style={{ marginTop: 4 }}>
              Transport Mode
            </span>
            <div className="segmented segmented-4" role="radiogroup" aria-label="Transport mode">
              <button
                type="button"
                className={`segmented-btn ${mode === 'walk' ? 'active' : ''}`}
                onClick={() => handleModeChange('walk')}
              >
                <Footprints size={15} /> Walk
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'drive' ? 'active' : ''}`}
                onClick={() => handleModeChange('drive')}
              >
                <Car size={15} /> Drive
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'cycle' ? 'active' : ''}`}
                onClick={() => handleModeChange('cycle')}
              >
                <Bike size={15} /> Cycle
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'pt' ? 'active' : ''}`}
                onClick={() => handleModeChange('pt')}
              >
                <TrainFront size={15} /> Transit
              </button>
            </div>
          </div>

          {syncNote && <div className="alert alert-info">{syncNote}</div>}
          {error && <div className="alert alert-error">{error}</div>}
        </form>

        {/* Plan Output: Map + Summary + Checkable Store Stops */}
        {plan && (
          <>
            <OneMapView
              plan={plan}
              selectedStopNumber={selectedStop}
              onSelectStop={(num) => {
                setSelectedStop(num);
                const el = document.getElementById(`run-stop-card-${num}`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }}
            />

            {/* Trip Summary Bar */}
            <div className="card trip-summary-grid">
              <div className="trip-summary-cell">
                <div className="trip-summary-label">Stops</div>
                <div className="trip-summary-value">{plan.stops.length}</div>
              </div>
              <div className="trip-summary-cell">
                <div className="trip-summary-label">Route ({MODE_LABELS[mode]})</div>
                <div className="trip-summary-value">
                  {formatDistance(plan.total_distance_m)} · {formatDuration(plan.total_duration_s)}
                </div>
              </div>
              <div className="trip-summary-cell">
                <div className="trip-summary-label">Est. Checkout</div>
                <div className="trip-summary-value trip-summary-price">
                  {Math.abs(plan.total_sgd_max - plan.total_sgd_min) < 0.01
                    ? `S$${plan.total_sgd_min.toFixed(2)}`
                    : `S$${plan.total_sgd_min.toFixed(2)}–${plan.total_sgd_max.toFixed(2)}`}
                </div>
              </div>
            </div>

            {plan.warnings.length > 0 && (
              <div className="alert alert-warn">{plan.warnings.join(' ')}</div>
            )}

            <div className="run-start-meta">
              <span className="run-start-address">Start: {plan.origin.address}</span>
              <span className="run-picked-pill">
                <CheckCircle2 size={14} color="var(--md-sys-color-primary)" /> {totalChecked}/
                {totalPackRows} picked
              </span>
            </div>

            {/* Store Stop Cards */}
            <div className="stack">
              {plan.stops.map((stop) => {
                const isSelected = selectedStop === stop.stop_number;
                const isSpecialty = stop.store.store_tag !== 'general_supermarket';
                return (
                  <article
                    key={stop.store.id}
                    id={`run-stop-card-${stop.stop_number}`}
                    className={`stop-card stack-sm ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedStop(stop.stop_number)}
                  >
                    <div className="stop-card-header">
                      <div className="stop-card-title-group">
                        <span
                          className={`stop-number-dot ${isSpecialty ? 'specialty' : ''}`}
                          style={{ marginTop: 1 }}
                        >
                          {stop.stop_number}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <h3 className="meal-card-title">{stop.store.branch_name}</h3>
                          <div className="meal-card-meta-row">
                            <span className={`badge badge-store-${stop.store.store_tag}`}>
                              {STORE_TAG_LABELS[stop.store.store_tag]}
                            </span>
                            <span className="meta-text">
                              {formatDistance(stop.leg_from_previous.distance_m)} ·{' '}
                              {formatDuration(stop.leg_from_previous.duration_s)}
                            </span>
                          </div>
                          <div className="stop-card-address">
                            <MapPin size={13} style={{ marginTop: 2, flexShrink: 0 }} />
                            <span>{stop.store.address}</span>
                          </div>
                        </div>
                      </div>

                      <div className="stop-card-subtotal">
                        <div className="pack-price">
                          {formatSgdRange(stop.subtotal_sgd_min, stop.subtotal_sgd_max)}
                        </div>
                        <div className="meta-text">stop subtotal</div>
                      </div>
                    </div>

                    {/* Checkable pack list */}
                    <div className="stack-sm">
                      {stop.items.map((item) => {
                        const key = `${stop.stop_number}:${item.canonical_ingredient_id}`;
                        const checked = Boolean(checkedKeys[key]);
                        return (
                          <label
                            key={item.canonical_ingredient_id}
                            className={`check-item ${checked ? 'checked' : ''}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleItemChecked(
                                  stop.stop_number,
                                  item.canonical_ingredient_id
                                )
                              }
                            />
                            <div style={{ flex: 1 }}>
                              <div className="check-item-name pack-row-title">
                                {item.packs_to_buy} × {formatGrams(item.pack_size_g)}{' '}
                                {item.ingredient_name}
                              </div>
                              <div className="meta-text">
                                {item.brand_label ? `${item.brand_label} · ` : ''}
                                Needed {formatGrams(item.total_needed_g)}
                                {item.leftover_g > 0
                                  ? ` · ~${formatGrams(item.leftover_g)} left over`
                                  : ''}
                              </div>
                            </div>
                            <span className="pack-price">
                              {formatSgdRange(item.subtotal_sgd_min, item.subtotal_sgd_max)}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="stop-card-footer">
                      <a
                        href={stop.google_maps_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm btn-link"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Open in Google Maps <ExternalLink size={14} />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
