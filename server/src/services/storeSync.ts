import type Database from 'better-sqlite3';
import type { StoreTag } from '@sg-grocer/shared';
import {
  DEFAULT_NEA_MARKETS_DATASET_ID,
  LEGACY_NEA_CSV_DATASET_ID,
  type AppConfig,
} from '../config.js';
import { slugifyId } from '../db/database.js';
import { haversineDistanceM } from './onemap.js';

export interface StoreSyncSummary {
  overpass_imported: number;
  nea_imported: number;
  total_stores: number;
  warnings: string[];
}

export const STORE_SYNC_USER_AGENT =
  'GaiGaiGrocer/1.0 (+https://github.com/djw-world/gaigai-grocer-ai)';

export const OVERPASS_SG_STORES_QUERY = `
[out:json][timeout:25];
(
  node["shop"="supermarket"](1.22,103.60,1.47,104.05);
  way["shop"="supermarket"](1.22,103.60,1.47,104.05);
  relation["shop"="supermarket"](1.22,103.60,1.47,104.05);
  node["shop"]["name"~"Phoon Huat|RedMan|Scoop Wholefoods|Little Farms|Don Don Donki|Dondondonki|Meidi-?Ya|Scarlett|Shine Korea|Sheng Siong|FairPrice|Cold Storage|CS Fresh",i](1.22,103.60,1.47,104.05);
  way["shop"]["name"~"Phoon Huat|RedMan|Scoop Wholefoods|Little Farms|Don Don Donki|Dondondonki|Meidi-?Ya|Scarlett|Shine Korea|Sheng Siong|FairPrice|Cold Storage|CS Fresh",i](1.22,103.60,1.47,104.05);
);
out center;
`.trim();

/**
 * Classifies an OpenStreetMap POI into one of the four grocery store categories.
 * Excludes petrol kiosk convenience stores (FairPrice Xpress / Cheers) so weekly grocery
 * runs are not routed to tiny gas station marts.
 */
export function classifyOsmStore(name: string): { chain_name: string; store_tag: StoreTag } | null {
  const n = name.toLowerCase();

  // Exclude small petrol-station convenience stores & non-grocery outlets
  if (/(fairprice\s*xpress|cheers|7-?eleven|shell select|mynews)/i.test(n)) {
    return null;
  }

  if (/(phoon huat|redman|scoop wholefoods|ryan'?s grocery|little farms)/.test(n)) {
    const chain = n.includes('phoon huat') || n.includes('redman')
      ? 'RedMan by Phoon Huat'
      : n.includes('scoop')
        ? 'Scoop Wholefoods'
        : n.includes('little farms')
          ? 'Little Farms'
          : name;
    return { chain_name: chain, store_tag: 'specialty_baking_health' };
  }

  if (/(don\s*don\s*donki|dondondonki|meidi-?ya|scarlett|shine korea|koryo mart|sol mart|iroha mart)/.test(n)) {
    const chain = n.includes('donki')
      ? 'Don Don Donki'
      : n.includes('meidi')
        ? 'Meidi-Ya'
        : n.includes('scarlett')
          ? 'Scarlett Supermarket'
          : name;
    return { chain_name: chain, store_tag: 'japanese_asian' };
  }

  if (
    /(fairprice|ntuc|cold storage|cs fresh|marketplace|jasons|sheng siong|giant|prime supermarket|hao mart|u stars|ang mo supermarket)/.test(
      n
    )
  ) {
    const chain = n.includes('fairprice') || n.includes('ntuc')
      ? 'FairPrice'
      : n.includes('cold storage') || n.includes('cs fresh') || n.includes('marketplace') || n.includes('jasons')
        ? 'Cold Storage'
        : n.includes('sheng siong')
          ? 'Sheng Siong'
          : n.includes('giant')
            ? 'Giant'
            : n.includes('prime supermarket')
              ? 'Prime Supermarket'
              : n.includes('hao mart')
                ? 'HAO mart'
                : n.includes('u stars')
                  ? 'U Stars Supermarket'
                  : name;
    return { chain_name: chain, store_tag: 'general_supermarket' };
  }

  return null;
}

function buildOsmBranchMeta(
  rawName: string,
  chainName: string,
  tags: Record<string, string>
): { branch_name: string; address: string; postal_code: string | null } {
  const branchTag = tags.branch?.trim();
  const houseName = tags['addr:housename']?.trim() || tags['addr:place']?.trim();
  const streetPart = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
  const unitPart = tags['addr:unit']?.trim();
  const postcode = tags['addr:postcode']?.trim() || null;

  const address =
    tags['addr:full']?.trim() ||
    [streetPart, unitPart ? `#${unitPart.replace(/^#/, '')}` : '', houseName, postcode ? `Singapore ${postcode}` : '']
      .filter(Boolean)
      .join(', ') ||
    'Singapore';

  // If OSM name is just the bare chain name (e.g. "Sheng Siong"), append branch/mall/street context
  const isGenericName =
    rawName.toLowerCase() === chainName.toLowerCase() ||
    rawName.toLowerCase() === `${chainName.toLowerCase()} supermarket`;

  let branchName = rawName;
  if (isGenericName) {
    const qualifier = branchTag || houseName || streetPart;
    if (qualifier && !rawName.toLowerCase().includes(qualifier.toLowerCase())) {
      branchName = `${rawName} (${qualifier})`;
    }
  } else if (branchTag && !rawName.toLowerCase().includes(branchTag.toLowerCase())) {
    branchName = `${rawName} — ${branchTag}`;
  }

  return {
    branch_name: branchName,
    address,
    postal_code: postcode && /^\d{6}$/.test(postcode) ? postcode : null,
  };
}

/**
 * Checks whether the database needs an initial or weekly refresh of live Singapore stores.
 */
export function shouldAutoSyncStores(db: Database.Database, maxAgeDays = 7): boolean {
  const row = db
    .prepare<[], { cnt: number; latest_at: string | null }>(
      `SELECT COUNT(*) as cnt, MAX(updated_at) as latest_at
       FROM store_branches
       WHERE source IN ('overpass_osm', 'nea_datagovsg')`
    )
    .get();

  if (!row || row.cnt === 0 || !row.latest_at) return true;
  const latestMs = Date.parse(row.latest_at);
  if (!Number.isFinite(latestMs)) return true;
  return Date.now() - latestMs > maxAgeDays * 24 * 60 * 60 * 1000;
}

function formatFetchError(err: unknown): string {
  if (!(err instanceof Error)) return 'network error';
  if (err.name === 'AbortError') return 'request timed out';
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const c = cause as { code?: string; message?: string };
    const detail = c.code || c.message;
    if (detail && !err.message.includes(detail)) {
      return `${err.message} (${detail})`;
    }
  }
  return err.message;
}

function extractNeaProperties(rawProps: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawProps)) {
    if (value !== null && value !== undefined) {
      out[key.toUpperCase()] = String(value).trim();
    }
  }

  // Some data.gov.sg GeoJSON layers embed attributes in an HTML Description table
  const htmlDesc = out.DESCRIPTION;
  if (htmlDesc && htmlDesc.includes('<th')) {
    const rowRe = /<th[^>]*>([^<]+)<\/th>\s*<td[^>]*>([^<]*)<\/td>/gi;
    let match: RegExpExecArray | null;
    while ((match = rowRe.exec(htmlDesc)) !== null) {
      const k = match[1]?.trim().toUpperCase();
      const v = match[2]?.trim();
      if (k && v && (!out[k] || /^kml_\d+$/i.test(out[k]))) {
        out[k] = v;
      }
    }
  }
  return out;
}

function buildNeaAddress(name: string, props: Record<string, string>): {
  address: string;
  postal_code: string | null;
} {
  const block = props.ADDRESSBLOCKHOUSENUMBER || '';
  const street = props.ADDRESSSTREETNAME || '';
  const building = props.ADDRESSBUILDINGNAME || '';
  const rawPostal = (props.ADDRESSPOSTALCODE || '').replace(/\D/g, '');
  const postalCode = /^\d{6}$/.test(rawPostal) ? rawPostal : null;

  const streetLine = [block, street].filter(Boolean).join(' ').trim();
  const address =
    [
      streetLine,
      building && building.toLowerCase() !== name.toLowerCase() ? building : '',
      postalCode ? `Singapore ${postalCode}` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'Singapore';

  return { address, postal_code: postalCode };
}

/**
 * Fetches live Singapore supermarket/specialty store coordinates from OpenStreetMap Overpass API
 * (with automatic public mirror failover) and NEA Hawker Centres / Markets GeoJSON from data.gov.sg,
 * upserting into SQLite. Gracefully degrades with warnings if offline or rate-limited.
 */
export async function syncSingaporeStores(
  db: Database.Database,
  config: AppConfig
): Promise<StoreSyncSummary> {
  const warnings: string[] = [];
  let overpassImported = 0;
  let neaImported = 0;
  const now = new Date().toISOString();

  const seededBranches = db
    .prepare<[], { chain_name: string; store_tag: StoreTag; lat: number; lng: number }>(
      `SELECT chain_name, store_tag, lat, lng FROM store_branches WHERE source = 'seed'`
    )
    .all();

  const isNearSeededBranch = (chainName: string, storeTag: StoreTag, lat: number, lng: number): boolean =>
    seededBranches.some(
      (s) =>
        s.store_tag === storeTag &&
        s.chain_name.toLowerCase() === chainName.toLowerCase() &&
        haversineDistanceM(s.lat, s.lng, lat, lng) <= 80
    );

  const upsert = db.prepare(`
    INSERT INTO store_branches (
      id, chain_name, branch_name, store_tag, lat, lng, address, postal_code, source, updated_at
    ) VALUES (
      @id, @chain_name, @branch_name, @store_tag, @lat, @lng, @address, @postal_code, @source, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      chain_name = excluded.chain_name,
      branch_name = excluded.branch_name,
      store_tag = excluded.store_tag,
      lat = excluded.lat,
      lng = excluded.lng,
      address = excluded.address,
      postal_code = excluded.postal_code,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);

  // 1. Overpass API (OpenStreetMap Singapore supermarkets & specialty stores)
  // Try primary endpoint first, then fall back to public mirrors if overloaded or unreachable.
  const overpassEndpoints = Array.from(
    new Set(
      [config.overpassApiUrl, ...(config.overpassFallbackUrls ?? [])]
        .map((url) => url.trim())
        .filter(Boolean)
    )
  );
  const overpassErrors: string[] = [];
  let overpassSucceeded = false;

  for (const endpoint of overpassEndpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': STORE_SYNC_USER_AGENT,
        },
        body: `data=${encodeURIComponent(OVERPASS_SG_STORES_QUERY)}`,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rawText = await res.text();
      if (!rawText.trim().startsWith('{')) {
        throw new Error('non-JSON response from Overpass mirror');
      }

      const json = JSON.parse(rawText) as {
        remark?: string;
        elements?: Array<{
          type?: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };

      const elements = json.elements ?? [];
      if (json.remark && elements.length === 0) {
        throw new Error(`Overpass runtime remark: ${json.remark}`);
      }

      const tx = db.transaction(() => {
        for (const el of elements) {
          const tags = el.tags ?? {};
          const name = tags.name?.trim();
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!name || !lat || !lng) continue;
          // Guard against non-shop named nodes (e.g. bus stops or ATMs mentioning a chain)
          if (tags.highway || tags.amenity === 'atm' || tags.public_transport) continue;

          const classified = classifyOsmStore(name);
          if (!classified) continue;

          // Keep curated seed entries with rich mall/unit addresses when OSM overlaps within 80m
          if (isNearSeededBranch(classified.chain_name, classified.store_tag, lat, lng)) {
            continue;
          }

          const meta = buildOsmBranchMeta(name, classified.chain_name, tags);
          const typePrefix = el.type ? `${el.type}_` : '';
          upsert.run({
            id: `osm_${typePrefix}${el.id}`,
            chain_name: classified.chain_name,
            branch_name: meta.branch_name,
            store_tag: classified.store_tag,
            lat,
            lng,
            address: meta.address,
            postal_code: meta.postal_code,
            source: 'overpass_osm',
            updated_at: now,
          });
          overpassImported++;
        }
      });
      tx();
      overpassSucceeded = true;
      break;
    } catch (err) {
      let host = endpoint;
      try {
        host = new URL(endpoint).host;
      } catch {
        // Keep raw endpoint label
      }
      overpassErrors.push(`${host}: ${formatFetchError(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  if (!overpassSucceeded) {
    warnings.push(
      `Overpass API unavailable (${overpassErrors.join('; ') || 'network error'}); using curated Singapore store dataset.`
    );
  }

  // 2. NEA Hawker Centres / Wet Markets GeoJSON (data.gov.sg)
  try {
    const neaDatasetId =
      !config.neaMarketsDatasetId || config.neaMarketsDatasetId === LEGACY_NEA_CSV_DATASET_ID
        ? DEFAULT_NEA_MARKETS_DATASET_ID
        : config.neaMarketsDatasetId;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${encodeURIComponent(
        neaDatasetId
      )}/poll-download`;

      let downloadUrl: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const pollRes = await fetch(pollUrl, {
          headers: {
            Accept: 'application/json',
            'User-Agent': STORE_SYNC_USER_AGENT,
          },
          signal: controller.signal,
        });
        if (!pollRes.ok) throw new Error(`HTTP ${pollRes.status}`);
        const pollData = (await pollRes.json()) as { data?: { url?: string } };
        if (pollData.data?.url) {
          downloadUrl = pollData.data.url;
          break;
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }

      if (!downloadUrl) throw new Error('Missing GeoJSON download URL');

      const geoRes = await fetch(downloadUrl, {
        headers: {
          Accept: 'application/geo+json, application/json',
          'User-Agent': STORE_SYNC_USER_AGENT,
        },
        signal: controller.signal,
      });
      if (!geoRes.ok) throw new Error(`GeoJSON HTTP ${geoRes.status}`);

      const rawGeo = await geoRes.text();
      if (!rawGeo.trim().startsWith('{')) {
        throw new Error(
          `Expected GeoJSON from dataset ${neaDatasetId}, received non-JSON payload`
        );
      }

      const geo = JSON.parse(rawGeo) as {
        features?: Array<{
          geometry?: { type?: string; coordinates?: number[] };
          properties?: Record<string, unknown>;
        }>;
      };

      const tx = db.transaction(() => {
        for (const feat of geo.features ?? []) {
          const coords = feat.geometry?.coordinates;
          const props = extractNeaProperties(feat.properties ?? {});
          const name = (props.NAME ?? '').trim();
          if (!coords || coords.length < 2 || !name) continue;
          if (props.STATUS && /(demolish|closed)/i.test(props.STATUS)) continue;

          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < 1.15 ||
            lat > 1.50 ||
            lng < 103.55 ||
            lng > 104.10
          ) {
            continue;
          }

          if (isNearSeededBranch('NEA Wet Market', 'wet_market', lat, lng)) {
            continue;
          }

          const { address, postal_code } = buildNeaAddress(name, props);
          upsert.run({
            id: slugifyId('nea', name),
            chain_name: 'NEA Wet Market',
            branch_name: name,
            store_tag: 'wet_market',
            lat,
            lng,
            address,
            postal_code,
            source: 'nea_datagovsg',
            updated_at: now,
          });
          neaImported++;
        }
      });
      tx();
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    warnings.push(
      `NEA data.gov.sg markets feed unavailable (${formatFetchError(err)}); using curated NEA markets.`
    );
  }

  const totalRow = db.prepare<[], { cnt: number }>(`SELECT COUNT(*) as cnt FROM store_branches`).get();
  return {
    overpass_imported: overpassImported,
    nea_imported: neaImported,
    total_stores: totalRow?.cnt ?? 0,
    warnings,
  };
}
