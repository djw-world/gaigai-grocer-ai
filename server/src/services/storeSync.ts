import type Database from 'better-sqlite3';
import type { StoreTag } from '@sg-grocer/shared';
import type { AppConfig } from '../config.js';
import { slugifyId } from '../db/database.js';

export interface StoreSyncSummary {
  overpass_imported: number;
  nea_imported: number;
  total_stores: number;
  warnings: string[];
}

function classifyOsmStore(name: string): { chain_name: string; store_tag: StoreTag } | null {
  const n = name.toLowerCase();
  if (/(phoon huat|redman|scoop wholefoods|ryan'?s grocery|little farms)/.test(n)) {
    const chain = n.includes('phoon huat') || n.includes('redman')
      ? 'RedMan by Phoon Huat'
      : n.includes('scoop')
        ? 'Scoop Wholefoods'
        : name;
    return { chain_name: chain, store_tag: 'specialty_baking_health' };
  }
  if (/(don don donki|meidi-?ya|scarlett|shine korea|koryo mart|sol mart)/.test(n)) {
    const chain = n.includes('donki')
      ? 'Don Don Donki'
      : n.includes('meidi')
        ? 'Meidi-Ya'
        : name;
    return { chain_name: chain, store_tag: 'japanese_asian' };
  }
  if (/(fairprice|ntuc|cold storage|cs fresh|sheng siong|giant|prime supermarket|hao mart)/.test(n)) {
    const chain = n.includes('fairprice') || n.includes('ntuc')
      ? 'FairPrice'
      : n.includes('cold storage') || n.includes('cs fresh')
        ? 'Cold Storage'
        : n.includes('sheng siong')
          ? 'Sheng Siong'
          : n.includes('giant')
            ? 'Giant'
            : name;
    return { chain_name: chain, store_tag: 'general_supermarket' };
  }
  return null;
}

/**
 * Fetches live Singapore supermarket/specialty store coordinates from OpenStreetMap Overpass API
 * and NEA Hawker Centres / Markets GeoJSON from data.gov.sg, upserting into SQLite.
 * Gracefully degrades with warnings if offline or rate-limited.
 */
export async function syncSingaporeStores(
  db: Database.Database,
  config: AppConfig
): Promise<StoreSyncSummary> {
  const warnings: string[] = [];
  let overpassImported = 0;
  let neaImported = 0;
  const now = new Date().toISOString();

  const upsert = db.prepare(`
    INSERT INTO store_branches (
      id, chain_name, branch_name, store_tag, lat, lng, address, postal_code, source, updated_at
    ) VALUES (
      @id, @chain_name, @branch_name, @store_tag, @lat, @lng, @address, @postal_code, @source, @updated_at
    )
    ON CONFLICT(id) DO UPDATE SET
      branch_name = excluded.branch_name,
      lat = excluded.lat,
      lng = excluded.lng,
      address = excluded.address,
      postal_code = excluded.postal_code,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);

  // 1. Overpass API (OpenStreetMap Singapore supermarkets & specialty stores)
  try {
    const query = `
      [out:json][timeout:12];
      (
        node["shop"="supermarket"](1.22,103.60,1.47,104.05);
        way["shop"="supermarket"](1.22,103.60,1.47,104.05);
        node["name"~"Phoon Huat|RedMan|Scoop Wholefoods|Don Don Donki|Meidi-Ya",i](1.22,103.60,1.47,104.05);
      );
      out center 150;
    `;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(config.overpassApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        elements?: Array<{
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      const tx = db.transaction(() => {
        for (const el of json.elements ?? []) {
          const name = el.tags?.name?.trim();
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!name || !lat || !lng) continue;
          const classified = classifyOsmStore(name);
          if (!classified) continue;

          const addr =
            [el.tags?.['addr:housenumber'], el.tags?.['addr:street'], el.tags?.['addr:postcode']]
              .filter(Boolean)
              .join(' ') || 'Singapore';
          upsert.run({
            id: `osm_${el.id}`,
            chain_name: classified.chain_name,
            branch_name: name,
            store_tag: classified.store_tag,
            lat,
            lng,
            address: addr,
            postal_code: el.tags?.['addr:postcode'] ?? null,
            source: 'overpass_osm',
            updated_at: now,
          });
          overpassImported++;
        }
      });
      tx();
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    warnings.push(
      `Overpass API unavailable (${err instanceof Error ? err.message : 'network error'}); using curated Singapore store dataset.`
    );
  }

  // 2. NEA Hawker Centres / Wet Markets GeoJSON (data.gov.sg)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const pollUrl = `https://api-open.data.gov.sg/v1/public/api/datasets/${encodeURIComponent(
        config.neaMarketsDatasetId
      )}/poll-download`;
      const pollRes = await fetch(pollUrl, { signal: controller.signal });
      if (!pollRes.ok) throw new Error(`HTTP ${pollRes.status}`);
      const pollData = (await pollRes.json()) as { data?: { url?: string } };
      if (!pollData.data?.url) throw new Error('Missing GeoJSON download URL');

      const geoRes = await fetch(pollData.data.url, { signal: controller.signal });
      if (!geoRes.ok) throw new Error(`GeoJSON HTTP ${geoRes.status}`);
      const geo = (await geoRes.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: Record<string, string>;
        }>;
      };

      const tx = db.transaction(() => {
        for (const feat of geo.features ?? []) {
          const coords = feat.geometry?.coordinates;
          const props = feat.properties ?? {};
          const name = (props.NAME ?? props.Name ?? '').trim();
          if (!coords || coords.length < 2 || !name) continue;
          const [lng, lat] = coords;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

          upsert.run({
            id: slugifyId('nea', name),
            chain_name: 'NEA Wet Market',
            branch_name: name,
            store_tag: 'wet_market',
            lat,
            lng,
            address: props.ADDRESSSTREETNAME
              ? `${props.ADDRESSBLOCKHOUSENUMBER ?? ''} ${props.ADDRESSSTREETNAME}, Singapore ${props.ADDRESSPOSTALCODE ?? ''}`.trim()
              : 'Singapore',
            postal_code: props.ADDRESSPOSTALCODE ?? null,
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
      `NEA data.gov.sg markets feed unavailable (${err instanceof Error ? err.message : 'network error'}); using curated NEA markets.`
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
