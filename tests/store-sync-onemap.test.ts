import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createApp, type AppContext } from '../server/src/app.js';
import {
  DEFAULT_NEA_MARKETS_DATASET_ID,
  LEGACY_NEA_CSV_DATASET_ID,
  loadConfig,
} from '../server/src/config.js';
import { openDatabase } from '../server/src/db/database.js';
import { seedDatabase } from '../server/src/db/seed.js';
import {
  formatSingaporeOneMapDateTime,
  OneMapService,
  SG_POSTAL_SECTOR_CENTROIDS,
} from '../server/src/services/onemap.js';
import {
  classifyOsmStore,
  OVERPASS_SG_STORES_QUERY,
  shouldAutoSyncStores,
  STORE_SYNC_USER_AGENT,
  syncSingaporeStores,
} from '../server/src/services/storeSync.js';

describe('Store Sync, OneMap SGT Routing & Geocoding Resilience', () => {
  let db: Database.Database | null = null;
  let ctx: AppContext | null = null;

  afterEach(() => {
    vi.restoreAllMocks();
    ctx?.close();
    ctx = null;
    db?.close();
    db = null;
  });

  it('uses an uncapped Overpass query covering nodes, ways, and relations across Singapore', () => {
    expect(OVERPASS_SG_STORES_QUERY).not.toMatch(/out center \d+/);
    expect(OVERPASS_SG_STORES_QUERY).toContain('out center;');
    expect(OVERPASS_SG_STORES_QUERY).toContain('node["shop"="supermarket"]');
    expect(OVERPASS_SG_STORES_QUERY).toContain('way["shop"="supermarket"]');
    expect(OVERPASS_SG_STORES_QUERY).toContain('relation["shop"="supermarket"]');
    expect(OVERPASS_SG_STORES_QUERY).toContain('node["shop"]["name"~');
  });

  it('classifies Singapore chains properly and excludes petrol kiosk convenience outlets', () => {
    expect(classifyOsmStore('Sheng Siong Supermarket')).toEqual({
      chain_name: 'Sheng Siong',
      store_tag: 'general_supermarket',
    });
    expect(classifyOsmStore('DON DON DONKI PLQ')).toEqual({
      chain_name: 'Don Don Donki',
      store_tag: 'japanese_asian',
    });
    expect(classifyOsmStore('RedMan by Phoon Huat')).toEqual({
      chain_name: 'RedMan by Phoon Huat',
      store_tag: 'specialty_baking_health',
    });
    expect(classifyOsmStore('FairPrice Xpress')).toBeNull();
    expect(classifyOsmStore('Cheers @ Esso')).toBeNull();
  });

  it('imports non-duplicate OSM stores, enriches bare names, and deduplicates near seed stores', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig({ NODE_ENV: 'test' });

    expect(shouldAutoSyncStores(db)).toBe(true);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('overpass')) {
        return new Response(
          JSON.stringify({
            elements: [
              // Duplicate within ~15m of seeded Sheng Siong KINEX (1.3147, 103.8950) -> should be skipped
              {
                type: 'node',
                id: 1001,
                lat: 1.31475,
                lon: 103.89505,
                tags: { name: 'Sheng Siong', shop: 'supermarket' },
              },
              // Distinct new branch -> should be imported with enriched name & address
              {
                type: 'way',
                id: 2002,
                center: { lat: 1.3195, lon: 103.9032 },
                tags: {
                  name: 'Sheng Siong',
                  shop: 'supermarket',
                  'addr:housenumber': '301',
                  'addr:street': 'Eunos Rd 2',
                  'addr:postcode': '400301',
                },
              },
              // Petrol station convenience store -> should be ignored
              {
                type: 'node',
                id: 3003,
                lat: 1.316,
                lon: 103.894,
                tags: { name: 'FairPrice Xpress', shop: 'convenience' },
              },
              // Bus stop mentioning a supermarket -> should be ignored
              {
                type: 'node',
                id: 4004,
                lat: 1.3161,
                lon: 103.8941,
                tags: { name: 'Opp Sheng Siong', highway: 'bus_stop' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      // NEA feed returns empty features
      if (url.includes('poll-download')) {
        return new Response(JSON.stringify({ data: { url: 'https://example.test/nea.geojson' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ features: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const summary = await syncSingaporeStores(db, config);
    expect(fetchMock).toHaveBeenCalled();
    expect(summary.overpass_imported).toBe(1);
    expect(summary.warnings).toHaveLength(0);
    expect(shouldAutoSyncStores(db)).toBe(false);

    const imported = db
      .prepare<string, { branch_name: string; address: string; postal_code: string }>(
        `SELECT branch_name, address, postal_code FROM store_branches WHERE id = ?`
      )
      .get('osm_way_2002');
    expect(imported).toEqual({
      branch_name: 'Sheng Siong (301 Eunos Rd 2)',
      address: '301 Eunos Rd 2, Singapore 400301',
      postal_code: '400301',
    });
  });

  it('fails over across Overpass mirrors with a custom User-Agent and upgrades the legacy NEA CSV dataset ID to GeoJSON', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    // Simulate an existing user .env that still contains the old CSV dataset ID
    const config = loadConfig({
      NODE_ENV: 'test',
      NEA_MARKETS_DATASET_ID: LEGACY_NEA_CSV_DATASET_ID,
    });
    expect(config.neaMarketsDatasetId).toBe(DEFAULT_NEA_MARKETS_DATASET_ID);

    const calledUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.includes('overpass-api.de')) {
        const headers = new Headers(init?.headers);
        expect(headers.get('user-agent')).toBe(STORE_SYNC_USER_AGENT);
        const err = new TypeError('fetch failed') as TypeError & { cause?: { code: string } };
        err.cause = { code: 'ECONNRESET' };
        throw err;
      }

      if (url.includes('overpass.private.coffee')) {
        return new Response(
          JSON.stringify({
            elements: [
              {
                type: 'node',
                id: 9001,
                lat: 1.3355,
                lon: 103.9012,
                tags: { name: 'FairPrice Finest Ubi', shop: 'supermarket' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('poll-download')) {
        expect(url).toContain(DEFAULT_NEA_MARKETS_DATASET_ID);
        expect(url).not.toContain(LEGACY_NEA_CSV_DATASET_ID);
        return new Response(JSON.stringify({ data: { url: 'https://example.test/nea-hawkers.geojson' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // Return NEA GeoJSON with both direct attributes (numeric postal/block, 3D coords) and HTML Description table
      return new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [103.7998, 1.3071, 0] },
              properties: {
                NAME: 'Commonwealth Crescent Market',
                ADDRESSBLOCKHOUSENUMBER: 31,
                ADDRESSSTREETNAME: 'Commonwealth Crescent',
                ADDRESSPOSTALCODE: 149644,
                STATUS: 'Existing',
              },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [103.8541, 1.3249] },
              properties: {
                Name: 'kml_1',
                Description:
                  '<table><tr><th>NAME</th><td>Whampoa Makan Place</td></tr><tr><th>ADDRESSBLOCKHOUSENUMBER</th><td>90</td></tr><tr><th>ADDRESSSTREETNAME</th><td>Whampoa Drive</td></tr><tr><th>ADDRESSPOSTALCODE</th><td>320090</td></tr></table>',
              },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [103.8401, 1.2901] },
              properties: {
                NAME: 'Closed Test Market',
                STATUS: 'Demolished',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/geo+json' } }
      );
    });

    const summary = await syncSingaporeStores(db, config);
    expect(summary.warnings).toEqual([]);
    expect(summary.overpass_imported).toBe(1);
    expect(summary.nea_imported).toBe(2);
    expect(calledUrls.some((u) => u.includes('overpass-api.de'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('overpass.private.coffee'))).toBe(true);

    const commonwealth = db
      .prepare<string, { branch_name: string; address: string; postal_code: string }>(
        `SELECT branch_name, address, postal_code FROM store_branches WHERE branch_name = ?`
      )
      .get('Commonwealth Crescent Market');
    expect(commonwealth).toEqual({
      branch_name: 'Commonwealth Crescent Market',
      address: '31 Commonwealth Crescent, Singapore 149644',
      postal_code: '149644',
    });

    const whampoa = db
      .prepare<string, { branch_name: string; address: string; postal_code: string }>(
        `SELECT branch_name, address, postal_code FROM store_branches WHERE branch_name = ?`
      )
      .get('Whampoa Makan Place');
    expect(whampoa).toEqual({
      branch_name: 'Whampoa Makan Place',
      address: '90 Whampoa Drive, Singapore 320090',
      postal_code: '320090',
    });
  });

  it('surfaces root network error cause when all Overpass mirrors fail and handles non-JSON NEA payloads cleanly', async () => {
    db = openDatabase(':memory:');
    seedDatabase(db);
    const config = loadConfig({
      NODE_ENV: 'test',
      OVERPASS_FALLBACK_URLS: 'https://overpass.private.coffee/api/interpreter',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('overpass')) {
        const err = new TypeError('fetch failed') as TypeError & { cause?: { code: string } };
        err.cause = { code: 'ECONNRESET' };
        throw err;
      }
      if (url.includes('poll-download')) {
        return new Response(JSON.stringify({ data: { url: 'https://example.test/unexpected.csv' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('name_of_centre,location_of_centre\nTest,SG', {
        status: 200,
        headers: { 'Content-Type': 'text/csv' },
      });
    });

    const summary = await syncSingaporeStores(db, config);
    expect(summary.overpass_imported).toBe(0);
    expect(summary.nea_imported).toBe(0);
    expect(summary.warnings).toHaveLength(2);
    expect(summary.warnings[0]).toContain('ECONNRESET');
    expect(summary.warnings[1]).toContain('received non-JSON payload');
  });

  it('formats OneMap PT transit timestamps in Asia/Singapore (UTC+8) rather than UTC', () => {
    // 00:15:30 UTC on Dec 30 -> 08:15:30 SGT on Dec 30
    const morningSdt = formatSingaporeOneMapDateTime(new Date('2026-12-30T00:15:30.000Z'));
    expect(morningSdt).toEqual({ dateStr: '12-30-2026', timeStr: '08:15:30' });

    // 18:30:00 UTC on Dec 30 -> 02:30:00 SGT on Dec 31 (crosses midnight in SGT)
    const nextDaySgt = formatSingaporeOneMapDateTime(new Date('2026-12-30T18:30:00.000Z'));
    expect(nextDaySgt).toEqual({ dateStr: '12-31-2026', timeStr: '02:30:00' });
  });

  it('covers previously missing Singapore postal sectors (03, 50, 81, 83) even when offline', async () => {
    db = openDatabase(':memory:');
    const config = loadConfig({ NODE_ENV: 'test' });
    const onemap = new OneMapService(db, config);

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    for (const sector of ['02', '03', '49', '50', '62', '63', '66', '69', '70', '71', '72', '77', '78', '80', '81', '83']) {
      expect(SG_POSTAL_SECTOR_CENTROIDS[sector]).toBeDefined();
    }

    const jewel = await onemap.geocodePostalCode('819666');
    expect(jewel.geocode_source).toBe('postal_sector_fallback');
    expect(jewel.address).toContain('Changi Airport');

    const suntec = await onemap.geocodePostalCode('039596');
    expect(suntec.geocode_source).toBe('postal_sector_fallback');
    expect(suntec.address).toContain('Marina Centre');
  });

  it('routes City Plaza (409286) to nearby Sheng Siong KINEX instead of Bedok Central', async () => {
    const cityPlazaStub = {
      async geocodePostalCode(postal: string) {
        return {
          postal_code: postal,
          lat: 1.3148,
          lng: 103.8935,
          address: '810 Geylang Rd, City Plaza, Singapore 409286',
          geocode_source: 'cache' as const,
        };
      },
      async getRouteLeg(
        from: { lat: number; lng: number; label: string },
        to: { lat: number; lng: number; label: string },
        mode: 'walk' | 'drive' | 'cycle' | 'pt'
      ) {
        return {
          from_label: from.label,
          to_label: to.label,
          mode,
          distance_m: 200,
          duration_s: 180,
          coordinates: [
            [from.lat, from.lng] as [number, number],
            [to.lat, to.lng] as [number, number],
          ],
          route_source: 'estimated' as const,
        };
      },
    } as unknown as OneMapService;

    ctx = createApp({ dbPath: ':memory:', onemapService: cityPlazaStub });

    const res = await request(ctx.app)
      .post('/api/run-plan')
      .send({
        postal_code: '409286',
        mode: 'walk',
        meals: [],
        individual_items: [{ canonical_ingredient_id: 'ing_chicken_breast', serving_qty_g: 300 }],
      })
      .expect(200);

    expect(res.body.stops).toHaveLength(1);
    expect(res.body.stops[0].store.id).toBe('store_ss_kinex');
    expect(res.body.stops[0].store.branch_name).toContain('KINEX');
    expect(res.body.stops[0].distance_from_origin_m).toBeLessThan(300);
  });
});
