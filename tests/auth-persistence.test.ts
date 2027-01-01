import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp, type AppContext } from '../server/src/app.js';
import type { OneMapService } from '../server/src/services/onemap.js';

const TEST_JWT_SECRET = 'super-secret-supabase-hs256-key-32bytes-min!';
const TEST_SUPABASE_URL = 'https://demo-sg-grocer.supabase.co';
const TEST_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.public-anon-key';

async function signHs256Jwt(
  sub: string,
  opts: {
    email?: string;
    secret?: string;
    expiresIn?: string;
    extraClaims?: Record<string, unknown>;
  } = {}
): Promise<string> {
  return new SignJWT({
    email: opts.email ?? `${sub}@gmail.com`,
    role: 'authenticated',
    ...(opts.extraClaims ?? {}),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(sub)
    .setAudience('authenticated')
    .setIssuer(`${TEST_SUPABASE_URL}/auth/v1`)
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '1h')
    .sign(new TextEncoder().encode(opts.secret ?? TEST_JWT_SECRET));
}

function createStubOneMap(): OneMapService {
  return {
    async geocodePostalCode(postal: string) {
      return {
        postal_code: postal,
        lat: 1.3016,
        lng: 103.8375,
        address: `Singapore ${postal}`,
        geocode_source: 'cache',
      };
    },
    async getRouteLeg(from, to, mode) {
      return {
        from_label: from.label,
        to_label: to.label,
        mode,
        distance_m: 350,
        duration_s: 280,
        coordinates: [
          [from.lat, from.lng],
          [to.lat, to.lng],
        ],
        route_source: 'estimated',
      };
    },
  } as unknown as OneMapService;
}

describe('Guest-First Google Social Login & SQLite User State Persistence', () => {
  let ctx: AppContext | null = null;

  afterEach(() => {
    ctx?.close();
    ctx = null;
  });

  it('exposes public Supabase auth config without ever leaking SUPABASE_JWT_SECRET', async () => {
    ctx = createApp({
      dbPath: ':memory:',
      onemapService: createStubOneMap(),
      config: {
        supabaseUrl: TEST_SUPABASE_URL,
        supabaseAnonKey: TEST_SUPABASE_ANON_KEY,
        supabaseJwtSecret: TEST_JWT_SECRET,
      },
    });

    const res = await request(ctx.app).get('/api/auth/config').expect(200);
    expect(res.body).toEqual({
      enabled: true,
      provider: 'google',
      supabase_url: TEST_SUPABASE_URL,
      supabase_anon_key: TEST_SUPABASE_ANON_KEY,
    });
    expect(JSON.stringify(res.body)).not.toContain(TEST_JWT_SECRET);
  });

  it('allows full guest-first browsing & Run Plan while blocking protected mutations with 401', async () => {
    ctx = createApp({
      dbPath: ':memory:',
      onemapService: createStubOneMap(),
      config: {
        supabaseUrl: TEST_SUPABASE_URL,
        supabaseAnonKey: TEST_SUPABASE_ANON_KEY,
        supabaseJwtSecret: TEST_JWT_SECRET,
      },
    });

    // Guest reads work with zero auth
    const mealsRes = await request(ctx.app).get('/api/meals').expect(200);
    expect(mealsRes.body.meals.length).toBeGreaterThanOrEqual(15);
    expect(mealsRes.body.meals.every((m: { visibility: string }) => m.visibility === 'public')).toBe(
      true
    );

    const ingRes = await request(ctx.app).get('/api/ingredients').expect(200);
    expect(ingRes.body.ingredients.length).toBeGreaterThanOrEqual(150);
    expect(ingRes.body.ingredients.every((i: { preference: unknown }) => i.preference === null)).toBe(
      true
    );

    await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '238839',
        mode: 'walk',
        meals: [],
        individual_items: [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 250 }],
      })
      .expect(200);

    // Protected routes reject unauthenticated guests with 401
    await request(ctx.app).get('/api/me/state').expect(401);
    await request(ctx.app).put('/api/me/state').send({ last_postal_code: '238839' }).expect(401);
    await request(ctx.app).get('/api/me/cart').expect(401);
    await request(ctx.app).put('/api/me/cart').send({ meals: [], individual_items: [] }).expect(401);
    await request(ctx.app)
      .post('/api/meals')
      .send({
        name: 'Unauth Meal',
        visibility: 'private',
        items: [{ canonical_ingredient_id: 'ing_eggs', serving_qty_g: 100 }],
      })
      .expect(401);
    await request(ctx.app)
      .put('/api/ingredients/ing_chicken_breast/preference')
      .send({ preferred_product_id: 'prod_sadia_chicken_breast_1000', custom_price_sgd: 9.0 })
      .expect(401);

    // Reject forged/wrong-secret and expired JWTs with 401
    const forgedToken = await signHs256Jwt('attacker', { secret: 'wrong-secret-key-also-32-chars!!' });
    await request(ctx.app)
      .get('/api/me/state')
      .set('Authorization', `Bearer ${forgedToken}`)
      .expect(401);

    const expiredToken = await signHs256Jwt('expired-user', { expiresIn: '-5m' });
    await request(ctx.app)
      .get('/api/me/cart')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });

  it('enforces strict ownership on menus & preferences and ignores spoofed user_id/author_id', async () => {
    ctx = createApp({
      dbPath: ':memory:',
      onemapService: createStubOneMap(),
      config: {
        supabaseUrl: TEST_SUPABASE_URL,
        supabaseAnonKey: TEST_SUPABASE_ANON_KEY,
        supabaseJwtSecret: TEST_JWT_SECRET,
      },
    });

    const aliceToken = await signHs256Jwt('user-alice', { email: 'alice@gmail.com' });
    const bobToken = await signHs256Jwt('user-bob', { email: 'bob@gmail.com' });

    // Alice tries to spoof author_id='user-bob' -> server forces author_id='user-alice'
    const created = await request(ctx.app)
      .post('/api/meals')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Alice Secret Bowl',
        visibility: 'private',
        author_id: 'user-bob',
        items: [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 200 }],
      })
      .expect(201);

    expect(created.body.meal.author_id).toBe('user-alice');
    const aliceMenuId = created.body.meal.id as string;

    // Guest passing ?user_id=user-alice STILL cannot see Alice's private menu
    const guestMeals = await request(ctx.app).get('/api/meals?user_id=user-alice').expect(200);
    expect(guestMeals.body.meals.some((m: { id: string }) => m.id === aliceMenuId)).toBe(false);

    // Bob cannot edit or delete Alice's menu -> 403
    await request(ctx.app)
      .patch(`/api/meals/${aliceMenuId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ name: 'Hijacked by Bob' })
      .expect(403);

    await request(ctx.app)
      .delete(`/api/meals/${aliceMenuId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    // Alice saves brand preference -> Bob does NOT see Alice's preference
    await request(ctx.app)
      .put('/api/ingredients/ing_chicken_breast/preference')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        user_id: 'user-bob',
        preferred_product_id: 'prod_sadia_chicken_breast_1000',
        custom_price_sgd: 7.9,
      })
      .expect(200);

    const aliceIngs = await request(ctx.app)
      .get('/api/ingredients?q=chicken')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const aliceChicken = aliceIngs.body.ingredients.find(
      (i: { id: string }) => i.id === 'ing_chicken_breast'
    );
    expect(aliceChicken.preference?.user_id).toBe('user-alice');
    expect(aliceChicken.preference?.custom_price_sgd).toBe(7.9);

    const bobIngs = await request(ctx.app)
      .get('/api/ingredients?q=chicken&user_id=user-alice')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    const bobChicken = bobIngs.body.ingredients.find(
      (i: { id: string }) => i.id === 'ing_chicken_breast'
    );
    expect(bobChicken.preference).toBeNull();
  });

  it('persists and hydrates user_state (postal code) and cart_items in SQLite strictly separated from JWT claims', async () => {
    ctx = createApp({
      dbPath: ':memory:',
      onemapService: createStubOneMap(),
      config: {
        supabaseUrl: TEST_SUPABASE_URL,
        supabaseAnonKey: TEST_SUPABASE_ANON_KEY,
        supabaseJwtSecret: TEST_JWT_SECRET,
      },
    });

    // Even if a JWT contains extra custom fields, server reads ONLY identity (sub, email) and SQLite state
    const aliceToken = await signHs256Jwt('user-alice', {
      email: 'alice@gmail.com',
      extraClaims: {
        last_postal_code: '999999',
        cart: [{ fake: true }],
      },
    });
    const bobToken = await signHs256Jwt('user-bob', { email: 'bob@gmail.com' });

    // Initial state for Alice comes from SQLite (null), NOT from JWT extraClaims
    const initialState = await request(ctx.app)
      .get('/api/me/state')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(initialState.body).toMatchObject({
      user_id: 'user-alice',
      email: 'alice@gmail.com',
      last_postal_code: null,
    });

    // Reject invalid postal code
    await request(ctx.app)
      .put('/api/me/state')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ last_postal_code: '12345' })
      .expect(400);

    // Save valid 6-digit SG postal code
    const savedState = await request(ctx.app)
      .put('/api/me/state')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ last_postal_code: '529510' })
      .expect(200);
    expect(savedState.body.last_postal_code).toBe('529510');

    // Create a custom menu and persist a cart containing both that menu and an individual item
    const customMenuRes = await request(ctx.app)
      .post('/api/meals')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Alice High-Protein Bowl',
        visibility: 'private',
        items: [
          { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 200 },
          { canonical_ingredient_id: 'ing_jasmine_rice', serving_qty_g: 100 },
        ],
      })
      .expect(201);
    const customMenuId = customMenuRes.body.meal.id as string;

    const putCartRes = await request(ctx.app)
      .put('/api/me/cart')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        meals: [
          {
            cart_entry_id: `cart_meal_${customMenuId}`,
            menu_id: customMenuId,
            name: 'Alice High-Protein Bowl',
            servings: 3,
            items: [
              {
                canonical_ingredient_id: 'ing_chicken_breast',
                ingredient_name: 'Chicken Breast',
                serving_qty_g: 200,
              },
              {
                canonical_ingredient_id: 'ing_jasmine_rice',
                ingredient_name: 'Jasmine Rice',
                serving_qty_g: 100,
              },
            ],
          },
        ],
        individual_items: [
          {
            cart_entry_id: 'cart_ind_ing_oat_flour',
            canonical_ingredient_id: 'ing_oat_flour',
            ingredient_name: 'Oat Flour',
            serving_qty_g: 120,
            preferred_product_id: null,
          },
        ],
      })
      .expect(200);

    expect(putCartRes.body.meals).toHaveLength(1);
    expect(putCartRes.body.meals[0].servings).toBe(3);
    expect(putCartRes.body.individual_items).toHaveLength(1);
    expect(putCartRes.body.individual_items[0].serving_qty_g).toBe(120);

    // Edit Alice's custom menu -> GET /api/me/cart re-hydrates the updated menu name & ingredients!
    await request(ctx.app)
      .patch(`/api/meals/${customMenuId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Alice Brown Rice Bowl',
        items: [
          { canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 220 },
          { canonical_ingredient_id: 'ing_brown_rice', serving_qty_g: 110 },
        ],
      })
      .expect(200);

    const hydratedCart = await request(ctx.app)
      .get('/api/me/cart')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(hydratedCart.body.meals[0].name).toBe('Alice Brown Rice Bowl');
    expect(hydratedCart.body.meals[0].servings).toBe(3);
    expect(
      hydratedCart.body.meals[0].items.map(
        (i: { canonical_ingredient_id: string }) => i.canonical_ingredient_id
      )
    ).toEqual(['ing_chicken_breast', 'ing_brown_rice']);

    // Bob has completely isolated empty cart & null postal code
    const bobCart = await request(ctx.app)
      .get('/api/me/cart')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobCart.body.meals).toEqual([]);
    expect(bobCart.body.individual_items).toEqual([]);

    const bobState = await request(ctx.app)
      .get('/api/me/state')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobState.body.last_postal_code).toBeNull();

    // POST /api/run-plan when authenticated also persists last_postal_code
    await request(ctx.app)
      .post('/api/run-plan')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({
        postal_code: '238839',
        mode: 'walk',
        meals: [],
        individual_items: [{ canonical_ingredient_id: 'ing_eggs', serving_qty_g: 120 }],
      })
      .expect(200);

    const bobStateAfterRun = await request(ctx.app)
      .get('/api/me/state')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobStateAfterRun.body.last_postal_code).toBe('238839');

    // Deleting Alice's custom menu also cleans up matching cart_items rows
    await request(ctx.app)
      .delete(`/api/meals/${customMenuId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(204);

    const aliceCartAfterDelete = await request(ctx.app)
      .get('/api/me/cart')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(aliceCartAfterDelete.body.meals).toHaveLength(0);
    expect(aliceCartAfterDelete.body.individual_items).toHaveLength(1);
  });

  it('verifies asymmetric Supabase ES256 JWTs via JWKS resolver', async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const pubJwk = await exportJWK(publicKey);
    pubJwk.kid = 'test-es256-key';
    pubJwk.alg = 'ES256';
    pubJwk.use = 'sig';

    ctx = createApp({
      dbPath: ':memory:',
      onemapService: createStubOneMap(),
      jwksResolver: createLocalJWKSet({ keys: [pubJwk] }),
      config: {
        supabaseUrl: TEST_SUPABASE_URL,
        supabaseAnonKey: TEST_SUPABASE_ANON_KEY,
        supabaseJwtSecret: '',
      },
    });

    const esToken = await new SignJWT({ email: 'ecc-user@gmail.com', role: 'authenticated' })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-es256-key', typ: 'JWT' })
      .setSubject('ecc-user-123')
      .setAudience('authenticated')
      .setIssuer(`${TEST_SUPABASE_URL}/auth/v1`)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    const stateRes = await request(ctx.app)
      .get('/api/me/state')
      .set('Authorization', `Bearer ${esToken}`)
      .expect(200);

    expect(stateRes.body).toMatchObject({
      user_id: 'ecc-user-123',
      email: 'ecc-user@gmail.com',
      last_postal_code: null,
    });
  });
});
