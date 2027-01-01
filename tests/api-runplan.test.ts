import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../server/src/app.js';
import type { OneMapService } from '../server/src/services/onemap.js';

function createOfflineOneMapStub(): OneMapService {
  return {
    async geocodePostalCode(postal: string) {
      if (postal === '238839') {
        return {
          postal_code: '238839',
          lat: 1.3016,
          lng: 103.8375,
          address: '313 Orchard Rd, Singapore 238839',
          geocode_source: 'cache',
        };
      }
      if (postal === '529510') {
        return {
          postal_code: '529510',
          lat: 1.3525,
          lng: 103.9447,
          address: '4 Tampines Central 5, Singapore 529510',
          geocode_source: 'cache',
        };
      }
      throw new Error(`Postal code ${postal} could not be mapped`);
    },
    async getRouteLeg(from, to, mode) {
      return {
        from_label: from.label,
        to_label: to.label,
        mode,
        distance_m: 450,
        duration_s: 360,
        coordinates: [
          [from.lat, from.lng],
          [to.lat, to.lng],
        ],
        route_source: 'estimated',
      };
    },
  } as unknown as OneMapService;
}

describe('API Integration & Multi-Store Run Plan Tests', () => {
  let ctx: AppContext | null = null;

  afterEach(() => {
    ctx?.close();
    ctx = null;
  });

  it('seeds >= 150 SG staples, >= 15 starter meals, and SG store branches on boot', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    const health = await request(ctx.app).get('/api/health').expect(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.counts.ingredients).toBeGreaterThanOrEqual(150);
    expect(health.body.counts.meals).toBeGreaterThanOrEqual(15);
    expect(health.body.counts.products).toBeGreaterThanOrEqual(20);
    expect(health.body.counts.stores).toBeGreaterThanOrEqual(30);
  });

  it('supports manual custom menu creation with private vs public visibility enforcement', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    const privateRes = await request(ctx.app)
      .post('/api/meals')
      .send({
        name: 'My Secret Bulk Chicken Rice',
        description: 'Manual entry test',
        tags: ['High-Protein'],
        servings: 1,
        visibility: 'private',
        author_id: 'alice',
        items: [
          { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 200 },
          { canonical_ingredient_id: 'ing_jasmine_rice', serving_qty_g: 100 },
        ],
      })
      .expect(201);

    expect(privateRes.body.meal.visibility).toBe('private');
    expect(privateRes.body.meal.macros_per_serving.protein_g).toBeGreaterThan(60);

    const publicRes = await request(ctx.app)
      .post('/api/meals')
      .send({
        name: 'Community Matcha Oats',
        tags: ['Breakfast'],
        servings: 1,
        visibility: 'public',
        author_id: 'alice',
        items: [
          { canonical_ingredient_id: 'ing_oat_flour', serving_qty_g: 60 },
          { canonical_ingredient_id: 'ing_matcha_powder', serving_qty_g: 5 },
        ],
      })
      .expect(201);

    expect(publicRes.body.meal.visibility).toBe('public');

    // Alice sees both her private and public menus
    const aliceMeals = await request(ctx.app).get('/api/meals?user_id=alice').expect(200);
    const aliceNames = aliceMeals.body.meals.map((m: { name: string }) => m.name);
    expect(aliceNames).toContain('My Secret Bulk Chicken Rice');
    expect(aliceNames).toContain('Community Matcha Oats');

    // Bob sees the public menu, NOT Alice's private menu
    const bobMeals = await request(ctx.app).get('/api/meals?user_id=bob').expect(200);
    const bobNames = bobMeals.body.meals.map((m: { name: string }) => m.name);
    expect(bobNames).toContain('Community Matcha Oats');
    expect(bobNames).not.toContain('My Secret Bulk Chicken Rice');
  });

  it('supports editing a custom menu to swap ingredients, update grams, and recalculate macros', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    const created = await request(ctx.app)
      .post('/api/meals')
      .send({
        name: 'Weekday Chicken Rice',
        description: 'Added jasmine rice by mistake',
        tags: ['High-Protein'],
        servings: 1,
        visibility: 'private',
        author_id: 'local-user',
        items: [
          { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 200 },
          { canonical_ingredient_id: 'ing_jasmine_rice', serving_qty_g: 100 },
        ],
      })
      .expect(201);

    const menuId = created.body.meal.id as string;
    const originalFat = created.body.meal.macros_per_serving.fat_g as number;

    // Swap Jasmine Rice -> Brown Rice and adjust name/description/visibility/tags
    const patched = await request(ctx.app)
      .patch(`/api/meals/${menuId}`)
      .send({
        name: 'Weekday Chicken Brown Rice',
        description: 'Fixed to brown rice',
        tags: ['High-Protein', 'Asian'],
        visibility: 'public',
        items: [
          { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 200 },
          { canonical_ingredient_id: 'ing_brown_rice', serving_qty_g: 120 },
        ],
      })
      .expect(200);

    expect(patched.body.meal.name).toBe('Weekday Chicken Brown Rice');
    expect(patched.body.meal.description).toBe('Fixed to brown rice');
    expect(patched.body.meal.visibility).toBe('public');
    expect(patched.body.meal.tags).toEqual(['High-Protein', 'Asian']);
    expect(patched.body.meal.items).toHaveLength(2);
    expect(patched.body.meal.items[1].canonical_ingredient_id).toBe('ing_brown_rice');
    expect(patched.body.meal.items[1].serving_qty_g).toBe(120);
    expect(patched.body.meal.macros_per_serving.fat_g).toBeGreaterThan(originalFat);

    // Confirm changes persisted in SQLite via GET /api/meals
    const listed = await request(ctx.app).get('/api/meals?user_id=local-user').expect(200);
    const saved = listed.body.meals.find((m: { id: string }) => m.id === menuId);
    expect(saved).toBeDefined();
    expect(saved.items.map((i: { canonical_ingredient_id: string }) => i.canonical_ingredient_id)).toEqual([
      'ing_chicken_breast',
      'ing_brown_rice',
    ]);

    // Reject empty items array and unknown ingredient ID without corrupting existing items
    await request(ctx.app)
      .patch(`/api/meals/${menuId}`)
      .send({ items: [] })
      .expect(400);

    await request(ctx.app)
      .patch(`/api/meals/${menuId}`)
      .send({
        items: [{ canonical_ingredient_id: 'ing_does_not_exist', serving_qty_g: 100 }],
      })
      .expect(400);

    const afterInvalid = await request(ctx.app).get('/api/meals?user_id=local-user').expect(200);
    const intact = afterInvalid.body.meals.find((m: { id: string }) => m.id === menuId);
    expect(intact.items).toHaveLength(2);
    expect(intact.items[1].canonical_ingredient_id).toBe('ing_brown_rice');

    // Reject modifying seeded starter menus with HTTP 403 and unknown menu IDs with HTTP 404
    const seeded = afterInvalid.body.meals.find((m: { is_seeded: boolean }) => m.is_seeded);
    expect(seeded).toBeDefined();
    await request(ctx.app)
      .patch(`/api/meals/${seeded.id}`)
      .send({ name: 'Hacked Seeded Meal' })
      .expect(403);

    await request(ctx.app)
      .patch('/api/meals/menu_nonexistent')
      .send({ name: 'Missing Meal' })
      .expect(404);
  });

  it('keeps standard staples in 1 supermarket stop and splits oat flour to a secondary specialty store', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    // 1. Staples only -> single supermarket stop
    const singleStop = await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '238839',
        mode: 'walk',
        meals: [
          {
            name: 'Chicken & Rice',
            servings: 2,
            items: [
              { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 180 },
              { canonical_ingredient_id: 'ing_jasmine_rice', serving_qty_g: 90 },
            ],
          },
        ],
        individual_items: [],
      })
      .expect(200);

    expect(singleStop.body.stops).toHaveLength(1);
    expect(singleStop.body.stops[0].store.store_tag).toBe('general_supermarket');
    expect(singleStop.body.stops[0].google_maps_url).toContain('google.com/maps/dir');

    // 2. Add specialty Oat Flour -> splits ONLY Oat Flour to nearest specialty_baking_health stop
    const multiStop = await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '529510',
        mode: 'drive',
        meals: [
          {
            name: 'Chicken & Rice',
            servings: 2,
            items: [
              { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 180 },
              { canonical_ingredient_id: 'ing_jasmine_rice', serving_qty_g: 90 },
            ],
          },
        ],
        individual_items: [
          { canonical_ingredient_id: 'ing_oat_flour', serving_qty_g: 80 },
        ],
      })
      .expect(200);

    expect(multiStop.body.stops).toHaveLength(2);
    const tags = multiStop.body.stops.map((s: { store: { store_tag: string } }) => s.store.store_tag);
    expect(tags).toContain('general_supermarket');
    expect(tags).toContain('specialty_baking_health');

    const specialtyStop = multiStop.body.stops.find(
      (s: { store: { store_tag: string } }) => s.store.store_tag === 'specialty_baking_health'
    );
    expect(specialtyStop.items).toHaveLength(1);
    expect(specialtyStop.items[0].canonical_ingredient_id).toBe('ing_oat_flour');
    expect(specialtyStop.items[0].packs_to_buy).toBe(1);
    expect(specialtyStop.subtotal_sgd_min).toBeGreaterThan(0);
  });

  it('rejects invalid postal codes and empty carts cleanly with HTTP 400', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '12345',
        mode: 'walk',
        meals: [],
        individual_items: [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 150 }],
      })
      .expect(400);

    await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '238839',
        mode: 'walk',
        meals: [],
        individual_items: [],
      })
      .expect(400);
  });

  it('persists user branded product preference and reflects it in Run Plan checkout', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });

    await request(ctx.app)
      .put('/api/ingredients/ing_chicken_breast/preference')
      .send({
        user_id: 'local-user',
        preferred_product_id: 'prod_sadia_chicken_breast_1000',
        custom_price_sgd: 8.8,
      })
      .expect(200);

    const planRes = await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '238839',
        mode: 'pt',
        user_id: 'local-user',
        meals: [],
        individual_items: [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 700 }],
      })
      .expect(200);

    const item = planRes.body.pack_breakdown.items[0];
    expect(item.pack_size_g).toBe(1000);
    expect(item.packs_to_buy).toBe(1);
    expect(item.subtotal_sgd_min).toBe(8.8);
    expect(item.brand_label).toContain('Sadia');
  });

  it('serves live HTTP POST /api/meals and POST /api/run-plan cleanly over TCP', async () => {
    ctx = createApp({ dbPath: ':memory:', onemapService: createOfflineOneMapStub() });
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = ctx!.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as import('node:net').AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const mealResp = await fetch(`${baseUrl}/api/meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Quick Tuna Egg Bowl',
          visibility: 'public',
          tags: ['High-Protein'],
          servings: 1,
          author_id: 'local-user',
          items: [
            { canonical_ingredient_id: 'ing_canned_tuna', serving_qty_g: 100 },
            { canonical_ingredient_id: 'ing_eggs', serving_qty_g: 100 },
          ],
        }),
      });
      expect(mealResp.status).toBe(201);

      const planResp = await fetch(`${baseUrl}/api/run-plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postal_code: '238839',
          mode: 'drive',
          meals: [
            {
              name: 'Matcha Oat Pancakes',
              servings: 1,
              items: [
                { canonical_ingredient_id: 'ing_oat_flour', serving_qty_g: 60 },
                { canonical_ingredient_id: 'ing_eggs', serving_qty_g: 100 },
              ],
            },
          ],
          individual_items: [],
        }),
      });
      expect(planResp.status).toBe(200);
      const planJson = (await planResp.json()) as { stops: unknown[] };
      expect(planJson.stops).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

