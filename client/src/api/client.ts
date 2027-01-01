import type {
  IngredientWithProducts,
  Menu,
  MenuVisibility,
  ResolveIngredientsResponse,
  RunPlanRequest,
  RunPlanResponse,
  StoreSyncSummary,
  UserIngredientPreference,
} from '@sg-grocer/shared';

const USER_ID = 'local-user';
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export const IS_STATIC_PREVIEW = import.meta.env.VITE_STATIC_MODE === 'true';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // keep default error message
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function fetchMeals(params?: {
  tag?: string;
  q?: string;
  visibility?: string;
}): Promise<Menu[]> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.fetchMealsStatic(params);
  }

  const sp = new URLSearchParams({ user_id: USER_ID });
  if (params?.tag && params.tag !== 'All') sp.set('tag', params.tag);
  if (params?.q) sp.set('q', params.q);
  if (params?.visibility) sp.set('visibility', params.visibility);

  const data = await requestJson<{ meals: Menu[] }>(`/api/meals?${sp.toString()}`);
  return data.meals;
}

export interface CustomMenuInput {
  name: string;
  description: string;
  tags: string[];
  servings: number;
  visibility: MenuVisibility;
  items: Array<{
    canonical_ingredient_id: string;
    preferred_product_id?: string | null;
    serving_qty_g: number;
  }>;
}

export async function createCustomMenu(payload: CustomMenuInput): Promise<Menu> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.createCustomMenuStatic(payload);
  }

  const data = await requestJson<{ meal: Menu }>('/api/meals', {
    method: 'POST',
    body: JSON.stringify({ ...payload, author_id: USER_ID }),
  });
  return data.meal;
}

export async function updateCustomMenu(
  menuId: string,
  payload: Partial<CustomMenuInput>
): Promise<Menu> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.updateCustomMenuStatic(menuId, payload);
  }

  const data = await requestJson<{ meal: Menu }>(
    `/api/meals/${encodeURIComponent(menuId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.meal;
}

export async function deleteCustomMenu(menuId: string): Promise<void> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.deleteCustomMenuStatic(menuId);
  }

  await requestJson<void>(`/api/meals/${encodeURIComponent(menuId)}`, {
    method: 'DELETE',
  });
}

export async function fetchIngredients(params?: {
  q?: string;
  category?: string;
  store_tag?: string;
}): Promise<{ ingredients: IngredientWithProducts[]; categories: string[] }> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.fetchIngredientsStatic(params);
  }

  const sp = new URLSearchParams({ user_id: USER_ID });
  if (params?.q) sp.set('q', params.q);
  if (params?.category && params?.category !== 'All') sp.set('category', params.category);
  if (params?.store_tag && params.store_tag !== 'all') sp.set('store_tag', params.store_tag);

  return requestJson<{ ingredients: IngredientWithProducts[]; categories: string[] }>(
    `/api/ingredients?${sp.toString()}`
  );
}

export async function resolveIngredients(
  queries: string[]
): Promise<ResolveIngredientsResponse> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.resolveIngredientsStatic(queries);
  }

  return requestJson<ResolveIngredientsResponse>('/api/ingredients/resolve', {
    method: 'POST',
    body: JSON.stringify({ queries }),
  });
}

export async function saveIngredientPreference(
  ingredientId: string,
  payload: {
    preferred_product_id: string | null;
    custom_price_sgd: number | null;
  }
): Promise<UserIngredientPreference> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.saveIngredientPreferenceStatic(ingredientId, payload);
  }

  const data = await requestJson<{ preference: UserIngredientPreference }>(
    `/api/ingredients/${encodeURIComponent(ingredientId)}/preference`,
    {
      method: 'PUT',
      body: JSON.stringify({ user_id: USER_ID, ...payload }),
    }
  );
  return data.preference;
}

export async function fetchRunPlan(
  payload: Omit<RunPlanRequest, 'user_id'>
): Promise<RunPlanResponse> {
  if (IS_STATIC_PREVIEW) {
    const adapter = await import('./staticAdapter');
    return adapter.fetchRunPlanStatic(payload);
  }

  return requestJson<RunPlanResponse>('/api/run-plan', {
    method: 'POST',
    body: JSON.stringify({ ...payload, user_id: USER_ID }),
  });
}

export async function refreshStores(): Promise<StoreSyncSummary> {
  if (IS_STATIC_PREVIEW) {
    return {
      overpass_imported: 0,
      nea_imported: 0,
      total_stores: 16,
      warnings: ['Static preview mode uses bundled sample stores.'],
    };
  }

  return requestJson<StoreSyncSummary>('/api/stores/refresh', {
    method: 'POST',
  });
}
